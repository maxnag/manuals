import { normalizeEmail } from './email.helper';

describe('normalizeEmail (unit)', () => {
  it.each([
    ['as typed', 'jane@example.com', 'jane@example.com'],
    ['with capitals', 'Jane@Example.COM', 'jane@example.com'],
    ['with spaces around', '  jane@example.com\t', 'jane@example.com']
  ])('makes one sign-in name of an email %s', (_name, email, normalized) => {
    expect(normalizeEmail(email)).toBe(normalized);
  });
});
