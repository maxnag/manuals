import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Logger as PinoLogger } from 'nestjs-pino';

import { AppModule } from './app.module';
import { APP_VERSION } from './constants';
import { EnvType } from './modules/config/helpers/env.helper';

/**
 * Starts the HTTP API with the global `/api` prefix and Swagger at `/api/docs`; log lines written while it starts are
 * held until the JSON logger is ready, so none comes out in another format
 *
 * @returns {Promise<void>}
 */
const bootstrap = async (): Promise<void> => {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });

  app.useLogger(app.get(PinoLogger));

  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }));
  app.enableShutdownHooks();

  const openAPIConfig = new DocumentBuilder()
    .setTitle('Manuals RAG API')
    .setDescription(
      'Ask questions about your manuals. Answers come only from the manuals, with citations; otherwise the API says it found nothing.'
    )
    .setVersion(APP_VERSION)
    .addBearerAuth()
    .build();

  SwaggerModule.setup('api/docs', app, () => SwaggerModule.createDocument(app, openAPIConfig));

  const configService = app.get(ConfigService<EnvType, true>);
  const port = configService.get('API_PORT', { infer: true });
  const otlpEndpoint = configService.get('OTEL_EXPORTER_OTLP_ENDPOINT', { infer: true });

  await app.listen(port);
  Logger.log(`API on http://localhost:${port}/api — Swagger: /api/docs`, 'Bootstrap');
  Logger.log(
    otlpEndpoint ? `Logs: stdout and OTLP ${otlpEndpoint}` : 'Logs: stdout only, OTEL_EXPORTER_OTLP_ENDPOINT is empty',
    'Bootstrap'
  );
};

void bootstrap();
