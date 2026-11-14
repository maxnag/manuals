import { createMock } from '@golevelup/ts-jest';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';

import { IAuthResponse } from '@manuals/shared';

import { sha256 } from '../src/helpers/hash.helper';
import { AuthController } from '../src/modules/auth/controllers/auth.controller';
import { PasswordResetRepository } from '../src/modules/auth/repositories/password-reset.repository';
import { UserRepository } from '../src/modules/auth/repositories/user.repository';
import { AuthService } from '../src/modules/auth/services/auth.service';
import { LoginThrottleService } from '../src/modules/auth/services/login-throttle.service';
import { PasswordResetService } from '../src/modules/auth/services/password-reset.service';
import { PasswordService } from '../src/modules/auth/services/password.service';
import { DatabaseService } from '../src/modules/database/services/database.service';
import { IMailMessage } from '../src/modules/mail/interfaces/mail-message.interface';
import { MailService } from '../src/modules/mail/services/mail.service';
import { RedisService } from '../src/modules/redis/services/redis.service';
import { WorkspaceGuard } from '../src/modules/session/guards/workspace.guard';
import { SessionRepository } from '../src/modules/session/repositories/session.repository';
import { SessionService } from '../src/modules/session/services/session.service';

const DATABASE_URL_TEST = process.env.DATABASE_URL_TEST ?? 'postgres://rag:rag@localhost:5432/rag_test';
const JWT_SECRET = 'an-e2e-secret-of-at-least-thirty-two-characters';
const WEB_URL = 'https://manuals.example.com';
const PASSWORD = 'an e2e password';
const NEW_PASSWORD = 'a brand new e2e password';
const LINK = /https:\/\/manuals\.example\.com\/reset-password#token=([\w-]+)/;
const MAIL_WAIT_MS = 2000;
const MAIL_POLL_MS = 20;

const config: Record<string, unknown> = { DATABASE_URL: DATABASE_URL_TEST, AUTH_SESSION_TTL_DAYS: 1, WEB_URL };

