# BFF + Redis + MongoDB Lab

Laboratório prático para estudar e apresentar três assuntos que andam juntos em arquiteturas modernas:

| Tema | O que o projeto mostra |
|---|---|
| **BFF** (Backend for Frontend) | Composição de vários microsserviços em uma resposta, payload diferente para **web** e **mobile**, chamadas em paralelo, timeout, degradação parcial |
| **Redis** | Cache-aside, TTL por tipo de dado, stale-while-revalidate, cache negativo, proteção contra *cache stampede* (single-flight + lock distribuído), invalidação por evento, rate limit, eviction LRU |
| **MongoDB avançado** | Aggregation (`$facet`, `$bucket`, `$lookup`, `$setWindowFields`, `$dateTrunc`, `$percentile`, `$sortArray`), índices (ESR, multikey, TTL), `explain()`, `$jsonSchema`, **time series**, **change streams** |

E o principal: **mede** quando a resposta veio do Redis e quando o BFF foi direto no microsserviço, gravando cada requisição numa coleção time series do Mongo e analisando com aggregation.

## Arquitetura

```mermaid
flowchart LR
  web[Front Web] --> BFF
  mobile[App Mobile] --> BFF
  subgraph BFF[BFF - NestJS / Node 24]
    direction TB
    C[controllers<br/>web x mobile] --> S[services<br/>orquestração + cache]
    S --> R[repositories]
  end
  S <-->|cache-aside| Redis[(Redis)]
  R -->|HTTP| G[geocoding<br/>Open-Meteo]
  R -->|HTTP| W[weather<br/>Open-Meteo]
  R -->|HTTP| A[air-quality<br/>Open-Meteo]
  R -->|HTTP| P[catalog<br/>DummyJSON]
  R -->|HTTP| K[pokemon<br/>PokeAPI]
  R <--> M[(MongoDB<br/>replica set)]
  M -.change stream.-> S
```

As APIs públicas fazem o papel dos **microsserviços**. Todas são gratuitas e não exigem chave:

