import { createMock } from '@golevelup/ts-jest';
import { ExecutionContext } from '@nestjs/common';
import { ROUTE_ARGS_METADATA } from '@nestjs/common/constants';
import type { HttpArgumentsHost } from '@nestjs/common/interfaces';
import type { Request } from 'express';

import { RequestId } from './request-id.decorator';

const REQUEST_ID = '3f2a9c4e-8d1b-4e6f-a7c5-0b9e2d4f6a81';

/**
 * Factory Nest calls to resolve a parameter decorated with @RequestId()
 */
type ParamFactoryType = (data: unknown, context: ExecutionContext) => unknown;

/**
 * Controller whose handler takes the request id
 */
class TestController {
  /**
   * Handler with the decorated parameter
   *
   * @param {string | undefined} _requestId
   *
   * @returns {void}
   */
  handle(@RequestId() _requestId?: string): void {}
}

/**
 * The factory Nest registered for the decorated parameter
 */
const factory = (): ParamFactoryType => {
  const metadata = Reflect.getMetadata(ROUTE_ARGS_METADATA, TestController, 'handle') as Record<string, { factory: ParamFactoryType }>;
  const [argument] = Object.values(metadata);

  if (argument === undefined) {
    throw new Error('@RequestId() registered no parameter');
  }

  return argument.factory;
};

/**
 * Execution context of an HTTP request with the given id, as the request logger left it on the request
 */
const contextOf = (id: unknown): ExecutionContext =>
  createMock<ExecutionContext>({
    switchToHttp: () => createMock<HttpArgumentsHost>({ getRequest: <T>() => ({ id }) as Partial<Request> as T })
  });

describe('RequestId (unit)', () => {
  it('should be defined', () => {
    expect(RequestId).toBeDefined();
  });

  it('resolves to the id the request logger gave the request', () => {
    expect(factory()(undefined, contextOf(REQUEST_ID))).toBe(REQUEST_ID);
  });

  it.each([
    ['no request logger installed', undefined],
    ['an id that is not a string (the default counter of pino-http)', 7]
  ])('resolves to undefined with %s', (_case, id) => {
    expect(factory()(undefined, contextOf(id))).toBeUndefined();
  });
});
