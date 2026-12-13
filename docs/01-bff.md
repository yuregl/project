# BFF: Backend for Frontend

## O problema

Uma tela de "dashboard da cidade" precisa de coordenadas, clima e qualidade do ar. Sem BFF, o front:

1. chama o serviço de geocoding;
2. espera a resposta para ter latitude/longitude;
3. chama clima e qualidade do ar;
4. junta e formata tudo.

Isso significa **várias idas pela rede do usuário** (que no 4G é a parte cara), regras de negócio duplicadas em web, iOS e Android, e payloads enormes (a PokeAPI devolve centenas de KB por pokémon, e a tela usa 1%).

## A ideia

Uma camada de backend **por experiência de front**, mantida idealmente pelo mesmo time do front. Ela:

- **agrega**: N chamadas internas viram 1 chamada externa;
- **adapta**: cada cliente recebe o formato de que precisa (`/api/web/...` x `/api/mobile/...`);
- **protege**: timeout, cache, rate limit e degradação ficam num lugar só.

```
Sem BFF:  App ──► geocoding ──► App ──► weather ──► App ──► air-quality      (3 round-trips no 4G)
Com BFF:  App ──► BFF ──► geocoding ──► (weather ‖ air-quality) ──► BFF ──► App  (1 round-trip no 4G)
```

## Padrões implementados aqui

| Padrão | Onde ver |
|---|---|
| Chamadas **dependentes** (precisa do resultado anterior) | `CitiesService.getDashboard`: geocoding antes do clima |
| Chamadas **em paralelo** | `Promise.allSettled` em cities e products, `Promise.all` em pokemon |
| **Degradação parcial**: um serviço cai e a tela continua funcionando | campo `degraded: ["weather"]` na resposta |
| **Timeout** em toda chamada externa | `HttpClientService` com `AbortSignal.timeout` |
| **Mapeamento de erro**: 404 do MS vira 404, falha vira 502 | `UpstreamExceptionFilter` |
| **Payload por cliente** | controllers `web` x `mobile` |
| **Normalização** antes de cachear | repositories devolvem só os campos usados |
| **Remoção de dado sensível** | `CatalogRepository` tira o e-mail dos avaliadores |
| **Contexto por requisição** sem passar `req` adiante | `AsyncLocalStorage` em `infra/context` |
| **Observabilidade** | headers `x-cache`, `x-upstream-calls` e `Server-Timing` (aparece na aba Network do DevTools) |

## Promise.all x Promise.allSettled

- `Promise.all`: falhou um, falhou tudo. Use quando **todas** as partes são obrigatórias (pokémon sem espécie não faz sentido).
- `Promise.allSettled`: espera todos e diz quem falhou. Use quando há partes **opcionais** (produto sem "relacionados" ainda vende).

## Quando NÃO usar BFF

- Há um único front, e a API já devolve o formato certo.
- O time não tem como manter mais um serviço (o BFF vira gargalo de deploy).
- O BFF começa a acumular **regra de negócio de domínio**. Isso pertence ao microsserviço. O BFF orquestra e adapta, não decide preço nem estoque.

## Armadilhas comuns

- **BFF "genérico" para todos os fronts**: vira um API Gateway inchado e perde o propósito.
- **Fan-out sem limite**: 1 requisição gerando 50 chamadas internas. Cache e paginação ajudam.
- **Sem timeout**: um microsserviço lento derruba o BFF inteiro (esgota conexões).
- **Retry sem critério**: retry em cascata multiplica a carga num serviço que já está sofrendo. Combine com circuit breaker.

## Para ir além

- Circuit breaker (ex.: `opossum`) para parar de chamar um serviço que está falhando
- GraphQL como BFF (o front escolhe os campos)
- HTTP keep-alive / pool de conexões (`undici` Agent) para os microsserviços
- OpenTelemetry para tracing distribuído BFF → microsserviços
