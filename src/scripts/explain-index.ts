import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { Db, Document } from 'mongodb';
import { Collections, type OrderDoc } from '../infra/database/collections';
import { MONGO_DB } from '../infra/database/mongo.constants';
import { InfraModule } from '../infra/infra.module';

const INDEX = 'idx_customer_status_createdAt';

function stagesOf(plan: Document): string {
  const names: string[] = [];
  for (let node: Document | undefined = plan; node; node = node.inputStage as Document | undefined) names.push(node.stage as string);
  return names.join(' <- ');
}

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(InfraModule, { logger: ['error', 'warn'] });
  const orders = app.get<Db>(MONGO_DB).collection<OrderDoc>(Collections.orders);

  const filter = { customerId: 1, status: 'delivered' as const, createdAt: { $gte: new Date(Date.now() - 180 * 86_400_000) } };
  const measure = async (label: string) => {
    const explain = await orders.find(filter).sort({ createdAt: -1 }).explain('executionStats');
    const s = explain.executionStats as Document;
    return {
      cenário: label,
      plano: stagesOf(explain.queryPlanner.winningPlan as Document),
      retornados: s.nReturned,
      'chaves lidas': s.totalKeysExamined,
      'docs lidos': s.totalDocsExamined,
      ms: s.executionTimeMillis,
    };
  };

  await orders.dropIndex(INDEX).catch(() => {});
  const before = await measure('sem índice composto');

  await orders.createIndex({ customerId: 1, status: 1, createdAt: -1 }, { name: INDEX });
  const after = await measure('com índice ESR');

  console.table([before, after]);
  console.log('\nLeitura: com o índice, "docs lidos" ≈ "retornados" e não há estágio SORT (a ordem vem do próprio índice).');
  await app.close();
}

void main();
