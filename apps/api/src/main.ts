import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

import { AppModule } from './app.module';
import { EnvType } from './modules/config/helpers/env.helper';

/**
 * Starts the HTTP API with the global `/api` prefix and Swagger at `/api/docs`
 *
 * @returns {Promise<void>}
 */
const bootstrap = async (): Promise<void> => {
  const app = await NestFactory.create(AppModule);

  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }));
  app.enableShutdownHooks();

  const openAPIConfig = new DocumentBuilder()
    .setTitle('Manuals RAG API')
    .setDescription(
      'Ask questions about your manuals. Answers come only from the manuals, with citations; otherwise the API says it found nothing.'
    )
    .setVersion('0.1.0')
    .addBearerAuth()
    .build();

  SwaggerModule.setup('api/docs', app, () => SwaggerModule.createDocument(app, openAPIConfig));

  const port = app.get(ConfigService<EnvType, true>).get('API_PORT', { infer: true });

  await app.listen(port);
  Logger.log(`API on http://localhost:${port}/api — Swagger: /api/docs`, 'Bootstrap');
};

void bootstrap();
