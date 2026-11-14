import { AUTH_PASSWORD_MIN_LENGTH } from '@manuals/shared';

import type { AuthValuesType } from '../interfaces/auth-form.interface';
import { validateAuthForm, validateForgotPasswordForm, validateResetPasswordForm } from './auth-validation';

/**
 * Registration form with every field valid unless overridden
 *
 * @param {Partial<AuthValuesType>} overrides
 *
 * @returns {AuthValuesType}
 */
const values = (overrides: Partial<AuthValuesType> = {}): AuthValuesType => ({
  firstName: 'Jane',
  lastName: 'Doe',
  email: 'jane@example.com',
  password: 'correct horse',
  passwordRepeat: 'correct horse',
  ...overrides
});

const EMPTY: AuthValuesType = { firstName: '', lastName: '', email: '', password: '', passwordRepeat: '' };

describe('validateAuthForm (unit)', () => {
  describe('registration', () => {
    it('accepts a valid form', () => {
      expect(validateAuthForm(values(), true)).toEqual({});
    });

    it('reports every empty field, in the order of the form', () => {
      const errors = validateAuthForm(EMPTY, true);

      expect(errors).toEqual({
        firstName: 'Enter your first name',
        lastName: 'Enter your last name',
        email: 'Enter your email',
        password: 'Choose a password',
        passwordRepeat: 'Repeat the password'
      });
      expect(Object.keys(errors)).toEqual(['firstName', 'lastName', 'email', 'password', 'passwordRepeat']);
    });

    it.each([
      ['spaces only', '   ', 'Enter your first name'],
      ['an apostrophe', "O'Brien", undefined],
      ['a hyphen', 'Anne-Marie', undefined],
      ['another script', 'Анна', undefined]
    ])('first name with %s', (_name, firstName, message) => {
      expect(validateAuthForm(values({ firstName }), true).firstName).toBe(message);
    });

    it('needs a visible last name', () => {
      expect(validateAuthForm(values({ lastName: ' \t' }), true).lastName).toBe('Enter your last name');
    });

    it('needs the password to be at least the minimum length, and accepts exactly it', () => {
      const short = 'x'.repeat(AUTH_PASSWORD_MIN_LENGTH - 1);
      const exact = 'x'.repeat(AUTH_PASSWORD_MIN_LENGTH);

      expect(validateAuthForm(values({ password: short, passwordRepeat: short }), true).password).toBe(
        `At least ${AUTH_PASSWORD_MIN_LENGTH} characters`
      );
      expect(validateAuthForm(values({ password: exact, passwordRepeat: exact }), true).password).toBeUndefined();
    });

    it('needs the repeat to match exactly, case included', () => {
      expect(validateAuthForm(values({ passwordRepeat: 'correct horsE' }), true).passwordRepeat).toBe('Passwords do not match');
    });
  });

  describe('sign-in', () => {
    it('checks only email and password, without the length rule', () => {
      expect(validateAuthForm({ ...EMPTY, email: 'jane@example.com', password: 'x' }, false)).toEqual({});
    });

    it('asks for the password with sign-in wording', () => {
      expect(validateAuthForm({ ...EMPTY, email: 'jane@example.com' }, false)).toEqual({ password: 'Enter your password' });
    });
  });

  describe('email', () => {
    it.each(['', '   '])('asks for an email when it is %j', email => {
      expect(validateAuthForm(values({ email }), true).email).toBe('Enter your email');
    });

    it.each([
      ['no @', 'jane.example.com'],
      ['no local part', '@example.com'],
      ['no domain', 'jane@'],
      ['no dot in the domain', 'jane@example'],
      ['a domain starting with a dot', 'jane@.example.com'],
      ['a domain ending with a dot', 'jane@example.com.'],
      ['two @', 'jane@doe@example.com'],
      ['a space inside', 'ja ne@example.com']
    ])('refuses an email with %s', (_name, email) => {
      expect(validateAuthForm(values({ email }), true).email).toBe('Enter a valid email, e.g. jane@example.com');
    });

    it('accepts an email with spaces around it: they are trimmed', () => {
      expect(validateAuthForm(values({ email: '  jane@example.com ' }), true).email).toBeUndefined();
    });

    it('stays fast on a long input without @', () => {
      const started = performance.now();

      validateAuthForm(values({ email: 'a'.repeat(100_000) }), true);

      expect(performance.now() - started).toBeLessThan(100);
    });
  });
});

describe('validateForgotPasswordForm (unit)', () => {
  it.each([
    ['a valid email', 'jane@example.com', {}],
    ['a valid email with spaces around', '  jane@example.com ', {}],
    ['nothing', '', { email: 'Enter your email' }],
    ['spaces only', '   ', { email: 'Enter your email' }],
    ['no domain', 'jane@', { email: 'Enter a valid email, e.g. jane@example.com' }]
  ])('%s → %j', (_name, email, errors) => {
    expect(validateForgotPasswordForm({ email })).toEqual(errors);
  });
});

describe('validateResetPasswordForm (unit)', () => {
  const short = 'x'.repeat(AUTH_PASSWORD_MIN_LENGTH - 1);
  const exact = 'x'.repeat(AUTH_PASSWORD_MIN_LENGTH);

  it.each([
    ['a long enough password, repeated', exact, exact, {}],
    ['nothing', '', '', { password: 'Choose a password', passwordRepeat: 'Repeat the password' }],
    ['a password one character short', short, short, { password: `At least ${AUTH_PASSWORD_MIN_LENGTH} characters` }],
    ['a different repeat', exact, `${exact}y`, { passwordRepeat: 'Passwords do not match' }]
  ])('%s → %j', (_name, password, passwordRepeat, errors) => {
    expect(validateResetPasswordForm({ password, passwordRepeat })).toEqual(errors);
  });

  it('reports the fields in the order of the form', () => {
    expect(Object.keys(validateResetPasswordForm({ password: '', passwordRepeat: '' }))).toEqual(['password', 'passwordRepeat']);
  });
});
