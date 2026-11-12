import { HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isUUID } from 'class-validator';
import type { Request, Response } from 'express';
import type { Params } from 'nestjs-pino';
import { randomUUID } from 'node:crypto';
import type { LevelWithSilent, TransportTargetOptions } from 'pino';

import {
  LOG_MESSAGE_KEY,
  LOG_REDACT_PATHS,
  LOG_REQUEST_ID_KEY,
  LOG_SERVICE_NAMESPACE,
  LogLevelEnum,
  NodeEnvEnum,
  REQUEST_ID_HEADER
} from '@manuals/shared';

import { LOG_SERVICE_NAME, LOG_UNLOGGED_PATHS } from '../../../constants';
import { EnvType } from './env.helper';

/**
 * Id of a request: the one the web app sent when it is a UUID, so both services log the same value; a new one
 * otherwise, since a header from outside is never trusted as is. The response carries it back
 *
 * @param {Request} request
 * @param {Response} response
 *
 * @returns {string}
 */
export const requestId = (request: Request, response: Response): string => {
  const sent = request.headers[REQUEST_ID_HEADER];
  const id = typeof sent === 'string' && isUUID(sent) ? sent : randomUUID();

  response.setHeader(REQUEST_ID_HEADER, id);

  return id;
};

/**
 * Level of the line that closes a request, by who has to act: overload and intended unavailability are handled
 * (`warn`), any other 5xx is a bug (`error`), a refused client request is an ordinary event (`info`)
 *
 * @param {Request} _request
 * @param {Response} response
 * @param {Error} error
 *
 * @returns {LevelWithSilent}
 */
export const requestLogLevel = (_request: Request, response: Response, error?: Error): LevelWithSilent => {
  if (response.statusCode === +HttpStatus.TOO_MANY_REQUESTS || response.statusCode === +HttpStatus.SERVICE_UNAVAILABLE) {
    return LogLevelEnum.WARN;
  }

  return error !== undefined || response.statusCode >= +HttpStatus.INTERNAL_SERVER_ERROR ? LogLevelEnum.ERROR : LogLevelEnum.INFO;
};

/**
 * Where log lines go: readable lines in development, JSON on stdout otherwise; with an OTLP endpoint also to the log
 * store (Loki locally, Grafana Cloud in production). The exporter reads the endpoint and its auth headers from the
 * standard OTEL_EXPORTER_OTLP_* variables itself
 *
 * @param {ConfigService<EnvType, true>} configService
 *
 * @returns {TransportTargetOptions[]}
 */
const logTargets = (configService: ConfigService<EnvType, true>): TransportTargetOptions[] => {
  const level = configService.get('LOG_LEVEL', { infer: true });
  const nodeEnv = configService.get('NODE_ENV', { infer: true });
  const targets: TransportTargetOptions[] = [
    nodeEnv === NodeEnvEnum.DEVELOPMENT
      ? { target: 'pino-pretty', level, options: { messageKey: LOG_MESSAGE_KEY, singleLine: true, ignore: 'pid,hostname' } }
      : { target: 'pino/file', level, options: { destination: 1 } }
  ];

  if (configService.get('OTEL_EXPORTER_OTLP_ENDPOINT', { infer: true }) !== undefined) {
    targets.push({
      target: 'pino-opentelemetry-transport',
      level,
      options: {
        resourceAttributes: {
          'service.name': LOG_SERVICE_NAME,
          'service.namespace': LOG_SERVICE_NAMESPACE,
          'deployment.environment.name': nodeEnv
        }
      }
    });
  }

  return targets;
};

/**
 * Settings of the HTTP API logger: one JSON line per event with the request id on every line of a request, request
 * lines without headers or bodies, credentials redacted
 *
 * @param {ConfigService<EnvType, true>} configService
 *
 * @returns {Params<Request, Response>}
 */
export const loggerParams = (configService: ConfigService<EnvType, true>): Params<Request, Response> => ({
  pinoHttp: {
    level: configService.get('LOG_LEVEL', { infer: true }),
    messageKey: LOG_MESSAGE_KEY,
    redact: [...LOG_REDACT_PATHS],
    transport: { targets: logTargets(configService) },
    genReqId: requestId,
    quietReqLogger: true,
    customAttributeKeys: { reqId: LOG_REQUEST_ID_KEY, responseTime: 'duration_ms' },
    customLogLevel: requestLogLevel,
    autoLogging: { ignore: request => LOG_UNLOGGED_PATHS.has(request.originalUrl) },
    serializers: {
      req: (request: Pick<Request, 'method' | 'url'>) => ({ method: request.method, url: request.url }),
      res: (response: Pick<Response, 'statusCode'>) => ({ status_code: response.statusCode })
    }
  }
});