describe('Password reset over HTTP (e2e, rag_test)', () => {
  let moduleFixture: TestingModule;
  let app: INestApplication<App>;
  let databaseService: DatabaseService;
  let passwordResetRepository: PasswordResetRepository;
  let redisService: RedisService;
  const mailbox: IMailMessage[] = [];
  const emails: string[] = [];

  /**
   * Registers a fresh account and returns its email and session
   *
   * @returns {Promise<{ email: string; session: IAuthResponse }>}
   */
  const registerAccount = async (): Promise<{ email: string; session: IAuthResponse }> => {
    const email = `e2e-reset-${randomUUID()}@example.com`;

    emails.push(email);

    const response = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email, password: PASSWORD, first_name: 'Jane', last_name: 'Doe' })
      .expect(201);

    return { email, session: response.body as IAuthResponse };
  };

  /**
   * Asks for a reset link over HTTP
   *
   * @param {string} email
   *
   * @returns {request.Test}
   */
  const forgot = (email: string): request.Test => request(app.getHttpServer()).post('/api/auth/forgot-password').send({ email });

  /**
   * Sets a new password over HTTP
   *
   * @param {string} token
   * @param {string} password
   *
   * @returns {request.Test}
   */
  const reset = (token: string, password = NEW_PASSWORD): request.Test =>
    request(app.getHttpServer()).post('/api/auth/reset-password').send({ token, password });

  /**
   * Status of /me with a token
   *
   * @param {string} token
   *
   * @returns {Promise<number>}
   */
  const meStatus = async (token: string): Promise<number> =>
    (await request(app.getHttpServer()).get('/api/auth/me').set('Authorization', `Bearer ${token}`)).status;

  /**
   * Emails sent to an address so far
   *
   * @param {string} email
   *
   * @returns {IMailMessage[]}
   */
  const mailsTo = (email: string): IMailMessage[] => mailbox.filter(mail => mail.to === email);

  /**
   * Waits for the background send until the address has the given number of emails, and returns the token of the last
   *
   * @param {string} email
   * @param {number} count
   *
   * @returns {Promise<string>}
   */
  const tokenFromMail = async (email: string, count = 1): Promise<string> => {
    for (let waited = 0; waited < MAIL_WAIT_MS; waited += MAIL_POLL_MS) {
      const mails = mailsTo(email);

      if (mails.length >= count) {
        return LINK.exec(mails[count - 1]?.text ?? '')?.[1] ?? '';
      }

      await new Promise(resolve => setTimeout(resolve, MAIL_POLL_MS));
    }

    throw new Error(`No email #${count} to ${email} within ${MAIL_WAIT_MS} ms`);
  };

  /**
   * Session version stored for an account
   *
   * @param {string} email
   *
   * @returns {Promise<number | undefined>}
   */
  const sessionVersion = async (email: string): Promise<number | undefined> =>
    (await databaseService.query<{ session_version: number }>('SELECT session_version FROM users WHERE email = $1', [email])).rows[0]
      ?.session_version;

  beforeAll(async () => {
    if (!new URL(DATABASE_URL_TEST).pathname.endsWith('_test')) {
      throw new Error(`Refusing to run e2e tests against ${DATABASE_URL_TEST}: they write users; use a *_test database`);
    }

    const configService = createMock<ConfigService>();
    const loginThrottleService = createMock<LoginThrottleService>();
    const mailService = createMock<MailService>();

    redisService = createMock<RedisService>();
    jest.spyOn(loginThrottleService, 'isLocked').mockResolvedValue(false);
    jest.spyOn(configService, 'get').mockImplementation((key: string) => config[key]);
    jest.spyOn(mailService, 'send').mockImplementation(message => {
      mailbox.push(message);

      return Promise.resolve();
    });

    moduleFixture = await Test.createTestingModule({
      imports: [JwtModule.register({ secret: JWT_SECRET, signOptions: { algorithm: 'HS256' }, verifyOptions: { algorithms: ['HS256'] } })],
      controllers: [AuthController],
      providers: [
        AuthService,
        PasswordResetService,
        PasswordResetRepository,
        SessionService,
        SessionRepository,
        PasswordService,
        UserRepository,
        WorkspaceGuard,
        DatabaseService,
        { provide: LoginThrottleService, useValue: loginThrottleService },
        { provide: MailService, useValue: mailService },
        { provide: RedisService, useValue: redisService },
        { provide: ConfigService, useValue: configService }
      ]
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }));
    await app.init();

    databaseService = moduleFixture.get(DatabaseService);
    passwordResetRepository = moduleFixture.get(PasswordResetRepository);
  });

  beforeEach(() => {
    mailbox.length = 0;
    jest.spyOn(redisService.client, 'set').mockResolvedValue('OK');
  });

  afterAll(async () => {
    await databaseService.query('DELETE FROM users WHERE email = ANY($1::text[])', [emails]);
    await app.close();
  });

  it('resets the password by the emailed link: the old password and every old session stop working', async () => {
    const { email, session } = await registerAccount();
    const server = app.getHttpServer();

    await forgot(email.toUpperCase()).expect(202);

    const token = await tokenFromMail(email);
    const response = await reset(token).expect(200);
    const renewed = response.body as IAuthResponse;

    expect(renewed.user.email).toBe(email);
    expect(renewed.token).not.toBe(session.token);
    await expect(meStatus(session.token)).resolves.toBe(401);
    await expect(meStatus(renewed.token)).resolves.toBe(200);
    await request(server).post('/api/auth/login').send({ email, password: PASSWORD }).expect(401);
    await request(server).post('/api/auth/login').send({ email, password: NEW_PASSWORD }).expect(200);
    await expect(sessionVersion(email)).resolves.toBe(1);
  });

  it('a link works once: the second use gets 400 invalid_reset_token and changes nothing', async () => {
    const { email } = await registerAccount();

    await forgot(email).expect(202);
    const token = await tokenFromMail(email);

    await reset(token).expect(200);
    const second = await reset(token, 'yet another password').expect(400);

    expect(second.body).toEqual(expect.objectContaining({ code: 'invalid_reset_token' }));
    await request(app.getHttpServer()).post('/api/auth/login').send({ email, password: NEW_PASSWORD }).expect(200);
    await expect(sessionVersion(email)).resolves.toBe(1);
  });

  it('stores only the sha256 of the token: the table alone gives no working link', async () => {
    const { email, session } = await registerAccount();

    await forgot(email).expect(202);
    const token = await tokenFromMail(email);
    const { rows } = await databaseService.query<{ token_hash: string }>(
      'SELECT token_hash FROM password_reset_tokens WHERE user_id = $1',
      [session.user.id]
    );

    expect(rows).toEqual([{ token_hash: sha256(token) }]);
  });

  it('answers 202 for an email without an account too, and sends nothing', async () => {
    const email = `e2e-reset-nobody-${randomUUID()}@example.com`;

    await forgot(email).expect(202);
    await new Promise(resolve => setTimeout(resolve, 200));

    expect(mailsTo(email)).toHaveLength(0);
  });

  it('sends nothing while the cooldown of the address runs', async () => {
    const { email } = await registerAccount();

    jest.spyOn(redisService.client, 'set').mockResolvedValue(null);
    await forgot(email).expect(202);
    await new Promise(resolve => setTimeout(resolve, 200));

    expect(mailsTo(email)).toHaveLength(0);
  });

  it('a newer link replaces the older one: only the latest email works', async () => {
    const { email } = await registerAccount();

    await forgot(email).expect(202);
    const older = await tokenFromMail(email, 1);

    await forgot(email).expect(202);
    const newer = await tokenFromMail(email, 2);

    expect(newer).not.toBe(older);
    await reset(older).expect(400);
    await reset(newer).expect(200);
  });

  it('refuses an expired link with 400 invalid_reset_token', async () => {
    const { email, session } = await registerAccount();

    await forgot(email).expect(202);
    const token = await tokenFromMail(email);

    await databaseService.query("UPDATE password_reset_tokens SET expires_at = now() - interval '1 second' WHERE user_id = $1", [
      session.user.id
    ]);

    const response = await reset(token).expect(400);

    expect(response.body).toEqual(expect.objectContaining({ code: 'invalid_reset_token' }));
    await expect(sessionVersion(email)).resolves.toBe(0);
  });

  it('of two resets with one link at the same moment, exactly one wins', async () => {
    const { email } = await registerAccount();

    await forgot(email).expect(202);
    const token = await tokenFromMail(email);

    const statuses = (await Promise.all([reset(token), reset(token, 'the other new password')])).map(({ status }) => status);

    expect(statuses.toSorted((left, right) => left - right)).toEqual([200, 400]);
    await expect(sessionVersion(email)).resolves.toBe(1);
  });

  it.each([
    ['forgot-password', 'an invalid email', { email: 'not-an-email' }],
    ['forgot-password', 'an unknown field', { email: 'jane@example.com', is_admin: true }],
    ['reset-password', 'a missing token', { password: NEW_PASSWORD }],
    ['reset-password', 'a token with foreign characters', { token: 'abc/../def', password: NEW_PASSWORD }],
    ['reset-password', 'a token longer than any we issue', { token: 'a'.repeat(129), password: NEW_PASSWORD }],
    ['reset-password', 'a short password', { token: 'abc', password: 'short' }]
  ])('%s refuses %s with 400', async (route, _name, body) => {
    await request(app.getHttpServer()).post(`/api/auth/${route}`).send(body).expect(400);
  });

  it('PasswordResetRepository.replace() drops expired links of every user along the way', async () => {
    const first = await registerAccount();
    const second = await registerAccount();

    await databaseService.query(
      "INSERT INTO password_reset_tokens (token_hash, user_id, expires_at) VALUES ($1, $2, now() - interval '1 minute')",
      [sha256(randomUUID()), first.session.user.id]
    );
    await passwordResetRepository.replace(second.session.user.id, sha256(randomUUID()), 60);

    const { rows } = await databaseService.query<{ user_id: string }>(
      'SELECT user_id FROM password_reset_tokens WHERE user_id = ANY($1::uuid[])',
      [[first.session.user.id, second.session.user.id]]
    );

    expect(rows).toEqual([{ user_id: second.session.user.id }]);
  });

  it('PasswordResetRepository.replace() sets the expiry by the database clock', async () => {
    const { session } = await registerAccount();

    await passwordResetRepository.replace(session.user.id, sha256(randomUUID()), 60);

    const { rows } = await databaseService.query<{ minutes: number }>(
      'SELECT round(extract(epoch FROM expires_at - now()) / 60)::int AS minutes FROM password_reset_tokens WHERE user_id = $1',
      [session.user.id]
    );

    expect(rows[0]?.minutes).toBe(60);
  });

  it('deleting the account deletes its links', async () => {
    const { email, session } = await registerAccount();

    await forgot(email).expect(202);
    await tokenFromMail(email);
    await databaseService.query('DELETE FROM users WHERE id = $1', [session.user.id]);

    const { rows } = await databaseService.query('SELECT 1 FROM password_reset_tokens WHERE user_id = $1', [session.user.id]);

    expect(rows).toHaveLength(0);
  });
});
