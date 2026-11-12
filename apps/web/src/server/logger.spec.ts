/**
 * @jest-environment node
 */
import type { Logger, LoggerOptions, TransportMultiOptions, TransportTargetOptions } from 'pino';

import { LOG_MESSAGE_KEY, LOG_OTEL_RESOURCE_DETECTORS, LOG_REDACT_PATHS, LOG_SERVICE_NAMESPACE, LogLevelEnum } from '@manuals/shared';

import { LOG_SERVICE_NAME } from '../constants';

jest.mock('pino', () => ({ pino: jest.fn() }));

/**
 * The mocked pino factory: takes the options, returns the logger
 */
type PinoMockType = jest.Mock<Logger, [LoggerOptions]>;

const OTLP_ENDPOINT = 'http://localhost:3100/otlp';
const ORIGINAL_ENV = process.env;

/**
 * What a test loads: the exported logger, the options pino was created with and the line it logged on start
 */
interface ILoadedLogger {
  readonly logger: Logger;
  readonly options: LoggerOptions | undefined;
  readonly targets: readonly TransportTargetOptions[];
  readonly info: jest.Mock;
  readonly pino: PinoMockType;
}

/**
 * Imports the logger module afresh, as the dev server does after a change, with pino replaced: a real one would start
 * worker threads and an exporter
 *
 * @returns {Promise<ILoadedLogger>}
 */
const loadLogger = async (): Promise<ILoadedLogger> => {
  jest.resetModules();

  const pino = (await import('pino')).pino as unknown as PinoMockType;
  const info = jest.fn();

  pino.mockReturnValue({ info } as unknown as Logger);

  const { logger } = await import('./logger');
  const options = pino.mock.calls[0]?.[0];
  const targets = ((options?.transport as TransportMultiOptions | undefined)?.targets ?? []) as readonly TransportTargetOptions[];

  return { logger, options, targets, info, pino };
};

/**
 * Sets the environment of the next load; undefined removes a variable
 *
 * @param {Record<string, string | undefined>} env
 *
 * @returns {void}
 */
const setEnv = (env: Record<string, string | undefined>): void => {
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
};

describe('server logger (unit)', () => {
  beforeEach(() => {
    process.env = { ...ORIGINAL_ENV };
    setEnv({
      NODE_ENV: 'production',
      LOG_LEVEL: undefined,
      OTEL_EXPORTER_OTLP_ENDPOINT: undefined,
      OTEL_NODE_RESOURCE_DETECTORS: undefined
    });
    delete (globalThis as { manualsLogger?: Logger }).manualsLogger;
  });

  afterEach(() => {
    process.env = ORIGINAL_ENV;
    delete (globalThis as { manualsLogger?: Logger }).manualsLogger;
  });

  it('should be defined', async () => {
    const { logger } = await loadLogger();

    expect(logger).toBeDefined();
  });

  it('logs JSON lines with the shared message key and redaction, at LOG_LEVEL', async () => {
    setEnv({ LOG_LEVEL: LogLevelEnum.DEBUG });

    const { options } = await loadLogger();

    expect(options).toMatchObject({ level: LogLevelEnum.DEBUG, messageKey: LOG_MESSAGE_KEY, redact: [...LOG_REDACT_PATHS] });
  });

  it.each([
    ['not set', undefined],
    ['empty', ''],
    ['not a pino level', 'verbose']
  ])('logs at info when LOG_LEVEL is %s', async (_case, level) => {
    setEnv({ LOG_LEVEL: level });

    const { options, targets } = await loadLogger();

    expect(options?.level).toBe(LogLevelEnum.INFO);
    expect(targets.every(target => target.level === LogLevelEnum.INFO)).toBe(true);
  });

  it('writes readable single lines in development', async () => {
    setEnv({ NODE_ENV: 'development' });

    const { targets } = await loadLogger();

    expect(targets).toEqual([expect.objectContaining({ target: 'pino-pretty' })]);
  });

  it('writes JSON to stdout only without an OTLP endpoint, and says so on start', async () => {
    const { targets, info } = await loadLogger();

    expect(targets).toEqual([{ target: 'pino/file', level: LogLevelEnum.INFO, options: { destination: 1 } }]);
    expect(info).toHaveBeenCalledWith('Logs: stdout only, OTEL_EXPORTER_OTLP_ENDPOINT is empty');
  });

  it('also exports to OTLP with the service labels when an endpoint is set, and names it on start', async () => {
    setEnv({ OTEL_EXPORTER_OTLP_ENDPOINT: OTLP_ENDPOINT });

    const { targets, info } = await loadLogger();

    expect(targets).toHaveLength(2);
    expect(targets[1]).toEqual({
      target: 'pino-opentelemetry-transport',
      level: LogLevelEnum.INFO,
      options: {
        resourceAttributes: {
          'service.name': LOG_SERVICE_NAME,
          'service.namespace': LOG_SERVICE_NAMESPACE,
          'deployment.environment.name': 'production'
        }
      }
    });
    expect(info).toHaveBeenCalledWith(`Logs: stdout and OTLP ${OTLP_ENDPOINT}`);
  });

  it('limits what the exporter attaches to every line unless the environment says otherwise', async () => {
    await loadLogger();

    expect(process.env['OTEL_NODE_RESOURCE_DETECTORS']).toBe(LOG_OTEL_RESOURCE_DETECTORS);
  });

  it('keeps resource detectors set in the environment', async () => {
    setEnv({ OTEL_NODE_RESOURCE_DETECTORS: 'env' });

    await loadLogger();

    expect(process.env['OTEL_NODE_RESOURCE_DETECTORS']).toBe('env');
  });

  it('creates one logger per process: a module evaluated again reuses it instead of starting new worker threads', async () => {
    const first = await loadLogger();
    const second = await loadLogger();

    expect(second.logger).toBe(first.logger);
    expect(second.pino).not.toHaveBeenCalled();
  });
});
