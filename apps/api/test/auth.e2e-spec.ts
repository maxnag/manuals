import { createMock } from '@golevelup/ts-jest';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';

import { IAuthResponse } from '@manuals/shared';

import { AuthController } from '../src/modules/auth/controllers/auth.controller';
import { UserRepository } from '../src/modules/auth/repositories/user.repository';
import { AuthService } from '../src/modules/auth/services/auth.service';
import { LoginThrottleService } from '../src/modules/auth/services/login-throttle.service';
import { PasswordResetService } from '../src/modules/auth/services/password-reset.service';
import { PasswordService } from '../src/modules/auth/services/password.service';
import { DatabaseService } from '../src/modules/database/services/database.service';
import { WorkspaceGuard } from '../src/modules/session/guards/workspace.guard';
import { SessionRepository } from '../src/modules/session/repositories/session.repository';
import { SessionService } from '../src/modules/session/services/session.service';

const DATABASE_URL_TEST = process.env.DATABASE_URL_TEST ?? 'postgres://rag:rag@localhost:5432/rag_test';
const JWT_SECRET = 'an-e2e-secret-of-at-least-thirty-two-characters';
const PASSWORD = 'an e2e password';

const config: Record<string, unknown> = { DATABASE_URL: DATABASE_URL_TEST, AUTH_SESSION_TTL_DAYS: 1 };

