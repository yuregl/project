export function buildCacheKeys(version: string) {
  const prefix = `bff:${version}`;
  return {
    prefix,
    stats: 'bff:stats:cache',
    lock: (key: string) => `lock:${key}`,
    city: (name: string) => `${prefix}:city:${name.trim().toLowerCase().replace(/\s+/g, '-')}`,
    weather: (lat: number, lon: number) => `${prefix}:weather:${lat.toFixed(2)}:${lon.toFixed(2)}`,
    airQuality: (lat: number, lon: number) => `${prefix}:air-quality:${lat.toFixed(2)}:${lon.toFixed(2)}`,
    product: (id: number) => `${prefix}:product:${id}`,
    productsByCategory: (slug: string, limit: number) => `${prefix}:category:${slug}:${limit}`,
    promotion: (productId: number) => `${prefix}:promotion:${productId}`,
    pokemon: (name: string) => `${prefix}:pokemon:${name.toLowerCase()}`,
    pokemonSpecies: (name: string) => `${prefix}:pokemon-species:${name.toLowerCase()}`,
    evolutionChain: (id: string) => `${prefix}:evolution-chain:${id}`,
    analytics: (name: string, params: Record<string, string | number>) =>
      `${prefix}:analytics:${name}:${new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])).toString()}`,
  };
}

export type CacheKeys = ReturnType<typeof buildCacheKeys>;
