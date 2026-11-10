import { RequestError } from './request-error';

describe('RequestError (unit)', () => {
  it('should be defined', () => {
    expect(RequestError).toBeDefined();
  });

  it('is an Error with the HTTP status, the message and its own name', () => {
    const error = new RequestError(409, 'Still processing');

    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(RequestError);
    expect(error.status).toBe(409);
    expect(error.message).toBe('Still processing');
    expect(error.name).toBe('RequestError');
  });
});
