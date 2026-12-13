import 'reflect-metadata';
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { appConfig, type AppConfig } from './infra/config/app.config';
import { RequestContextMiddleware } from './infra/context/request-context.middleware';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  const requestContext = app.get(RequestContextMiddleware);
  app.use(requestContext.use.bind(requestContext));

  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));
  app.enableShutdownHooks();

  const { port } = app.get<AppConfig>(appConfig.KEY);
  await app.listen(port);
  Logger.log(`BFF ouvindo em http://localhost:${port}`, 'Bootstrap');
}

void bootstrap();
