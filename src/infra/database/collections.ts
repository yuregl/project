import type { ObjectId } from 'mongodb';

export const Collections = {
  orders: 'orders',
  customers: 'customers',
  products: 'products',
  promotions: 'promotions',
  requestMetrics: 'request_metrics',
  featureFlags: 'feature_flags',
} as const;

export type OrderStatus = 'delivered' | 'shipped' | 'pending' | 'cancelled';

export interface OrderDoc {
  _id?: ObjectId;
  customerId: number;
  createdAt: Date;
  status: OrderStatus;
  channel: 'web' | 'mobile';
  items: { productId: number; title: string; category: string; unitPrice: number; quantity: number }[];
  total: number;
}

export interface CustomerDoc {
  _id: number;
  name: string;
  email: string;
  age: number;
  gender: string;
  address: { city: string; state: string; country: string };
}

export interface ProductDoc {
  _id: number;
  title: string;
  category: string;
  brand: string | null;
  price: number;
  rating: number;
}

export interface PromotionDoc {
  _id: number;
  discountPercent: number;
  label: string;
  endsAt: Date;
  updatedAt: Date;
}

export interface RequestMetricDoc {
  ts: Date;
  meta: { route: string; method: string; client: string };
  statusCode: number;
  durationMs: number;
  cacheStatus: string;
  cacheEvents: Record<string, number>;
  upstreamCalls: number;
  upstreamMs: number;
}

export interface CacheResourceOverride {
  enabled?: boolean;
  ttlSeconds?: number;
  staleSeconds?: number;
}

export interface CacheFlagDoc {
  _id: 'cache';
  enabled: boolean;
  ttlSeconds: number;
  staleSeconds: number;
  resources: Record<string, CacheResourceOverride>;
  updatedAt: Date;
}
