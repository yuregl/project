# Redis ou microsserviço? Análise com números

## Como o projeto mede

Cada requisição a `/api/*` passa pelo `RequestContextMiddleware`, que:

1. abre um contexto (`AsyncLocalStorage`) onde o `CacheService` anota cada leitura (`HIT`, `STALE`, `MISS`, `BYPASS`, `ERROR`) e o `HttpClientService` anota cada chamada a microsserviço (serviço, URL, duração);
2. devolve isso nos headers `x-cache`, `x-cache-detail`, `x-upstream-calls` e `Server-Timing`;
3. grava um documento na time series `request_metrics`.

| Status da requisição | Significa |
|---|---|
| `HIT` | todas as partes vieram do Redis (zero chamadas a microsserviços) |
| `PARTIAL` | parte veio do Redis, parte foi buscada |
| `MISS` | nada estava no Redis |
| `DISABLED` | a [feature flag de cache](06-feature-flag-cache.md) está desligada para o recurso: ida direta |
| `BYPASS` | o cliente mandou `x-cache-bypass: 1`: ida direta, usada para comparar |

## Resultado de referência

`npm run bench -- --requests 20 --concurrency 4`, máquina local, APIs públicas pela internet:

| Rota | Direto no MS (p50) | Via Redis (p50) | Speedup | Chamadas ao MS por req |
|---|---:|---:|---:|---|
| web cidade (geo → clima ‖ ar) | 456 ms | 10 ms | **46x** | 3 → 0 |
| mobile cidade | 738 ms | 7 ms | **100x** | 3 → 0 |
| web produto (produto → relacionados ‖ promoção) | 257 ms | 10 ms | **25x** | 2 → 0 |
| mobile produto | 247 ms | 9 ms | **27x** | 2 → 0 |
| web pokémon (pokémon ‖ espécie → evolução) | 151 ms | 8 ms | **18x** | 3 → 0 |

Throughput: de 3 a 22 req/s direto contra 330 a 490 req/s via Redis.
Note o **p95 de 4,8 s** no modo direto da rota de cidade: a cauda de latência de APIs externas é o que mais machuca o usuário, e é exatamente o que o cache esconde.

**Stampede**: 50 requisições simultâneas com o cache vazio geraram **3 chamadas** aos microsserviços (sem proteção seriam até 150).

> Os números variam com a rede e com o momento. Rode o benchmark na sua máquina antes de apresentar.

## Consultando a análise

```http
GET /analytics/cache?minutes=60
```

```jsonc
{
  "route": "/api/mobile/cities/:name/dashboard",
  "requests": 43,
  "hitRatio": 0.5,
  "speedupP50": 95.9,
  "byCacheStatus": [
    { "cacheStatus": "BYPASS", "requests": 20, "p50": 479.4, "p95": 1295, "upstreamCallsPerRequest": 3 },
    { "cacheStatus": "HIT",    "requests": 21, "p50": 5,     "p95": 6.8,  "upstreamCallsPerRequest": 0 },
    { "cacheStatus": "MISS",   "requests": 1,  "p50": 400.2, "p95": 400.2, "upstreamCallsPerRequest": 3 }
  ]
}
```

E a visão do próprio Redis: `GET /analytics/cache/redis` (`keyspace_hits`, `keyspace_misses`, `evicted_keys`, memória).

## Quando o BFF usa o Redis e quando vai direto

| Situação | Caminho | Por quê |
|---|---|---|
| Chave fresca no Redis | **Redis** (`HIT`) | ~5-10 ms, zero carga no microsserviço |
| Chave vencida, dentro da janela stale | **Redis** + atualização em background (`STALE`) | o usuário não espera; a fonte é chamada 1 vez |
| Chave não existe / expirou de vez | **Microsserviço** (`MISS`) e grava no Redis | primeiro acesso, ou dado pouco acessado |
| Várias requisições simultâneas pela mesma chave ausente | **1 vai ao microsserviço**, as outras esperam | single-flight + lock |
| Redis fora do ar | **Microsserviço** (`ERROR`) | degradação graciosa: lento, mas funciona |
| Feature flag `cache` desligada (global ou do recurso) | **Microsserviço** (`DISABLED`) | decisão operacional, sem deploy |
| Cliente pede dado garantidamente atual (`x-cache-bypass`) | **Microsserviço** (`BYPASS`) | debug / comparação. Em produção, restrinja |
| Dado mudou na origem (promoção) | **Change stream apaga a chave**, próximo acesso vai à origem | consistência sem esperar TTL |

## Checklist: vale cachear este dado?

1. **Quantas vezes ele é lido por escrita?** Muitas leituras por escrita → cache ótimo.
2. **Quantos usuários pedem a mesma coisa?** Público/compartilhado → hit ratio alto. Personalizado → hit ratio baixo.
3. **Quanto custa buscar?** Latência, rate limit, custo por chamada (APIs pagas!).
4. **Quanto tempo de atraso é aceitável?** Define TTL e se precisa de invalidação por evento.
5. **O que acontece se o dado vier velho?** Clima velho = incômodo. Saldo velho = prejuízo.

## Métricas para acompanhar em produção

- **Hit ratio** por rota/chave (abaixo de ~50%: revise TTL ou granularidade da chave)
- **p95/p99** separados por HIT e MISS
- **Chamadas ao microsserviço por requisição** (custo e proteção da origem)
- **Evictions** no Redis (memória insuficiente → hit ratio cai)
- **Tamanho dos valores** (valores grandes = latência de rede e serialização)