| "Microsserviço" | API | Usado em |
|---|---|---|
| geocoding | [Open-Meteo Geocoding](https://open-meteo.com/en/docs/geocoding-api) | cidade → coordenadas |
| weather | [Open-Meteo Forecast](https://open-meteo.com/en/docs) | clima atual + 3 dias |
| air-quality | [Open-Meteo Air Quality](https://open-meteo.com/en/docs/air-quality-api) | índice de qualidade do ar |
| catalog | [DummyJSON](https://dummyjson.com/docs) | produtos, categorias, usuários (seed) |
| pokemon | [PokeAPI](https://pokeapi.co/docs/v2) | pokémon, espécie, evolução |

## Stack

- **Node.js 24.22.1** (`.nvmrc`) + **NestJS 12** (Express) + TypeScript
- **Redis 8** (client oficial `redis`)
- **MongoDB 8** em replica set de 1 nó (driver oficial `mongodb`, sem Mongoose, para usar aggregation, change streams e time series sem camadas no meio)
- Docker Compose para a infraestrutura

## Como rodar

```bash
nvm use                    # Node 24.22.1
npm install
cp .env.example .env       # ajuste as portas se já tiver Redis/Mongo na máquina
npm run infra:up           # Redis + Mongo (replica set) via Docker
npm run seed               # baixa produtos/usuários da DummyJSON e gera 20 mil pedidos
npm run start:dev          # BFF em http://localhost:3000
```

Tudo em container (BFF incluso): `docker compose --profile app up --build`

### Scripts

| Comando | O que faz |
|---|---|
| `npm run start:dev` | BFF com hot reload |
| `npm run seed` | popula `products`, `customers` e `orders` (`-- --orders 100000` para mais volume) |
| `npm run bench` | compara **direto no microsserviço** x **via Redis** e demonstra o stampede |
| `npm run mongo:explain` | mostra com números o efeito de um índice composto (regra ESR) |
| `npm run typecheck` | checagem de tipos |

## Endpoints

O arquivo [`requests.http`](requests.http) tem todas as chamadas prontas (extensão REST Client do VS Code).

**BFF (consumido pelos fronts)**

| Rota | Composição |
|---|---|
| `GET /api/web/cities/:name/dashboard` | geocoding → (clima ‖ qualidade do ar) |
| `GET /api/mobile/cities/:name/dashboard` | mesma orquestração, payload mínimo |
| `GET /api/web/products/:id` | produto → (relacionados ‖ promoção no Mongo) |
| `GET /api/mobile/products/:id` | idem, payload mínimo |
| `GET /api/web/pokemon/:name` | (pokémon ‖ espécie) → cadeia de evolução |

Envie `x-cache-bypass: 1` para forçar a ida direta aos microsserviços.

Toda resposta traz os headers:

```
x-cache: HIT | MISS | PARTIAL | BYPASS
x-cache-detail: city:sao-paulo=HIT, weather:-23.55:-46.64=MISS, ...
x-upstream-calls: 2
server-timing: cache;desc="PARTIAL", weather-0;dur=212, air-quality-1;dur=198
```

**Análise de cache (MongoDB time series + Redis)**

| Rota | O que responde |
|---|---|
| `GET /analytics/cache?minutes=60` | por rota: hit ratio, p50/p95/p99 por status de cache, chamadas ao MS evitadas, speedup |
| `GET /analytics/cache/timeline?unit=minute` | HIT/MISS/BYPASS ao longo do tempo |
| `GET /analytics/cache/redis` | contadores do BFF + `INFO` do Redis (hits, misses, evictions, memória) |
| `DELETE /admin/cache?pattern=bff:v1:*` | invalida por padrão (SCAN + UNLINK) |

**Vendas (MongoDB aggregation)**: aceitam `?from=AAAA-MM-DD&to=AAAA-MM-DD&limit=N&explain=true`

| Rota | Técnica principal |
|---|---|
| `GET /analytics/sales/overview` | `$facet` + `$bucket` |
| `GET /analytics/sales/top-products` | `$unwind` + `$group` + `$lookup` |
| `GET /analytics/sales/monthly` | `$dateTrunc` + `$setWindowFields` (acumulado, média móvel, `$shift`) |
| `GET /analytics/sales/top-customers-by-state` | `$setWindowFields` com `partitionBy` + `$rank` |

**Feature flag de cache (Redis ou direto no microsserviço)**

| Rota | |
|---|---|
| `GET /admin/feature-flags/cache` | flag atual + política efetiva (enabled/TTL) de cada recurso |
| `PATCH /admin/feature-flags/cache` | `{ "enabled": false }`, `{ "ttlSeconds": 120 }` ou `{ "resources": { "weather": { "enabled": false } } }` |
| `DELETE /admin/feature-flags/cache/resources/:resource` | remove a sobrescrita do recurso (volta a herdar o global) |

TTL padrão: **5 minutos** (`CACHE_DEFAULT_TTL_SECONDS=300`). Veja [Feature flag de cache](docs/06-feature-flag-cache.md).

**Promoções (change stream → invalidação do Redis)**

| Rota | |
|---|---|
| `PUT /admin/promotions/:productId` | `{ "discountPercent": 25, "label": "Black Friday", "durationMinutes": 60 }` |
| `DELETE /admin/promotions/:productId` | |

> As rotas `/admin/*` não têm autenticação. É um laboratório: não exponha assim em produção.

## Estrutura

```
src/
├── main.ts
├── app.module.ts
├── infra/                        # tudo que é técnico
│   ├── config/                   # app.config.ts (ConfigModule + .env tipado)
│   ├── context/                  # AsyncLocalStorage + middleware (x-cache, Server-Timing, métricas)
│   ├── database/                 # MongoModule, coleções, SchemaService (índices, validação, time series)
│   ├── http/                     # HttpClientService (timeout + latência), filtro de erro de upstream
│   ├── observability/            # MetricsRecorderService (insertMany em lote)
│   └── redis/                    # RedisModule, CacheService, chaves, RateLimitGuard
├── modules/                      # domínio: controllers / services / repositories
│   ├── cities/
│   ├── products/
│   ├── promotions/
│   ├── pokemon/
│   ├── sales/
│   ├── cache-analytics/
│   ├── feature-flags/            # flag de cache (Mongo + change stream)
│   └── health/
└── scripts/                      # seed e explain (Nest standalone, reaproveitam a infra)
scripts/benchmark.mts             # cliente HTTP de carga (sem dependências)
docs/                             # material conceitual para a apresentação
```

Convenção das camadas dentro de cada módulo:

- **controllers**: HTTP e formato da resposta (web x mobile)
- **services**: orquestração e **decisão de cache** (o que cachear, por quanto tempo)
- **repositories**: acesso a dados, seja um microsserviço via HTTP ou uma coleção do Mongo

## Material de estudo

1. [BFF: conceitos e padrões](docs/01-bff.md)
2. [Redis: cache e além](docs/02-redis.md)
3. [MongoDB avançado](docs/03-mongodb.md)
4. [Redis ou microsserviço? Análise com números](docs/04-analise-cache.md)
5. [Roteiro de demonstração ao vivo](docs/05-roteiro-demo.md)
6. [Feature flag de cache: TTL e liga/desliga sem deploy](docs/06-feature-flag-cache.md)
