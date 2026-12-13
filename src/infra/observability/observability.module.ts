import { Global, Module } from '@nestjs/common';
import { RequestContextMiddleware } from '../context/request-context.middleware';
import { MetricsRecorderService } from './metrics-recorder.service';

@Global()
@Module({
  providers: [MetricsRecorderService, RequestContextMiddleware],
  exports: [MetricsRecorderService, RequestContextMiddleware],
})
export class ObservabilityModule {}
