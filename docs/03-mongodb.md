# MongoDB avançado

Além de aggregation, o projeto cobre: índices (ESR, multikey, TTL) com `explain()`, validação com `$jsonSchema`, coleções **time series**, **change streams** e padrões de modelagem. No fim há uma lista de tópicos para aprofundar.

## 1. Aggregation pipeline

Uma sequência de estágios; a saída de um é a entrada do próximo. Pense em "linha de montagem".

```js
db.orders.aggregate([
  { $match: { status: 'delivered' } },        // filtra (use índice: sempre o mais cedo possível)
  { $group: { _id: '$channel', total: { $sum: '$total' } } },
  { $sort: { total: -1 } },
])
```

### Estágios usados no projeto

| Estágio / operador | Para que serve | Onde |
|---|---|---|
| `$match` | filtrar (usa índice se for o primeiro) | todos |
| `$group` + `$sum/$avg/$max` | agrupar e acumular | todos |
| `$facet` | várias agregações sobre o mesmo conjunto, numa ida ao banco | `overview` |
| `$bucket` | histograma por faixas | `overview` (faixas de ticket) |
| `$unwind` | "explode" um array: 1 doc por item | `top-products` |
| `$lookup` | join com outra coleção | `top-products`, `top-customers-by-state` |
| `$dateTrunc` | arredondar datas (dia, mês, minuto) com timezone | `monthly`, timeline de cache |
| `$setWindowFields` | funções de janela: acumulado, média móvel, ranking | `monthly`, `top-customers-by-state` |
| `$shift` | valor da linha anterior (crescimento mês a mês) | `monthly` |
| `$rank` + `partitionBy` | ranking dentro de cada grupo (top N por estado) | `top-customers-by-state` |
| `$percentile` (7.0+) | p50/p95/p99 de latência | `/analytics/cache` |
| `$arrayToObject` | `[{k,v}]` → `{ k: v }` (pivot) | timeline de cache |
| `$sortArray` (5.2+) | ordenar array dentro do documento | `top-customers-by-state` |

Os pipelines estão em [`sales.pipelines.ts`](../src/modules/sales/repositories/sales.pipelines.ts) e [`request-metrics.repository.ts`](../src/modules/cache-analytics/repositories/request-metrics.repository.ts).

### Regras de performance

1. **`$match` e `$sort` no começo**: só eles aproveitam índice. Depois de um `$group`, o índice não ajuda mais.
2. **`$project`/`$unset` cedo** para carregar menos dados pelo pipeline.
3. **`$lookup` depois de `$limit`**: em `top-products`, o join roda para 10 documentos, não para 20 mil.
4. **Limite de 100 MB de RAM por estágio**: `allowDiskUse: true` (usado no `SalesRepository`) permite derramar para disco.
5. **Documento final ≤ 16 MB**: cuidado com `$push` sem limite (ou use `$topN`/`$firstN`).
6. Veja o plano com `?explain=true` em qualquer rota `/analytics/sales/*`.

### Materialized views (`$merge` / `$out`)

Relatório pesado e muito consultado? Rode o pipeline periodicamente e grave o resultado com `$merge` numa coleção "pronta". A leitura vira um `find` simples. É o "cache" do próprio Mongo, uma alternativa (ou complemento) ao Redis.

## 2. Índices e explain()

`npm run mongo:explain` executa a mesma consulta com e sem um índice composto:

```
cenário              | docs lidos | retornados | ms
sem índice composto  |       7234 |        112 | 40
com índice ESR       |        112 |        112 |  3
```

### Regra ESR (Equality, Sort, Range)

Ordem dos campos num índice composto:

1. **E**quality: campos com igualdade (`customerId: 1`, `status: 'delivered'`)
2. **S**ort: campos de ordenação (`createdAt: -1`)
3. **R**ange: campos com intervalo (`createdAt >= ...`)

Resultado: o índice filtra **e** entrega já ordenado (sem estágio `SORT` em memória).

### O que ler no explain

| Campo | Ideal |
|---|---|
| `totalDocsExamined` / `nReturned` | perto de 1 |
| `stage: COLLSCAN` | não deveria aparecer em consultas frequentes |
| `stage: SORT` | evitar (ordenação em memória) |
| `PROJECTION_COVERED` | consulta coberta: respondida só pelo índice |

