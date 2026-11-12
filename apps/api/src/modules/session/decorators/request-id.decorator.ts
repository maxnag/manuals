import { ExecutionContext, createParamDecorator } from '@nestjs/common';
import type { Request } from 'express';

/**
 * Id the logger gave the current HTTP request; work it starts later (a queued job) logs it too. Undefined only when
 * the request logger is not installed (tests of a single module)
 */
export const RequestId = createParamDecorator((_data: unknown, context: ExecutionContext): string | undefined => {
  const { id } = context.switchToHttp().getRequest<Request>();

  return typeof id === 'string' ? id : undefined;
});
