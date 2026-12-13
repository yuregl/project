import { Catch, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import { UpstreamError } from './upstream.error';

@Catch(UpstreamError)
export class UpstreamExceptionFilter implements ExceptionFilter {
  catch(err: UpstreamError, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    const notFound = err.statusCode === 404;
    res.status(notFound ? 404 : 502).json({
      error: notFound ? 'not_found' : 'bad_gateway',
      service: err.service,
      message: err.message,
    });
  }
}
