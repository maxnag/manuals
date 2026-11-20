import { ArgumentsHost, Catch, ExceptionFilter, HttpStatus, Logger } from '@nestjs/common';
import type { Response } from 'express';

import { ProviderKeyRejectedError } from '../errors/provider-key-rejected.error';

/**
 * Answers a request whose provider refused the workspace API key with 409 and the error code, wherever in the pipeline
 * the provider was called (translation, embedding, generation). Never 401: the web app reads 401 as an expired session
 * and signs the user out
 */
@Catch(ProviderKeyRejectedError)
export class ProviderKeyRejectedFilter implements ExceptionFilter<ProviderKeyRejectedError> {
  /**
   * Logger
   *
   * @var {Logger}
   */
  private readonly logger = new Logger(ProviderKeyRejectedFilter.name);

  /**
   * Writes the 409 response
   *
   * @param {ProviderKeyRejectedError} error
   * @param {ArgumentsHost} host
   *
   * @returns {void}
   */
  catch(error: ProviderKeyRejectedError, host: ArgumentsHost): void {
    this.logger.log({ message: 'Request refused: the provider rejected the API key', reason: error.message });

    host
      .switchToHttp()
      .getResponse<Response>()
      .status(HttpStatus.CONFLICT)
      .json({ statusCode: HttpStatus.CONFLICT, code: error.code, message: error.userMessage });
  }
}
