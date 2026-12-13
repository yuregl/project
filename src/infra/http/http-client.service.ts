import { Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { appConfig } from '../config/app.config';
import { currentContext } from '../context/request-context';
import { UpstreamError } from './upstream.error';

@Injectable()
export class HttpClientService {
  constructor(@Inject(appConfig.KEY) private readonly config: ConfigType<typeof appConfig>) {}

  async getJson<T>(service: string, url: string): Promise<T> {
    const started = performance.now();
    let status: number | 'error' = 'error';
    try {
      const res = await fetch(url, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(this.config.upstreamTimeoutMs),
      });
      status = res.status;
      if (!res.ok) throw new UpstreamError(service, `${service} respondeu HTTP ${res.status}`, res.status);
      return (await res.json()) as T;
    } catch (err) {
      if (err instanceof UpstreamError) throw err;
      throw new UpstreamError(service, `${service} indisponível: ${(err as Error).message}`);
    } finally {
      currentContext()?.upstreamCalls.push({ service, url, durationMs: Math.round(performance.now() - started), status });
    }
  }
}