describe('Accounts over HTTP (e2e, rag_test)', () => {
  let moduleFixture: TestingModule;
  let app: INestApplication<App>;
  let databaseService: DatabaseService;
  let userRepository: UserRepository;
  const emails: string[] = [];

  const newEmail = (): string => {
    const email = `e2e-auth-${randomUUID()}@example.com`;

    emails.push(email);

    return email;
  };

  const register = (body: Record<string, unknown>): request.Test =>
    request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ password: PASSWORD, first_name: 'Jane', last_name: 'Doe', ...body });

  beforeAll(async () => {
    if (!new URL(DATABASE_URL_TEST).pathname.endsWith('_test')) {
      throw new Error(`Refusing to run e2e tests against ${DATABASE_URL_TEST}: they write users; use a *_test database`);
    }

    const configService = createMock<ConfigService>();
    const loginThrottleService = createMock<LoginThrottleService>();

    jest.spyOn(loginThrottleService, 'isLocked').mockResolvedValue(false);
    jest.spyOn(configService, 'get').mockImplementation((key: string) => config[key]);

    moduleFixture = await Test.createTestingModule({
      imports: [JwtModule.register({ secret: JWT_SECRET, signOptions: { algorithm: 'HS256' }, verifyOptions: { algorithms: ['HS256'] } })],
      controllers: [AuthController],
      providers: [
        AuthService,
        SessionService,
        SessionRepository,
        PasswordService,
        UserRepository,
        WorkspaceGuard,
        DatabaseService,
        { provide: LoginThrottleService, useValue: loginThrottleService },
        { provide: PasswordResetService, useValue: createMock<PasswordResetService>() },
        { provide: ConfigService, useValue: configService }
      ]
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }));
    await app.init();

    databaseService = moduleFixture.get(DatabaseService);
    userRepository = moduleFixture.get(UserRepository);
  });

  afterAll(async () => {
    await databaseService.query('DELETE FROM users WHERE email = ANY($1::text[])', [emails]);
    await app.close();
  });

  it('registers: lower-cased email, names as entered, an argon2id hash and a workspace of its own', async () => {
    const email = newEmail();
    const response = await register({ email: email.toUpperCase(), first_name: 'Жан-Пьер', last_name: "O'Brien" }).expect(201);
    const session = response.body as IAuthResponse;
    const { rows } = await databaseService.query<{ password_hash: string; workspace_id: string }>(
      'SELECT u.password_hash, w.id AS workspace_id FROM users u JOIN workspaces w ON w.user_id = u.id WHERE u.email = $1',
      [email]
    );

    expect(session.user).toEqual(
      expect.objectContaining({ email, first_name: 'Жан-Пьер', last_name: "O'Brien", workspace_id: rows[0]?.workspace_id })
    );
    expect(session.token).toEqual(expect.any(String));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.password_hash).toMatch(/^\$argon2id\$/);
  });

  it('signs the new account in: the registration token opens /me', async () => {
    const email = newEmail();
    const { token } = (await register({ email }).expect(201)).body as IAuthResponse;

    const me = await request(app.getHttpServer()).get('/api/auth/me').set('Authorization', `Bearer ${token}`).expect(200);

    expect((me.body as IAuthResponse['user']).email).toBe(email);
  });

  it('refuses a taken email in any case with 409 email_taken, and creates no second user', async () => {
    const email = newEmail();

    await register({ email }).expect(201);
    const response = await register({ email: email.replace('e2e', 'E2E') }).expect(409);
    const { rows } = await databaseService.query<{ count: string }>('SELECT count(*) FROM users WHERE email = $1', [email]);

    expect(response.body).toEqual(expect.objectContaining({ code: 'email_taken' }));
    expect(rows[0]?.count).toBe('1');
  });

  it.each([
    ['an invalid email', { email: 'not-an-email' }],
    ['a short password', { password: 'short' }],
    ['a blank first name', { first_name: '   ' }],
    ['a missing last name', { last_name: undefined }],
    ['an unknown field', { is_admin: true }]
  ])('refuses %s with 400', async (_name, body) => {
    await register({ email: newEmail(), ...body }).expect(400);
  });

  it('signs in with the email in any case; a wrong password and an unknown email get the same 401', async () => {
    const email = newEmail();

    await register({ email }).expect(201);

    const server = app.getHttpServer();
    const signedIn = await request(server).post('/api/auth/login').send({ email: email.toUpperCase(), password: PASSWORD }).expect(200);
    const wrongPassword = await request(server).post('/api/auth/login').send({ email, password: 'wrong password' }).expect(401);
    const unknownEmail = await request(server).post('/api/auth/login').send({ email: newEmail(), password: PASSWORD }).expect(401);

    expect((signedIn.body as IAuthResponse).user.email).toBe(email);
    expect(wrongPassword.body).toEqual(unknownEmail.body);
    expect(wrongPassword.body).toEqual({ statusCode: 401, code: 'invalid_credentials', message: 'Invalid email or password' });
  });

  it('renews a valid token; refuses no token, garbage and a token of a deleted account', async () => {
    const email = newEmail();
    const { token, user } = (await register({ email }).expect(201)).body as IAuthResponse;
    const server = app.getHttpServer();

    const renewed = await request(server).post('/api/auth/refresh').set('Authorization', `Bearer ${token}`).expect(200);

    expect((renewed.body as IAuthResponse).user.id).toBe(user.id);
    await request(server).post('/api/auth/refresh').expect(401);
    await request(server).post('/api/auth/refresh').set('Authorization', 'Bearer not.a.token').expect(401);

    await databaseService.query('DELETE FROM users WHERE id = $1', [user.id]);

    const gone = await request(server).post('/api/auth/refresh').set('Authorization', `Bearer ${token}`).expect(401);

    expect(gone.body).toEqual(expect.objectContaining({ code: 'invalid_session' }));
    await request(server).get('/api/auth/me').set('Authorization', `Bearer ${token}`).expect(401);
  });

  it('UserRepository: a duplicate email gives null and rolls back nothing else; a deleted user takes its workspace along', async () => {
    const email = newEmail();
    const user = await userRepository.create({ email, firstName: 'A', lastName: 'B', passwordHash: 'h' });

    await expect(userRepository.create({ email, firstName: 'C', lastName: 'D', passwordHash: 'h' })).resolves.toBeNull();
    await expect(userRepository.findByEmail(email)).resolves.toEqual(user);
    await expect(userRepository.findById(user?.id as string)).resolves.toEqual(user);

    await databaseService.query('DELETE FROM users WHERE id = $1', [user?.id]);

    const { rows } = await databaseService.query('SELECT 1 FROM workspaces WHERE id = $1', [user?.workspaceId]);

    expect(rows).toHaveLength(0);
  });

  it('the database refuses an email that is not lower-cased, whatever the code does', async () => {
    await expect(
      databaseService.query("INSERT INTO users (email, first_name, last_name, password_hash) VALUES ('Mixed@Example.com', 'A', 'B', 'h')")
    ).rejects.toThrow(/users_email_lower_check/);
  });
});
