import { Inject, Injectable } from '@nestjs/common';
import type { Collection, Db, Document } from 'mongodb';
import { Collections, type RequestMetricDoc } from '../../../infra/database/collections';
import { MONGO_DB } from '../../../infra/database/mongo.constants';

export type TimeUnit = 'second' | 'minute' | 'hour';

@Injectable()
export class RequestMetricsRepository {
  private readonly metrics: Collection<RequestMetricDoc>;

  constructor(@Inject(MONGO_DB) db: Db) {
    this.metrics = db.collection<RequestMetricDoc>(Collections.requestMetrics);
  }

  byRoute(since: Date): Promise<Document[]> {
    return this.metrics
      .aggregate([
        { $match: { ts: { $gte: since } } },
        {
          $group: {
            _id: { route: '$meta.route', cacheStatus: '$cacheStatus' },
            requests: { $sum: 1 },
            avgMs: { $avg: '$durationMs' },
            latency: { $percentile: { input: '$durationMs', p: [0.5, 0.95, 0.99], method: 'approximate' } },
            upstreamCalls: { $sum: '$upstreamCalls' },
          },
        },
        { $sort: { '_id.cacheStatus': 1 } },
        {
          $group: {
            _id: '$_id.route',
            requests: { $sum: '$requests' },
            servedFromCache: { $sum: { $cond: [{ $eq: ['$_id.cacheStatus', 'HIT'] }, '$requests', 0] } },
            upstreamCalls: { $sum: '$upstreamCalls' },
            byCacheStatus: {
              $push: {
                cacheStatus: '$_id.cacheStatus',
                requests: '$requests',
                avgMs: { $round: ['$avgMs', 1] },
                p50: { $round: [{ $arrayElemAt: ['$latency', 0] }, 1] },
                p95: { $round: [{ $arrayElemAt: ['$latency', 1] }, 1] },
                p99: { $round: [{ $arrayElemAt: ['$latency', 2] }, 1] },
                upstreamCallsPerRequest: { $round: [{ $divide: ['$upstreamCalls', '$requests'] }, 2] },
              },
            },
          },
        },
        {
          $project: {
            _id: 0,
            route: '$_id',
            requests: 1,
            hitRatio: { $round: [{ $divide: ['$servedFromCache', '$requests'] }, 3] },
            upstreamCalls: 1,
            byCacheStatus: 1,
          },
        },
        { $sort: { requests: -1 } },
      ])
      .toArray();
  }

  timeline(since: Date, unit: TimeUnit): Promise<Document[]> {
    return this.metrics
      .aggregate([
        { $match: { ts: { $gte: since } } },
        {
          $group: {
            _id: { bucket: { $dateTrunc: { date: '$ts', unit } }, cacheStatus: '$cacheStatus' },
            requests: { $sum: 1 },
            avgMs: { $avg: '$durationMs' },
          },
        },
        {
          $group: {
            _id: '$_id.bucket',
            total: { $sum: '$requests' },
            statuses: { $push: { k: '$_id.cacheStatus', v: '$requests' } },
            avgMs: { $avg: '$avgMs' },
          },
        },
        { $sort: { _id: 1 } },
        { $project: { _id: 0, at: '$_id', total: 1, avgMs: { $round: ['$avgMs', 1] }, byCacheStatus: { $arrayToObject: '$statuses' } } },
      ])
      .toArray();
  }
}
