import { createMock } from '@golevelup/ts-jest';
import { ArgumentsHost, HttpStatus, Logger } from '@nestjs/common';
import type { Response } from 'express';

import { APIErrorCodeEnum } from '@manuals/shared';

import { ProviderKeyRejectedError } from '../errors/provider-key-rejected.error';
import { ProviderKeyRejectedFilter } from './provider-key-rejected.filter';

describe('ProviderKeyRejectedFilter (unit)', () => {
  let filter: ProviderKeyRejectedFilter;
  let response: Response;
  let host: ArgumentsHost;

  beforeEach(() => {
    filter = new ProviderKeyRejectedFilter();
    response = createMock<Response>();
    jest.spyOn(response, 'status').mockReturnValue(response);
    host = createMock<ArgumentsHost>({ switchToHttp: () => ({ getResponse: () => response }) });
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('should be defined', () => {
    expect(filter).toBeDefined();
  });

  it.each([
    [APIErrorCodeEnum.PROVIDER_KEY_INVALID, 'rejected by the provider'],
    [APIErrorCodeEnum.PROVIDER_QUOTA_EXCEEDED, 'no credits left']
  ])('answers %s with 409, the code and what to do — never 401, which would sign the user out', (code, words) => {
    const statusSpy = jest.spyOn(response, 'status');
    const jsonSpy = jest.spyOn(response, 'json');

    filter.catch(new ProviderKeyRejectedError(code, 'openai', 'gpt-6-luna', 401), host);

    expect(statusSpy).toHaveBeenCalledWith(HttpStatus.CONFLICT);
    expect(jsonSpy).toHaveBeenCalledWith({ statusCode: HttpStatus.CONFLICT, code, message: expect.stringContaining(words) as unknown });
  });

  it('does not pass the text of the provider error to the client', () => {
    const jsonSpy = jest.spyOn(response, 'json');

    filter.catch(new ProviderKeyRejectedError(APIErrorCodeEnum.PROVIDER_KEY_INVALID, 'openai', 'gpt-6-luna', 401), host);

    expect(JSON.stringify(jsonSpy.mock.calls[0])).not.toContain('openai/gpt-6-luna');
  });
});
