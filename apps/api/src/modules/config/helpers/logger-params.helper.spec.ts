import { createMock } from '@golevelup/ts-jest';
import { HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isUUID } from 'class-validator';
import type { Request, Response } from 'express';
import type { TransportMultiOptions, TransportTargetOptions } from 'pino';
import type { Options } from 'pino-http';

import {
  LOG_MESSAGE_KEY,
  LOG_REDACT_PATHS,
  LOG_REQUEST_ID_KEY,
  LOG_SERVICE_NAMESPACE,
  LogLevelEnum,
  NodeEnvEnum,
  REQUEST_ID_HEADER
} from '@manuals/shared';

import { LOG_SERVICE_NAME } from '../../../constants';
import { EnvType } from './env.helper';
import { loggerParams, requestId, requestLogLevel } from './logger-params.helper';

const REQUEST_ID = '3f2a9c4e-8d1b-4e6f-a7c5-0b9e2d4f6a81';
const OTLP_ENDPOINT = 'http://localhost:3100/otlp';

/**
 * Request with the given request id header, as Express parses it
 */
const requestWith = (header?: string | string[]): Request => createMock<Request>({ headers: { [REQUEST_ID_HEADER]: header } });

/**
 * Response with the given status code
 */
const responseWith = (statusCode: number): Response => createMock<Response>({ statusCode });

/**
 * HTTP logger options built from the given environment; the mock answers by key, so each branch is reachable
 */
const httpOptionsOf = (
  env: Partial<Record<'LOG_LEVEL' | 'NODE_ENV' | 'OTEL_EXPORTER_OTLP_ENDPOINT', string>>
): Options<Request, Response> => {
  const configService = createMock<ConfigService<EnvType, true>>();

  jest.spyOn(configService, 'get').mockImplementation((key: string) => env[key as keyof typeof env]);

  return loggerParams(configService).pinoHttp as Options<Request, Response>;
};

/**
 * Transport targets of the HTTP logger options
 */
const targetsOf = (options: Options<Request, Response>): readonly TransportTargetOptions[] =>
  (options.transport as TransportMultiOptions).targets as readonly TransportTargetOptions[];

