# Roteiro de demonstração ao vivo

Preparação (antes da apresentação):

```bash
npm run infra:up && npm run seed && npm run start:dev
curl -X DELETE "localhost:3000/admin/cache"      # começa com cache vazio
```

Deixe o DevTools aberto na aba **Network**: a coluna *Timing* mostra o `Server-Timing` de cada chamada aos microsserviços.

## 1. BFF: uma chamada, três microsserviços (3 min)

```bash
curl -i "localhost:3000/api/web/cities/Sao%20Paulo/dashboard"
```

- `x-upstream-calls: 3` e `server-timing` mostrando geocoding → weather ‖ air-quality
- mesma rota para mobile: compare o tamanho do payload

```bash
curl "localhost:3000/api/mobile/cities/Sao%20Paulo/dashboard"
```

## 2. Redis: o segundo acesso (2 min)

Repita a chamada web: `x-cache: HIT`, `x-upstream-calls: 0`, alguns milissegundos.

Mostre as chaves no Redis:

```bash
docker compose exec redis redis-cli --scan --pattern "bff:*"
docker compose exec redis redis-cli TTL "bff:v1:city:sao-paulo"
```

## 3. Cache negativo (1 min)

```bash
curl -i "localhost:3000/api/web/cities/Xyzqwk/dashboard"   # 404, MISS
curl -i "localhost:3000/api/web/cities/Xyzqwk/dashboard"   # 404, HIT
```

## 4. Benchmark e stampede (3 min)

```bash
npm run bench
```

Leia a coluna `speedup` e a linha do stampede (3 chamadas em vez de 150). Para o contraste, reinicie com `CACHE_STAMPEDE_PROTECTION=false` e rode de novo.

## 5. Análise no Mongo (3 min)

```bash
curl "localhost:3000/analytics/cache?minutes=30"
curl "localhost:3000/analytics/cache/timeline?unit=minute"
curl "localhost:3000/analytics/cache/redis"
```

Mostre o pipeline em `request-metrics.repository.ts` (`$percentile`, `$dateTrunc`, `$arrayToObject`).

## 6. Change stream invalidando o Redis (3 min)

```bash
curl "localhost:3000/api/mobile/products/5"                  # sem promoção (fica no cache por 1h)
curl -X PUT "localhost:3000/admin/promotions/5" \
  -H "content-type: application/json" \
  -d '{"discountPercent": 25, "label": "Black Friday"}'
curl "localhost:3000/api/mobile/products/5"                  # finalPrice já com desconto
```

No log do BFF: `promoção 5 (insert) -> cache invalidado`. O código do PUT **não toca no Redis**.

## 6b. Feature flag: Redis ou microsserviço sem deploy (2 min)

```bash
curl -X PATCH "localhost:3000/admin/feature-flags/cache" -H "content-type: application/json" \
  -d '{"resources": {"weather": {"enabled": false}}}'
curl -i "localhost:3000/api/web/cities/Sao%20Paulo/dashboard"   # weather=DISABLED, resto HIT
curl -X DELETE "localhost:3000/admin/feature-flags/cache/resources/weather"
```

## 7. Aggregation (5 min)

```bash
curl "localhost:3000/analytics/sales/overview"                       # $facet + $bucket
curl "localhost:3000/analytics/sales/monthly"                        # $setWindowFields
curl "localhost:3000/analytics/sales/top-customers-by-state?limit=2" # $rank + partitionBy
curl "localhost:3000/analytics/sales/top-products?explain=true"      # plano de execução
```

## 8. Índice ESR (2 min)

```bash
npm run mongo:explain
```

7.234 documentos lidos → 112, 40 ms → 3 ms.

## 9. Resiliência (2 min)

```bash
docker compose stop redis
curl -i "localhost:3000/api/web/pokemon/pikachu"     # funciona, x-cache: MISS (status ERROR no detail)
curl "localhost:3000/health"                          # "degraded"
docker compose start redis
```
