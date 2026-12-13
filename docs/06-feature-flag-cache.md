# Feature flag de cache: TTL e liga/desliga sem deploy

A flag `cache` decide, a cada leitura, se o BFF usa o **Redis** ou vai **direto no microsserviço**, e por quanto tempo a resposta fica guardada. Padrão: cache ligado e **TTL de 5 minutos**.

## Onde fica cada coisa

| O quê | Onde |
|---|---|
| Valores iniciais (só na 1ª subida, quando a flag ainda não existe no banco) | `.env`: `CACHE_DEFAULT_TTL_SECONDS=300`, `CACHE_DEFAULT_STALE_SECONDS=0` |
| Valor vigente (fonte da verdade) | Mongo, coleção `feature_flags`, documento `{ _id: "cache" }` |
| Quem lê a flag | [`FeatureFlagsService.resolve`](../src/modules/feature-flags/services/feature-flags.service.ts) (snapshot em memória) |
| Quem aplica | [`CacheService.getOrSet`](../src/infra/redis/cache.service.ts) |
| Lista de recursos | [`cache-policy.ts`](../src/infra/redis/cache-policy.ts): `city`, `weather`, `airQuality`, `product`, `productsByCategory`, `promotion`, `pokemon`, `analytics` |

> Depois que a flag existe no Mongo, mudar o `.env` **não** altera mais nada. Mude pela API (ou direto no banco).

## Documento no Mongo

```js
{
  _id: 'cache',
  enabled: true,          // global: false = nenhum recurso usa Redis
  ttlSeconds: 300,        // TTL global (5 min)
  staleSeconds: 0,        // janela stale-while-revalidate global
  resources: {            // sobrescritas por recurso (campo ausente = herda o global)
    weather: { enabled: false },
    pokemon: { ttlSeconds: 86400 }
  },
  updatedAt: ISODate('...')
}
```

Regra de resolução: `enabled = global.enabled && (recurso.enabled ?? true)`; TTL e stale do recurso, se existirem, senão os globais.

## Como consultar e mudar

```bash
# Ver a flag e a política efetiva de cada recurso
curl localhost:3000/admin/feature-flags/cache

# Desligar o cache inteiro: tudo vai direto nos microsserviços
curl -X PATCH localhost:3000/admin/feature-flags/cache -H "content-type: application/json" -d '{"enabled": false}'

# Mudar o TTL global para 2 minutos
curl -X PATCH localhost:3000/admin/feature-flags/cache -H "content-type: application/json" -d '{"ttlSeconds": 120}'

# Desligar só o clima / TTL próprio para pokémon
curl -X PATCH localhost:3000/admin/feature-flags/cache -H "content-type: application/json" \
  -d '{"resources": {"weather": {"enabled": false}, "pokemon": {"ttlSeconds": 86400}}}'

# Remover a sobrescrita (volta a herdar o global)
curl -X DELETE localhost:3000/admin/feature-flags/cache/resources/weather

# Ou direto no banco (o BFF percebe pelo change stream)
docker compose exec mongo mongosh bff_lab --eval 'db.feature_flags.updateOne({_id:"cache"}, {$set:{enabled:false}})'
```

Validações: `ttlSeconds` entre 1 s e 30 dias, `staleSeconds` entre 0 e 30 dias, recurso precisa existir na lista.

## Como validar que está valendo

1. **Header da resposta**: `x-cache-detail` mostra o status de cada chave.
   - `HIT` / `MISS`: cache ligado
   - `DISABLED`: a flag desligou aquele recurso (veio do microsserviço)
   - `x-upstream-calls` conta quantas chamadas foram aos microsserviços
2. **TTL real no Redis** (logo após um `MISS`):
   ```bash
   docker compose exec redis redis-cli TTL "bff:v1:city:curitiba"     # -> 299
   ```
3. **Log do BFF**: `flag cache alterada (update): enabled=false ttl=300s`
4. **Análise**: `GET /analytics/cache` passa a mostrar a linha `DISABLED`, com latência comparável à de `BYPASS`.

## Decisões de design

- **Por que no Mongo e não no Redis?** A flag controla o uso do Redis; se ela morasse lá e o Redis caísse, a flag sumiria junto. No Mongo ela persiste entre restarts e tem histórico (`updatedAt`).
- **Por que em memória?** Ela é consultada em toda leitura de cache. Ler do banco a cada request custaria mais que o próprio cache.
- **Por que change stream?** Mudou no banco, todas as instâncias do BFF recebem em menos de 1 s, sem restart e sem polling.
- **Inversão de dependência**: a infra (`CacheService`) conhece só o contrato `CACHE_POLICY`; quem implementa é o módulo `feature-flags`. Nos scripts (seed/explain), sem esse módulo, valem os padrões do `.env`.

## Comportamentos para saber

- **Chaves já gravadas mantêm o TTL antigo.** Reduzir o TTL de 1 h para 5 min não encurta as chaves existentes; para efeito imediato, limpe: `DELETE /admin/cache?pattern=bff:v1:weather:*`.
- **Desligar e religar** volta a servir o que ainda estiver válido no Redis (o desligamento não apaga as chaves).
- **`DISABLED` não tem proteção contra stampede**: é ida direta, de propósito. Desligar o cache sob tráfego alto descarrega toda a carga nos microsserviços.
- O header `x-cache-bypass: 1` continua existindo: é por requisição (debug/benchmark). A flag é operacional e vale para todos.