describe('logger params (unit)', () => {
  describe('requestId()', () => {
    it('keeps the UUID the web app sent and returns it in the response header', () => {
      const response = createMock<Response>();
      const headerSpy = jest.spyOn(response, 'setHeader');

      expect(requestId(requestWith(REQUEST_ID), response)).toBe(REQUEST_ID);
      expect(headerSpy).toHaveBeenCalledWith(REQUEST_ID_HEADER, REQUEST_ID);
    });

    it.each([
      ['no header', undefined],
      ['an empty header', ''],
      ['a header that is not a UUID', 'abc-123'],
      ['a UUID with a log line injected after it', `${REQUEST_ID}\n{"level":"error"}`],
      ['the header sent twice', [REQUEST_ID, REQUEST_ID]]
    ])('replaces %s with a new UUID and returns that one', (_case, header) => {
      const response = createMock<Response>();
      const headerSpy = jest.spyOn(response, 'setHeader');

      const id = requestId(requestWith(header), response);

      expect(isUUID(id)).toBe(true);
      expect(id).not.toBe(REQUEST_ID);
      expect(headerSpy).toHaveBeenCalledWith(REQUEST_ID_HEADER, id);
    });

    it('gives every request without an id its own one', () => {
      expect(requestId(requestWith(), createMock<Response>())).not.toBe(requestId(requestWith(), createMock<Response>()));
    });
  });

  describe('requestLogLevel()', () => {
    it.each([
      [HttpStatus.OK, LogLevelEnum.INFO],
      [HttpStatus.BAD_REQUEST, LogLevelEnum.INFO],
      [HttpStatus.NOT_FOUND, LogLevelEnum.INFO],
      [499, LogLevelEnum.INFO],
      [HttpStatus.TOO_MANY_REQUESTS, LogLevelEnum.WARN],
      [HttpStatus.SERVICE_UNAVAILABLE, LogLevelEnum.WARN],
      [HttpStatus.INTERNAL_SERVER_ERROR, LogLevelEnum.ERROR],
      [HttpStatus.BAD_GATEWAY, LogLevelEnum.ERROR]
    ])('logs a response with status %s at %s', (status, level) => {
      expect(requestLogLevel(createMock<Request>(), responseWith(status))).toBe(level);
    });

    it('logs a request that failed with an error at error even when the status looks fine', () => {
      expect(requestLogLevel(createMock<Request>(), responseWith(HttpStatus.OK), new Error('socket hang up'))).toBe(LogLevelEnum.ERROR);
    });
  });

  describe('loggerParams()', () => {
    it('logs at the configured level with the shared message key, redaction and request id field', () => {
      const options = httpOptionsOf({ LOG_LEVEL: LogLevelEnum.DEBUG, NODE_ENV: NodeEnvEnum.PRODUCTION });

      expect(options).toMatchObject({
        level: LogLevelEnum.DEBUG,
        messageKey: LOG_MESSAGE_KEY,
        redact: [...LOG_REDACT_PATHS],
        genReqId: requestId,
        quietReqLogger: true,
        customAttributeKeys: { reqId: LOG_REQUEST_ID_KEY, responseTime: 'duration_ms' },
        customLogLevel: requestLogLevel
      });
    });

    it('writes readable single lines in development', () => {
      const targets = targetsOf(httpOptionsOf({ LOG_LEVEL: LogLevelEnum.INFO, NODE_ENV: NodeEnvEnum.DEVELOPMENT }));

      expect(targets).toEqual([expect.objectContaining({ target: 'pino-pretty', level: LogLevelEnum.INFO })]);
    });

    it.each([NodeEnvEnum.PRODUCTION, NodeEnvEnum.TEST])('writes JSON to stdout in %s', nodeEnv => {
      const targets = targetsOf(httpOptionsOf({ LOG_LEVEL: LogLevelEnum.INFO, NODE_ENV: nodeEnv }));

      expect(targets).toEqual([{ target: 'pino/file', level: LogLevelEnum.INFO, options: { destination: 1 } }]);
    });

    it('also exports to OTLP with the service labels when an endpoint is set', () => {
      const targets = targetsOf(
        httpOptionsOf({ LOG_LEVEL: LogLevelEnum.WARN, NODE_ENV: NodeEnvEnum.PRODUCTION, OTEL_EXPORTER_OTLP_ENDPOINT: OTLP_ENDPOINT })
      );

      expect(targets).toHaveLength(2);
      expect(targets[1]).toEqual({
        target: 'pino-opentelemetry-transport',
        level: LogLevelEnum.WARN,
        options: {
          resourceAttributes: {
            'service.name': LOG_SERVICE_NAME,
            'service.namespace': LOG_SERVICE_NAMESPACE,
            'deployment.environment.name': NodeEnvEnum.PRODUCTION
          }
        }
      });
    });

    it('does not log health checks and logs every other path', () => {
      const { autoLogging } = httpOptionsOf({ NODE_ENV: NodeEnvEnum.PRODUCTION });
      const ignore = (autoLogging as { ignore: (request: Request) => boolean }).ignore;

      expect(ignore(createMock<Request>({ originalUrl: '/api/health' }))).toBe(true);
      expect(ignore(createMock<Request>({ originalUrl: '/api/chat' }))).toBe(false);
      expect(ignore(createMock<Request>({ originalUrl: '/api/health?verbose=1' }))).toBe(false);
    });

    it('writes only the method, the path and the status of a request: no headers, cookies or bodies', () => {
      const { serializers } = httpOptionsOf({ NODE_ENV: NodeEnvEnum.PRODUCTION });
      const request = { method: 'POST', url: '/api/chat', headers: { authorization: 'Bearer secret' }, body: { question: 'q' } };

      expect(serializers?.['req']?.(request)).toEqual({ method: 'POST', url: '/api/chat' });
      expect(serializers?.['res']?.({ statusCode: HttpStatus.OK, headers: { 'set-cookie': 'manuals_session=x' } })).toEqual({
        status_code: HttpStatus.OK
      });
    });
  });
});
