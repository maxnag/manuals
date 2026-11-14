import { createMock } from '@golevelup/ts-jest';
import { INestApplication, Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { randomBytes, randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';

import { APIErrorCodeEnum, IAuthResponse, IProviderSettingsResponse } from '@manuals/shared';

import { SERVER_CHAT_PROVIDER_CHAIN, SERVER_EMBEDDING_PROVIDER } from '../src/constants';
import { AuthController } from '../src/modules/auth/controllers/auth.controller';
import { UserRepository } from '../src/modules/auth/repositories/user.repository';
import { AuthService } from '../src/modules/auth/services/auth.service';
import { LoginThrottleService } from '../src/modules/auth/services/login-throttle.service';
import { PasswordResetService } from '../src/modules/auth/services/password-reset.service';
import { PasswordService } from '../src/modules/auth/services/password.service';
import { DatabaseService } from '../src/modules/database/services/database.service';
import { DocumentsService } from '../src/modules/documents/services/documents.service';
import { ProviderKeyRejectedError } from '../src/modules/providers/errors/provider-key-rejected.error';
import { IEmbeddingProvider } from '../src/modules/providers/interfaces/embedding-provider.interface';
import { ModelRepository } from '../src/modules/providers/repositories/model.repository';
import { ProviderKeyRepository } from '../src/modules/providers/repositories/provider-key.repository';
import { ProviderKeyCipherService } from '../src/modules/providers/services/provider-key-cipher.service';
import { WorkspaceProvidersService } from '../src/modules/providers/services/workspace-providers.service';
import { WorkspaceGuard } from '../src/modules/session/guards/workspace.guard';
import { SessionRepository } from '../src/modules/session/repositories/session.repository';
import { SessionService } from '../src/modules/session/services/session.service';
import { SettingsController } from '../src/modules/settings/controllers/settings.controller';
import { SettingsService } from '../src/modules/settings/services/settings.service';

const DATABASE_URL_TEST = process.env.DATABASE_URL_TEST ?? 'postgres://rag:rag@localhost:5432/rag_test';
const JWT_SECRET = 'an-e2e-secret-of-at-least-thirty-two-characters';
const API_KEY = 'sk-proj-0123456789abcdefghij';
const EMBEDDING_MODEL = 'text-embedding-3-small';

const config: Record<string, unknown> = {
  DATABASE_URL: DATABASE_URL_TEST,
  AUTH_SESSION_TTL_DAYS: 1,
  PROVIDER_ENV_FALLBACK: false,
  PROVIDER_KEY_ENCRYPTION_KEYS: new Map([[1, randomBytes(32)]]),
  EMBEDDING_BATCH_SIZE: 16
};

describe('API keys over HTTP (e2e, rag_test)', () => {
  let moduleFixture: TestingModule;
  let app: INestApplication<App>;
  let databaseService: DatabaseService;
  let verifySpy: jest.SpiedFunction<WorkspaceProvidersService['verifyKey']>;
  let lunaId: number;
  let terraId: number;
  const userIds: string[] = [];

  const createSession = async (): Promise<string> => {
    const response = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email: `e2e-${randomUUID()}@example.com`, password: 'an e2e password', first_name: 'E2E', last_name: 'User' })
      .expect(201);
    const session = response.body as IAuthResponse;

    userIds.push(session.user.id);

    return `Bearer ${session.token}`;
  };

  const settingsOf = async (auth: string): Promise<IProviderSettingsResponse> =>
    (await request(app.getHttpServer()).get('/api/settings/providers').set('Authorization', auth).expect(200))
      .body as IProviderSettingsResponse;

  beforeAll(async () => {
    if (!new URL(DATABASE_URL_TEST).pathname.endsWith('_test')) {
      throw new Error(`Refusing to run e2e tests against ${DATABASE_URL_TEST}: they change the catalog; use a *_test database`);
    }

    const configService = createMock<ConfigService>();

    jest.spyOn(configService, 'get').mockImplementation((key: string) => config[key]);

    moduleFixture = await Test.createTestingModule({
      imports: [JwtModule.register({ secret: JWT_SECRET, signOptions: { algorithm: 'HS256' }, verifyOptions: { algorithms: ['HS256'] } })],
      controllers: [AuthController, SettingsController],
      providers: [
        AuthService,
        SessionService,
        SessionRepository,
        PasswordService,
        UserRepository,
        WorkspaceGuard,
        SettingsService,
        WorkspaceProvidersService,
        ProviderKeyCipherService,
        ProviderKeyRepository,
        ModelRepository,
        DatabaseService,
        { provide: ConfigService, useValue: configService },
        { provide: LoginThrottleService, useValue: createMock<LoginThrottleService>() },
        { provide: PasswordResetService, useValue: createMock<PasswordResetService>() },
        { provide: DocumentsService, useValue: createMock<DocumentsService>() },
        { provide: SERVER_EMBEDDING_PROVIDER, useValue: createMock<IEmbeddingProvider>() },
        { provide: SERVER_CHAT_PROVIDER_CHAIN, useValue: [] }
      ]
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }));
    await app.init();

    databaseService = moduleFixture.get(DatabaseService);
    await databaseService.query('UPDATE models SET score_threshold = 0.42 WHERE model = $1', [EMBEDDING_MODEL]);

    const { rows } = await databaseService.query<{ model: string; id: number }>(
      `SELECT model, id FROM models WHERE model IN ('gpt-6-luna', 'gpt-6.1-terra')`
    );

    lunaId = rows.find(row => row.model === 'gpt-6-luna')?.id as number;
    terraId = rows.find(row => row.model === 'gpt-6.1-terra')?.id as number;
  });

  beforeEach(() => {
    verifySpy = jest.spyOn(moduleFixture.get(WorkspaceProvidersService), 'verifyKey').mockResolvedValue();
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await databaseService.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [userIds]);
    await databaseService.query('UPDATE models SET score_threshold = NULL WHERE model = $1', [EMBEDDING_MODEL]);
    await app.close();
  });

  it('refuses requests without a valid session token', async () => {
    await request(app.getHttpServer()).get('/api/settings/providers').expect(401);
    await request(app.getHttpServer()).put('/api/settings/providers/openai').send({ api_key: API_KEY, chat_model_id: lunaId }).expect(401);
  });

  it('refuses the still valid token of a deleted account with 401 before the key reaches the provider', async () => {
    const auth = await createSession();

    await databaseService.query('DELETE FROM users WHERE id = $1', [userIds.at(-1)]);

    await request(app.getHttpServer()).get('/api/settings/providers').set('Authorization', auth).expect(401);
    await request(app.getHttpServer())
      .put('/api/settings/providers/openai')
      .set('Authorization', auth)
      .send({ api_key: API_KEY, chat_model_id: lunaId })
      .expect(401);
    expect(verifySpy).not.toHaveBeenCalled();
  });

  it('lists OpenAI without a key for a new account, and tells that a key is required', async () => {
    const settings = await settingsOf(await createSession());

    expect(settings.server_fallback).toBe(false);
    expect(settings.providers).toMatchObject([{ code: 'openai', key: null, embedding_model: { model: EMBEDDING_MODEL } }]);
  });

  it('stores a checked key encrypted, shows only its hint and keeps it from other workspaces', async () => {
    const alice = await createSession();
    const bob = await createSession();

    const response = await request(app.getHttpServer())
      .put('/api/settings/providers/openai')
      .set('Authorization', alice)
      .send({ api_key: API_KEY, chat_model_id: lunaId })
      .expect(200);
    const { rows } = await databaseService.query<{ api_key_ciphertext: Buffer }>('SELECT api_key_ciphertext FROM workspace_provider_keys');

    expect(verifySpy).toHaveBeenCalledWith(expect.objectContaining({ code: 'openai' }), API_KEY);
    expect((response.body as IProviderSettingsResponse).providers[0]?.key).toMatchObject({ hint: 'sk-…ghij', chat_model_id: lunaId });
    expect(JSON.stringify(response.body)).not.toContain(API_KEY);
    expect(rows.every(row => !row.api_key_ciphertext.toString('utf8').includes('sk-proj'))).toBe(true);

    expect((await settingsOf(bob)).providers[0]?.key).toBeNull();
    await request(app.getHttpServer()).delete('/api/settings/providers/openai').set('Authorization', bob).expect(204);
    expect((await settingsOf(alice)).providers[0]?.key).not.toBeNull();
  });

  it('changes only the chat model of the stored key, and refuses that without a key', async () => {
    const auth = await createSession();
    const server = app.getHttpServer();

    await request(server).put('/api/settings/providers/openai').set('Authorization', auth).send({ chat_model_id: terraId }).expect(404);
    await request(server)
      .put('/api/settings/providers/openai')
      .set('Authorization', auth)
      .send({ api_key: API_KEY, chat_model_id: lunaId })
      .expect(200);
    verifySpy.mockClear();

    const response = await request(server)
      .put('/api/settings/providers/openai')
      .set('Authorization', auth)
      .send({ chat_model_id: terraId })
      .expect(200);

    expect((response.body as IProviderSettingsResponse).providers[0]?.key?.chat_model_id).toBe(terraId);
    expect(verifySpy).not.toHaveBeenCalled();
  });

  it('answers a key the provider refuses with 422 and the code, never 401, and stores nothing', async () => {
    const auth = await createSession();

    verifySpy.mockRejectedValue(new ProviderKeyRejectedError(APIErrorCodeEnum.PROVIDER_KEY_INVALID, 'openai', EMBEDDING_MODEL, 401));

    const response = await request(app.getHttpServer())
      .put('/api/settings/providers/openai')
      .set('Authorization', auth)
      .send({ api_key: API_KEY, chat_model_id: lunaId })
      .expect(422);

    expect(response.body).toMatchObject({ code: APIErrorCodeEnum.PROVIDER_KEY_INVALID });
    expect((await settingsOf(auth)).providers[0]?.key).toBeNull();
  });

  it('refuses malformed bodies, a chat model of nothing in the catalog and a provider that takes no keys', async () => {
    const auth = await createSession();
    const server = app.getHttpServer();

    await request(server)
      .put('/api/settings/providers/openai')
      .set('Authorization', auth)
      .send({ api_key: 'sk-short', chat_model_id: lunaId })
      .expect(400);
    await request(server)
      .put('/api/settings/providers/openai')
      .set('Authorization', auth)
      .send({ api_key: `${API_KEY} x`, chat_model_id: lunaId })
      .expect(400);
    await request(server)
      .put('/api/settings/providers/openai')
      .set('Authorization', auth)
      .send({ api_key: API_KEY, chat_model_id: 0 })
      .expect(400);
    await request(server)
      .put('/api/settings/providers/openai')
      .set('Authorization', auth)
      .send({ api_key: API_KEY, chat_model_id: 32000 })
      .expect(400);
    await request(server)
      .put('/api/settings/providers/ollama')
      .set('Authorization', auth)
      .send({ api_key: API_KEY, chat_model_id: lunaId })
      .expect(404);
    expect(verifySpy).not.toHaveBeenCalled();
  });

  it('deletes the key: the settings show none again', async () => {
    const auth = await createSession();
    const server = app.getHttpServer();

    await request(server)
      .put('/api/settings/providers/openai')
      .set('Authorization', auth)
      .send({ api_key: API_KEY, chat_model_id: lunaId })
      .expect(200);
    await request(server).delete('/api/settings/providers/openai').set('Authorization', auth).expect(204);

    expect((await settingsOf(auth)).providers[0]?.key).toBeNull();
  });
});
