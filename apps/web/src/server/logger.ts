import { type Logger, type TransportTargetOptions, pino } from 'pino';
import 'server-only';

import { LOG_MESSAGE_KEY, LOG_OTEL_RESOURCE_DETECTORS, LOG_REDACT_PATHS, LOG_SERVICE_NAMESPACE, LogLevelEnum } from '@manuals/shared';

import { LOG_SERVICE_NAME } from '../constants';

/**
 * The logger, kept on globalThis: the dev server re-evaluates modules on every change, and each new pino instance
 * with transports starts its own worker threads
 */
interface ILoggerHolder {
  /**
   * Logger created by the first import
   *
   * @var {Logger | undefined}
   */
  manualsLogger?: Logger;
}

/**
 * Lowest level to log: LOG_LEVEL when it names a pino level, info otherwise
 *
 * @returns {LogLevelEnum}
 */
const logLevel = (): LogLevelEnum => {
  const level = process.env['LOG_LEVEL'];

  return Object.values<string>(LogLevelEnum).includes(level ?? '') ? (level as LogLevelEnum) : LogLevelEnum.INFO;
};

/**
 * Where log lines go: readable lines in development, JSON on stdout otherwise; with an OTLP endpoint also to the log
 * store (Loki locally, Grafana Cloud in production). The exporter reads the endpoint and its auth headers from the
 * standard OTEL_EXPORTER_OTLP_* variables itself
 *
 * @param {LogLevelEnum} level
 *
 * @returns {TransportTargetOptions[]}
 */
const logTargets = (level: LogLevelEnum): TransportTargetOptions[] => {
  const nodeEnv = process.env.NODE_ENV;
  const targets: TransportTargetOptions[] = [
    nodeEnv === 'development'
      ? { target: 'pino-pretty', level, options: { messageKey: LOG_MESSAGE_KEY, singleLine: true, ignore: 'pid,hostname' } }
      : { target: 'pino/file', level, options: { destination: 1 } }
  ];

  if (process.env['OTEL_EXPORTER_OTLP_ENDPOINT']) {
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
 * Creates the logger of the server side of the web app: the same JSON lines and the same redaction as the API.
 * The exporter thread reads OTEL_* from the environment when it starts, so the default resource detectors are set
 * before it, as the API does through its configuration schema
 *
 * @returns {Logger}
 */
const createLogger = (): Logger => {
  const level = logLevel();
  const otlpEndpoint = process.env['OTEL_EXPORTER_OTLP_ENDPOINT'];

  process.env['OTEL_NODE_RESOURCE_DETECTORS'] ||= LOG_OTEL_RESOURCE_DETECTORS;

  const created = pino({ level, messageKey: LOG_MESSAGE_KEY, redact: [...LOG_REDACT_PATHS], transport: { targets: logTargets(level) } });

  created.info(otlpEndpoint ? `Logs: stdout and OTLP ${otlpEndpoint}` : 'Logs: stdout only, OTEL_EXPORTER_OTLP_ENDPOINT is empty');

  return created;
};

const holder = globalThis as ILoggerHolder;

/**
 * Logger of the proxy, the BFF and the route handlers; never imported by browser code
 */
export const logger: Logger = (holder.manualsLogger ??= createLogger());
