import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { Db } from 'mongodb';
import { parseArgs } from 'node:util';
import { appConfig, type AppConfig } from '../infra/config/app.config';
import { Collections, type CustomerDoc, type OrderDoc, type OrderStatus, type ProductDoc } from '../infra/database/collections';
import { MONGO_DB } from '../infra/database/mongo.constants';
import { SchemaService } from '../infra/database/schema.service';
import { InfraModule } from '../infra/infra.module';

const logger = new Logger('Seed');

function rng(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const random = rng(42);
const pick = <T>(list: T[]): T => list[Math.floor(random() * list.length)]!;
const int = (min: number, max: number) => min + Math.floor(random() * (max - min + 1));

interface DummyUser {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
  age: number;
  gender: string;
  address: { city: string; state: string; country: string };
}
interface DummyProduct {
  id: number;
  title: string;
  category: string;
  brand?: string;
  price: number;
  rating: number;
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
  return (await res.json()) as T;
}

function randomDate(): Date {
  for (;;) {
    const d = new Date(Date.now() - random() * 365 * 86_400_000);
    const weight = d.getUTCMonth() >= 10 ? 1.8 : 1;
    if (random() * 1.8 < weight) return d;
  }
}

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { orders: { type: 'string', default: '20000' } }, strict: false });
  const orderCount = Number(values.orders);

  const app = await NestFactory.createApplicationContext(InfraModule, { logger: ['error', 'warn', 'log'] });
  const config = app.get<AppConfig>(appConfig.KEY);
  const db = app.get<Db>(MONGO_DB);

  logger.log('Baixando produtos e usuários da DummyJSON...');
  const [{ products: rawProducts }, { users }] = await Promise.all([
    fetchJson<{ products: DummyProduct[] }>(`${config.upstream.catalog}/products?limit=0&select=title,category,brand,price,rating`),
    fetchJson<{ users: DummyUser[] }>(`${config.upstream.catalog}/users?limit=0&select=firstName,lastName,email,age,gender,address`),
  ]);

  const products: ProductDoc[] = rawProducts.map((p) => ({
    _id: p.id, title: p.title, category: p.category, brand: p.brand ?? null, price: p.price, rating: p.rating,
  }));
  const customers: CustomerDoc[] = users.map((u) => ({
    _id: u.id,
    name: `${u.firstName} ${u.lastName}`,
    email: u.email,
    age: u.age,
    gender: u.gender,
    address: { city: u.address.city, state: u.address.state, country: u.address.country },
  }));

  const weightedCustomers = customers.flatMap((c, i) => Array<number>(i % 10 === 0 ? 6 : 1).fill(c._id));
  const weightedProducts = products.flatMap((p) => Array<ProductDoc>(p.price < 50 ? 5 : p.price < 500 ? 2 : 1).fill(p));
  const statusWheel: OrderStatus[] = [
    ...Array<OrderStatus>(70).fill('delivered'),
    ...Array<OrderStatus>(15).fill('shipped'),
    ...Array<OrderStatus>(8).fill('cancelled'),
    ...Array<OrderStatus>(7).fill('pending'),
  ];

  const orders: OrderDoc[] = Array.from({ length: orderCount }, () => {
    const items = Array.from({ length: int(1, 4) }, () => {
      const p = pick(weightedProducts);
      const discount = random() < 0.2 ? 0.9 : 1;
      return { productId: p._id, title: p.title, category: p.category, unitPrice: Math.round(p.price * discount * 100) / 100, quantity: int(1, 3) };
    });
    return {
      customerId: pick(weightedCustomers),
      createdAt: randomDate(),
      status: pick(statusWheel),
      channel: random() < 0.62 ? 'mobile' : 'web',
      items,
      total: Math.round(items.reduce((s, i) => s + i.unitPrice * i.quantity, 0) * 100) / 100,
    };
  });

  logger.log(`Recriando coleções em ${config.mongoDb}...`);
  await Promise.all([Collections.orders, Collections.customers, Collections.products].map((n) => db.collection(n).drop().catch(() => false)));
  await app.get(SchemaService).ensureSchema();

  await db.collection<ProductDoc>(Collections.products).insertMany(products);
  await db.collection<CustomerDoc>(Collections.customers).insertMany(customers);
  for (let i = 0; i < orders.length; i += 2000) {
    await db.collection<OrderDoc>(Collections.orders).insertMany(orders.slice(i, i + 2000), { ordered: false });
  }

  logger.log(`OK: ${products.length} produtos, ${customers.length} clientes, ${orders.length} pedidos.`);
  await app.close();
}

void main();
