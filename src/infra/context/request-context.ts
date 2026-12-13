import { AsyncLocalStorage } from 'node:async_hooks';

export type CacheStatus = 'HIT' | 'STALE' | 'MISS' | 'DISABLED' | 'BYPASS' | 'ERROR';

export interface CacheEvent {
  key: string;
  status: CacheStatus;
}

export interface UpstreamCall {
  service: string;
  url: string;
  durationMs: number;
  status: number | 'error';
}

export interface RequestContext {
  bypassCache: boolean;
  cacheEvents: CacheEvent[];
  upstreamCalls: UpstreamCall[];
}

export const requestContext = new AsyncLocalStorage<RequestContext>();

export function currentContext(): RequestContext | undefined {
  return requestContext.getStore();
}

export function summarizeCache(events: CacheEvent[]): string {
  if (events.length === 0) return 'NONE';
  const fromCache = events.filter((e) => e.status === 'HIT' || e.status === 'STALE').length;
  if (fromCache === events.length) return 'HIT';
  if (fromCache > 0) return 'PARTIAL';
  if (events.some((e) => e.status === 'DISABLED')) return 'DISABLED';
  return events.some((e) => e.status === 'BYPASS') ? 'BYPASS' : 'MISS';
}
