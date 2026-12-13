import { registerAs } from '@nestjs/config';

function num(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (Number.isNaN(value)) throw new Error(`Variável ${name} inválida: ${raw}`);
  return value;
}

export const appConfig = registerAs('app', () => ({
  port: num('PORT', 3000),
  redisUrl: process.env.REDIS_URL ?? 'redis://localhost:6379',
  mongoUrl: process.env.MONGO_URL ?? 'mongodb://localhost:27017/?directConnection=true',
  mongoDb: process.env.MONGO_DB ?? 'bff_lab',
  upstreamTimeoutMs: num('UPSTREAM_TIMEOUT_MS', 4000),
  rateLimitPerMinute: num('RATE_LIMIT_PER_MINUTE', 5000),
  cacheVersion: process.env.CACHE_VERSION ?? 'v1',
  cacheDefaultTtlSeconds: num('CACHE_DEFAULT_TTL_SECONDS', 300),
  cacheDefaultStaleSeconds: num('CACHE_DEFAULT_STALE_SECONDS', 0),
  stampedeProtection: process.env.CACHE_STAMPEDE_PROTECTION !== 'false',
  upstream: {
    geocoding: process.env.GEOCODING_URL ?? 'https://geocoding-api.open-meteo.com/v1',
    weather: process.env.WEATHER_URL ?? 'https://api.open-meteo.com/v1',
    airQuality: process.env.AIR_QUALITY_URL ?? 'https://air-quality-api.open-meteo.com/v1',
    catalog: process.env.CATALOG_URL ?? 'https://dummyjson.com',
    pokemon: process.env.POKEMON_URL ?? 'https://pokeapi.co/api/v2',
  },
}));

export type AppConfig = ReturnType<typeof appConfig>;
