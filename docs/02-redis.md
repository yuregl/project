# Redis: cache e além

## Cache-aside (lazy loading)

O padrão mais usado, e o implementado em `CacheService.getOrSet`:

```
1. GET chave no Redis
2. achou?      -> devolve (HIT)
3. não achou?  -> chama o microsserviço, grava no Redis com TTL, devolve (MISS)
```

A aplicação controla o cache; o Redis não sabe de onde o dado vem. Se o Redis cair, a aplicação continua indo na fonte (aqui: status `ERROR`, e o `/health` responde `degraded`).

## TTL por tipo de dado

A pergunta é: **por quanto tempo aceito mostrar um dado desatualizado?**

No projeto, todo recurso começa com **5 minutos** (`CACHE_DEFAULT_TTL_SECONDS=300`) e o TTL é ajustado em tempo de execução pela [feature flag de cache](06-feature-flag-cache.md), sem deploy. Sugestões de sobrescrita por tipo de dado:

| Recurso | Muda... | TTL sugerido |
|---|---|---|
| `city` (coordenadas) | praticamente nunca | 7 dias |
| `pokemon` | nunca | 7 dias |
| `airQuality` | de hora em hora | 30 min |
| `weather` | a cada poucos minutos | 10 min + 5 min stale |
| `product`, `productsByCategory` | várias vezes ao dia | 5 min (padrão) |
| `promotion` | sem aviso | qualquer um: é **invalidada por evento** |
| `analytics` (aggregation) | a cada pedido | 60 s |

```bash
curl -X PATCH localhost:3000/admin/feature-flags/cache -H "content-type: application/json" \
  -d '{"resources": {"city": {"ttlSeconds": 604800}, "weather": {"ttlSeconds": 600, "staleSeconds": 300}}}'
```

## Stale-while-revalidate (SWR)

O dado tem duas idades: **fresco** (TTL) e **ainda aceitável** (janela stale). Dentro da janela stale, o usuário recebe a versão antiga **na hora**, e o BFF atualiza em segundo plano.

```
|---- fresco (HIT) ----|---- stale (STALE: serve e atualiza) ----|-- expirado (MISS) --
0                     TTL                                    TTL + SWR
```

Resultado: quase ninguém paga a latência do MISS. Implementação: o valor é salvo num envelope `{ v, freshUntil }`, e o TTL do Redis é `ttl + stale`.

Por padrão a janela stale é **0** (`CACHE_DEFAULT_STALE_SECONDS=0`): a chave some exatamente nos 5 minutos. Ligue por recurso na feature flag (`staleSeconds`).

## Cache stampede (thundering herd)

Uma chave popular expira e 1.000 requisições simultâneas dão MISS ao mesmo tempo, gerando 1.000 chamadas ao microsserviço. Defesas usadas aqui:

1. **Single-flight (na instância)**: um `Map<chave, Promise>`. Quem chega enquanto a busca está em andamento recebe a mesma Promise.
2. **Lock distribuído (entre instâncias)**: `SET lock:chave <id> NX PX 5000`. Só quem pegou o lock busca; os outros esperam o valor aparecer no Redis.
3. **SWR**: reduz a chance de a chave chegar a expirar de fato.

`npm run bench` dispara 50 requisições simultâneas com o cache vazio: **3 chamadas** ao microsserviço em vez de 150. Rode o BFF com `CACHE_STAMPEDE_PROTECTION=false` para ver a diferença.

## Cache negativo

"Esse recurso não existe" também é uma resposta cacheável. Sem isso, um nome inválido repetido (bot, erro de digitação, ataque) bate no microsserviço toda vez. Em `CitiesService.getCity`, o `null` é cacheado e a segunda busca por `/cities/Xyzqwk` responde 404 **com `x-cache: HIT`**.

## Invalidação

> "There are only two hard things in Computer Science: cache invalidation and naming things."

| Estratégia | Quando usar | No projeto |
|---|---|---|
| Só TTL | dado tolera atraso | clima, produtos |
| Por evento | dado não tolera atraso | promoções: **change stream do Mongo** apaga a chave |
| Por padrão | limpeza em massa | `DELETE /admin/cache?pattern=...` com `SCAN` + `UNLINK` |
| Versionamento de chave | mudou o formato do dado / deploy | `CACHE_VERSION=v2` muda o prefixo de todas as chaves |

Nunca use `KEYS *` em produção: é O(N) e bloqueia o Redis (single-threaded para comandos). Use `SCAN`. Prefira `UNLINK` a `DEL` (libera a memória em background).

## Nomeando chaves

`<app>:<versão>:<entidade>:<id>`, por exemplo `bff:v1:weather:-23.55:-46.64`

- prefixo evita colisão quando vários sistemas dividem o Redis;
- coordenadas arredondadas (2 casas ≈ 1 km) fazem pedidos "quase iguais" reaproveitarem a mesma chave.

## Memória e eviction

O `docker-compose.yml` sobe o Redis com `--maxmemory 128mb --maxmemory-policy allkeys-lru`: quando enche, ele remove as chaves menos usadas recentemente em vez de recusar escrita. Para cache puro, `allkeys-lru` ou `allkeys-lfu`. Se o Redis também guarda dados que não podem sumir (sessão, fila), use `volatile-*` ou outra instância. Acompanhe `evicted_keys` em `GET /analytics/cache/redis`.

## Rate limit

`RateLimitGuard`: janela fixa por IP com `INCR` + `EXPIRE` numa transação `MULTI`. O contador é compartilhado entre instâncias do BFF. Se o Redis cair, libera (*fail-open*). Teste com `RATE_LIMIT_PER_MINUTE=5`.

Evoluções: janela deslizante (sorted set), token bucket (script Lua), limites por usuário/plano.

## Outros usos do Redis (para citar na apresentação)

| Estrutura / recurso | Uso típico |
|---|---|
| Hash | objetos, contadores agrupados (`HINCRBY bff:stats:cache HIT 1`, usado aqui) |
| Sorted Set | ranking, janela deslizante, filas com prioridade |
| Pub/Sub | invalidar cache local (L1) em todas as instâncias |
| Streams | fila de eventos com consumer groups |
| `SET NX PX` | lock distribuído (usado aqui) |
| HyperLogLog | contagem aproximada de únicos com ~12 KB |
| Redis Query Engine / Vector | busca e busca vetorial |

## Quando NÃO cachear

- Dado personalizado por usuário com pouca reutilização (hit ratio baixo e muita memória)
- Dado que precisa de consistência forte (saldo bancário, estoque no checkout)
- Resposta mais barata de gerar do que de buscar/serializar no Redis
- Escrita muito mais frequente que leitura
