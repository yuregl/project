import { Injectable, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { MetricsRecorderService } from '../observability/metrics-recorder.service';
import { requestContext, summarizeCache, type RequestContext } from './request-context';

@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  constructor(private readonly metrics: MetricsRecorderService) {}

  use(req: Request, res: Response, next: NextFunction): void {
    const ctx: RequestContext = {
      bypassCache: req.headers['x-cache-bypass'] === '1',
      cacheEvents: [],
      upstreamCalls: [],
    };

    const originalWriteHead = res.writeHead;
    res.writeHead = function (this: Response, ...args: unknown[]) {
      if (!res.headersSent) writeObservabilityHeaders(res, ctx);
      return (originalWriteHead as (...a: unknown[]) => Response).apply(this, args);
    } as Response['writeHead'];

    const started = performance.now();
    res.on('finish', () => {
      if (!req.originalUrl.startsWith('/api/')) return;
      const counts: Record<string, number> = {};
      for (const e of ctx.cacheEvents) counts[e.status] = (counts[e.status] ?? 0) + 1;
      this.metrics.push({
        ts: new Date(),
        meta: {
          route: (req.route as { path?: string } | undefined)?.path ?? 'unknown',
          method: req.method,
          client: req.originalUrl.startsWith('/api/mobile/') ? 'mobile' : 'web',
        },
        statusCode: res.statusCode,
        durationMs: Math.round((performance.now() - started) * 100) / 100,
        cacheStatus: summarizeCache(ctx.cacheEvents),
        cacheEvents: counts,
        upstreamCalls: ctx.upstreamCalls.length,
        upstreamMs: ctx.upstreamCalls.reduce((sum, c) => sum + c.durationMs, 0),
      });
    });

    requestContext.run(ctx, next);
  }
}

function writeObservabilityHeaders(res: Response, ctx: RequestContext): void {
  const overall = summarizeCache(ctx.cacheEvents);
  res.setHeader('x-cache', overall);
  if (ctx.cacheEvents.length) {
    res.setHeader('x-cache-detail', ctx.cacheEvents.map((e) => `${e.key.split(':').slice(2).join(':')}=${e.status}`).join(', '));
  }
  res.setHeader('x-upstream-calls', ctx.upstreamCalls.length);
  res.setHeader(
    'server-timing',
    [`cache;desc="${overall}"`, ...ctx.upstreamCalls.map((c, i) => `${c.service}-${i};desc="${c.service}";dur=${c.durationMs}`)].join(', '),
  );
}
