export const CACHE_RESOURCES = [
  'city',
  'weather',
  'airQuality',
  'product',
  'productsByCategory',
  'promotion',
  'pokemon',
  'analytics',
] as const;

export type CacheResource = (typeof CACHE_RESOURCES)[number];

export interface CachePolicy {
  enabled: boolean;
  ttlSeconds: number;
  staleSeconds: number;
}

export interface CachePolicyResolver {
  resolve(resource: CacheResource): CachePolicy;
}

export const CACHE_POLICY = Symbol('CACHE_POLICY');
