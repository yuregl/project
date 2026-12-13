import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    base: { type: 'string', default: 'http://localhost:3000' },
    requests: { type: 'string', default: '30' },
    concurrency: { type: 'string', default: '5' },
    stampede: { type: 'string', default: '50' },
  },
});
const BASE = values.base;
const REQUESTS = Number(values.requests);
const CONCURRENCY = Number(values.concurrency);

const scenarios = [
  { name: 'web cidade (geo+clima+ar)', path: '/api/web/cities/Sao%20Paulo/dashboard' },
  { name: 'mobile cidade', path: '/api/mobile/cities/Tokyo/dashboard' },
  { name: 'web produto', path: '/api/web/products/1' },
  { name: 'mobile produto', path: '/api/mobile/products/1' },
  { name: 'web pokémon', path: '/api/web/pokemon/pikachu' },
];

type Mode = 'direto (MS)' | 'via Redis';

const percentile = (sorted: number[], p: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? 0;
const round = (n: number) => Math.round(n * 10) / 10;

async function run(path: string, mode: Mode) {
  const headers: Record<string, string> = mode === 'direto (MS)' ? { 'x-cache-bypass': '1' } : {};
  if (mode === 'via Redis') await (await fetch(BASE + path)).arrayBuffer();

  const latencies: number[] = [];
  const cache: Record<string, number> = {};
  let upstream = 0;
  let errors = 0;
  let sent = 0;
  const started = performance.now();

  async function worker() {
    while (sent < REQUESTS) {
      sent++;
      const t = performance.now();
      try {
        const res = await fetch(BASE + path, { headers });
        await res.arrayBuffer();
        latencies.push(performance.now() - t);
        if (!res.ok) errors++;
        upstream += Number(res.headers.get('x-upstream-calls') ?? 0);
        const status = res.headers.get('x-cache') ?? 'NONE';
        cache[status] = (cache[status] ?? 0) + 1;
      } catch {
        errors++;
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  const elapsed = (performance.now() - started) / 1000;
  latencies.sort((a, b) => a - b);
  return {
    p50: round(percentile(latencies, 0.5)),
    p95: round(percentile(latencies, 0.95)),
    rps: round(latencies.length / elapsed),
    upstream,
    errors,
    cache: Object.entries(cache).map(([k, v]) => `${k}:${v}`).join(' '),
  };
}

const rows: Record<string, unknown>[] = [];
for (const s of scenarios) {
  const direct = await run(s.path, 'direto (MS)');
  const viaCache = await run(s.path, 'via Redis');
  rows.push({ rota: s.name, modo: 'direto (MS)', ...direct });
  rows.push({ rota: s.name, modo: 'via Redis', ...viaCache, speedup: `${round(direct.p50 / Math.max(viaCache.p50, 0.1))}x` });
}
console.log(`\n${REQUESTS} requisições por cenário, concorrência ${CONCURRENCY}`);
console.table(rows);

const N = Number(values.stampede);
const stampedePath = '/api/web/pokemon/eevee';
await fetch(`${BASE}/admin/cache?pattern=${encodeURIComponent('bff:*:pokemon*')}`, { method: 'DELETE' });
await fetch(`${BASE}/admin/cache?pattern=${encodeURIComponent('bff:*:evolution-chain*')}`, { method: 'DELETE' });
const responses = await Promise.all(Array.from({ length: N }, () => fetch(BASE + stampedePath)));
const totalUpstream = responses.reduce((sum, r) => sum + Number(r.headers.get('x-upstream-calls') ?? 0), 0);
console.log(`\nStampede: ${N} requisições simultâneas em ${stampedePath} com cache vazio`);
console.log(`  chamadas aos microsserviços: ${totalUpstream} (sem proteção seriam até ${N * 3})`);
console.log('  rode o BFF com CACHE_STAMPEDE_PROTECTION=false para comparar.');