### Tipos de índice no projeto

- **Composto**: `{ status: 1, createdAt: 1 }`
- **Multikey**: `{ 'items.productId': 1 }` (campo dentro de array)
- **TTL**: `{ endsAt: 1 }` com `expireAfterSeconds: 0`, que apaga a promoção quando vence
- Time series: `expireAfterSeconds` na coleção apaga métricas com mais de 7 dias

Outros para citar: **partial** (indexa só parte dos documentos), **sparse**, **wildcard** (`$**`), **text**, **2dsphere** (geo), **hidden** (testar remoção sem apagar).

## 3. Validação de schema

"Schemaless" não é "sem regras". A coleção `orders` é criada com `$jsonSchema` ([`schema.service.ts`](../src/infra/database/schema.service.ts)): o banco **rejeita** um pedido sem itens, com status inválido ou com quantidade 0, independentemente de qual aplicação escreveu.

```js
db.orders.insertOne({ customerId: 1, status: 'xpto' })  // -> Document failed validation
```

## 4. Time series collections

A coleção `request_metrics` (uma linha por requisição do BFF) é do tipo time series:

```js
db.createCollection('request_metrics', {
  timeseries: { timeField: 'ts', metaField: 'meta', granularity: 'seconds' },
  expireAfterSeconds: 604800,
})
```

O Mongo agrupa internamente as medições em *buckets* por `meta` e por janela de tempo: muito menos espaço em disco e índices, e consultas por intervalo de tempo mais rápidas. É ideal para métricas, IoT, logs e eventos.

A escrita é feita em lote (`MetricsRecorderService`: `insertMany` a cada 1 s) para não custar uma ida ao banco por requisição.

## 5. Change streams

Um "listener" de alterações da coleção, baseado no oplog (exige **replica set**; por isso o compose sobe `--replSet rs0` mesmo com 1 nó).

```ts
collection.watch([{ $match: { operationType: { $in: ['insert', 'update', 'delete'] } } }])
  .on('change', (event) => redis.unlink(`bff:v1:promotion:${event.documentKey._id}`))
```

No projeto, isso **invalida o cache do Redis por evento**: a promoção tem TTL de 1 h no cache, mas o preço novo aparece na hora. Captura inclusive deletes feitos pelo índice TTL.

Para produção: guardar o `resumeToken` e retomar com `resumeAfter` após um restart (senão eventos são perdidos).

## 6. Modelagem: padrões usados

| Padrão | No projeto |
|---|---|
| **Embedding** (dados juntos no documento) | itens dentro do pedido: lê o pedido inteiro com 1 acesso |
| **Extended reference** | o item guarda `title`, `category` e `unitPrice` do momento da compra (histórico correto mesmo se o produto mudar) |
| **Reference** + `$lookup` | `customerId` → `customers` |
| `_id` com significado | promoção usa `_id = productId` (o evento de delete do change stream só traz o `_id`) |

Regra prática: **modele pelo padrão de acesso**, não pelo diagrama entidade-relacionamento. "O que é lido junto fica junto."

Outros padrões para citar: *bucket* (agrupar medições em um doc), *computed* (pré-calcular totais), *subset* (só os 10 reviews mais recentes embutidos), *outlier* (documento que estoura o normal), *schema versioning*.

## 7. Outros tópicos de MongoDB "avançado" para a apresentação

- **Transações multi-documento** (`session.withTransaction`) e quando evitá-las (modelagem com embedding costuma dispensar)
- **Read/Write concern e read preference**: `w: 'majority'`, ler de secundário, consistência causal
- **Replicação** (eleição, oplog) e **sharding** (escolha da shard key, hotspots, jumbo chunks)
- **Atlas Search** (full-text com Lucene) e **Vector Search** (busca semântica / RAG)
- **Profiler** e `db.currentOp()` para achar consultas lentas
- **Schema design anti-patterns**: arrays sem limite, documentos enormes, coleções demais, `$lookup` em tudo
- **Queryable Encryption** / CSFLE (campos criptografados no cliente)
