import { createMock } from '@golevelup/ts-jest';
import { getQueueToken } from '@nestjs/bullmq';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { Queue } from 'bullmq';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import request from 'supertest';
import { App } from 'supertest/types';

import { DOCUMENT_CATEGORIES_MAX, DocumentStatusEnum, IAuthResponse, IDocument } from '@manuals/shared';

import { FILE_STORAGE, INGESTION_QUEUE } from '../src/constants';
import { AuthController } from '../src/modules/auth/controllers/auth.controller';
import { UserRepository } from '../src/modules/auth/repositories/user.repository';
import { AuthService } from '../src/modules/auth/services/auth.service';
import { LoginThrottleService } from '../src/modules/auth/services/login-throttle.service';
import { PasswordResetService } from '../src/modules/auth/services/password-reset.service';
import { PasswordService } from '../src/modules/auth/services/password.service';
import { DatabaseService } from '../src/modules/database/services/database.service';
import { DocumentsController } from '../src/modules/documents/controllers/documents.controller';
import { DocumentsService } from '../src/modules/documents/services/documents.service';
import { DocumentRepository } from '../src/modules/ingestion/repositories/document.repository';
import { IWorkspaceProviders } from '../src/modules/providers/interfaces/workspace-providers.interface';
import { ModelRepository } from '../src/modules/providers/repositories/model.repository';
import { WorkspaceProvidersService } from '../src/modules/providers/services/workspace-providers.service';
import { CategoriesController } from '../src/modules/search/controllers/categories.controller';
import { SearchRepository } from '../src/modules/search/repositories/search.repository';
import { SearchService } from '../src/modules/search/services/search.service';
import { WorkspaceGuard } from '../src/modules/session/guards/workspace.guard';
import { SessionRepository } from '../src/modules/session/repositories/session.repository';
import { SessionService } from '../src/modules/session/services/session.service';
import { IFileStorage } from '../src/modules/storage/interfaces/file-storage.interface';

const DATABASE_URL_TEST = process.env.DATABASE_URL_TEST ?? 'postgres://rag:rag@localhost:5432/rag_test';
const JWT_SECRET = 'an-e2e-secret-of-at-least-thirty-two-characters';
const PDF = Buffer.from('%PDF-1.4\n% not a real manual, the ingestion queue is mocked\n');

const config: Record<string, unknown> = {
  DATABASE_URL: DATABASE_URL_TEST,
  AUTH_SESSION_TTL_DAYS: 1,
  TOP_K: 5
};

describe('Workspace isolation over HTTP (e2e, rag_test)', () => {
  let moduleFixture: TestingModule;
  let app: INestApplication<App>;
  let databaseService: DatabaseService;
  let documentRepository: DocumentRepository;
  let ingestionQueue: Queue;
  let fileStorage: IFileStorage;
  const userIds: string[] = [];

  const createSession = async (): Promise<{ workspaceId: string; auth: string }> => {
    const response = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email: `e2e-${randomUUID()}@example.com`, password: 'an e2e password', first_name: 'E2E', last_name: 'User' })
      .expect(201);
    const session = response.body as IAuthResponse;
    const { rows } = await databaseService.query<{ id: string }>('SELECT id FROM workspaces WHERE user_id = $1', [session.user.id]);

    userIds.push(session.user.id);

    return { workspaceId: rows[0]?.id as string, auth: `Bearer ${session.token}` };
  };

  const upload = async (auth: string, fileName = 'oven.pdf'): Promise<IDocument> => {
    const response = await request(app.getHttpServer())
      .post('/api/documents')
      .set('Authorization', auth)
      .field('categories', 'oven')
      .attach('file', PDF, fileName)
      .expect(202);

    return response.body as IDocument;
  };

  beforeAll(async () => {
    if (!new URL(DATABASE_URL_TEST).pathname.endsWith('_test')) {
      throw new Error(`Refusing to run e2e tests against ${DATABASE_URL_TEST}: they write documents; use a *_test database`);
    }

    const configService = createMock<ConfigService>();

    jest.spyOn(configService, 'get').mockImplementation((key: string) => config[key]);

    moduleFixture = await Test.createTestingModule({
      imports: [JwtModule.register({ secret: JWT_SECRET, signOptions: { algorithm: 'HS256' }, verifyOptions: { algorithms: ['HS256'] } })],
      controllers: [AuthController, DocumentsController, CategoriesController],
      providers: [
        AuthService,
        SessionService,
        SessionRepository,
        PasswordService,
        UserRepository,
        WorkspaceGuard,
        DocumentsService,
        DocumentRepository,
        SearchService,
        SearchRepository,
        ModelRepository,
        DatabaseService,
        { provide: ConfigService, useValue: configService },
        { provide: LoginThrottleService, useValue: createMock<LoginThrottleService>() },
        { provide: PasswordResetService, useValue: createMock<PasswordResetService>() },
        { provide: FILE_STORAGE, useValue: createMock<IFileStorage>() },
        {
          provide: WorkspaceProvidersService,
          useValue: createMock<WorkspaceProvidersService>({ forWorkspace: () => Promise.resolve(createMock<IWorkspaceProviders>()) })
        },
        { provide: getQueueToken(INGESTION_QUEUE), useValue: createMock<Queue>() }
      ]
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }));
    await app.init();

    databaseService = moduleFixture.get(DatabaseService);
    documentRepository = moduleFixture.get(DocumentRepository);
    ingestionQueue = moduleFixture.get(getQueueToken(INGESTION_QUEUE));
    fileStorage = moduleFixture.get(FILE_STORAGE);
  });

  afterAll(async () => {
    await databaseService.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [userIds]);
    await app.close();
  });

  it('rejects requests without a valid session token', async () => {
    const server = app.getHttpServer();

    await request(server).get('/api/documents').expect(401);
    await request(server).get('/api/documents').set('Authorization', 'Bearer not.a.token').expect(401);
    await request(server).get('/api/categories').set('Authorization', 'Basic dXNlcjpwYXNz').expect(401);
  });

  it('refuses the still valid token of a deleted account with 401 invalid_session on every data route', async () => {
    const server = app.getHttpServer();
    const { workspaceId, auth } = await createSession();

    await request(server).get('/api/documents').set('Authorization', auth).expect(200);
    await databaseService.query('DELETE FROM users WHERE id = (SELECT user_id FROM workspaces WHERE id = $1)', [workspaceId]);

    for (const call of [
      request(server).get('/api/documents'),
      request(server).get('/api/categories'),
      request(server).post('/api/documents').field('categories', 'oven').attach('file', PDF, 'oven.pdf')
    ]) {
      const response = await call.set('Authorization', auth).expect(401);

      expect(response.body).toMatchObject({ code: 'invalid_session' });
    }
  });

  it('never shows a document of workspace A to workspace B: list, id, delete, categories', async () => {
    const sessionA = await createSession();
    const sessionB = await createSession();
    const document = await upload(sessionA.auth);
    const server = app.getHttpServer();

    await documentRepository.updateStatus(sessionA.workspaceId, document.id, DocumentStatusEnum.READY);

    expect((await request(server).get('/api/documents').set('Authorization', sessionA.auth).expect(200)).body).toHaveLength(1);
    expect((await request(server).get('/api/documents').set('Authorization', sessionB.auth).expect(200)).body).toEqual([]);
    await request(server).get(`/api/documents/${document.id}`).set('Authorization', sessionB.auth).expect(404);
    await request(server).delete(`/api/documents/${document.id}`).set('Authorization', sessionB.auth).expect(404);
    expect((await request(server).get('/api/categories').set('Authorization', sessionA.auth).expect(200)).body).toEqual([
      { category: 'oven', documents: 1, languages: [], selected: false }
    ]);
    expect((await request(server).get('/api/categories').set('Authorization', sessionB.auth).expect(200)).body).toEqual([]);
    expect((await request(server).get('/api/categories?selected=OVEN').set('Authorization', sessionA.auth).expect(200)).body).toEqual([
      { category: 'oven', documents: 1, languages: [], selected: true }
    ]);
    expect((await request(server).get('/api/categories?selected=oven').set('Authorization', sessionB.auth).expect(200)).body).toEqual([]);
    await request(server).get(`/api/documents/${document.id}`).set('Authorization', sessionA.auth).expect(200);
  });

  it('serves the file of a document only to its workspace, with the status and headers of the answer', async () => {
    const sessionA = await createSession();
    const sessionB = await createSession();
    const document = await upload(sessionA.auth);
    const server = app.getHttpServer();
    const fileRoute = `/api/documents/${document.id}/file`;

    jest.spyOn(fileStorage, 'size').mockResolvedValue(PDF.length);
    jest
      .spyOn(fileStorage, 'stream')
      .mockImplementation((_key, range) => Readable.from([range ? PDF.subarray(range.start, range.end + 1) : PDF]));

    await request(server).get(fileRoute).set('Authorization', sessionB.auth).expect(404);
    await request(server).get(fileRoute).expect(401);

    const whole = await request(server).get(fileRoute).set('Authorization', sessionA.auth).buffer(true).expect(200);

    expect(whole.headers).toMatchObject({
      'content-type': 'application/pdf',
      'content-length': String(PDF.length),
      'accept-ranges': 'bytes',
      'content-disposition': `inline; filename="oven.pdf"; filename*=UTF-8''oven.pdf`,
      'x-content-type-options': 'nosniff',
      'content-security-policy': 'sandbox'
    });
    expect(Buffer.from(whole.body as Buffer)).toEqual(PDF);

    const part = await request(server)
      .get(fileRoute)
      .set('Authorization', sessionA.auth)
      .set('Range', 'bytes=0-7')
      .buffer(true)
      .expect(206);

    expect(part.headers['content-range']).toBe(`bytes 0-7/${PDF.length}`);
    expect(Buffer.from(part.body as Buffer).toString('latin1')).toBe('%PDF-1.4');

    await request(server)
      .get(fileRoute)
      .set('Authorization', sessionA.auth)
      .set('If-None-Match', whole.headers.etag as string)
      .expect(304);
    await request(server).get(fileRoute).set('Authorization', sessionA.auth).set('Range', `bytes=${PDF.length}-`).expect(416);
    await request(server).get(`${fileRoute}?download=maybe`).set('Authorization', sessionA.auth).expect(400);
  });

  it('deduplicates uploads within a workspace only', async () => {
    const sessionA = await createSession();
    const sessionB = await createSession();
    const first = await upload(sessionA.auth);
    const again = await upload(sessionA.auth, 'renamed.pdf');
    const other = await upload(sessionB.auth);

    expect(again.id).toBe(first.id);
    expect(other.id).not.toBe(first.id);
  });

  it('takes the categories of an upload as a repeated field, in order, each once, as the workspace spells them', async () => {
    const { auth } = await createSession();
    const server = app.getHttpServer();
    const response = await request(server)
      .post('/api/documents')
      .set('Authorization', auth)
      .field('categories', 'Kitchen')
      .field('categories', ' oven ')
      .field('categories', 'KITCHEN')
      .attach('file', PDF, 'oven.pdf')
      .expect(202);

    expect((response.body as IDocument).categories).toEqual(['Kitchen', 'oven']);
    expect((await request(server).get('/api/categories?selected=kitchen').set('Authorization', auth).expect(200)).body).toEqual([
      { category: 'Kitchen', documents: 1, languages: [], selected: true },
      { category: 'oven', documents: 1, languages: [], selected: false }
    ]);
  });

  it('refuses an upload without categories, with more than a manual may have, or with a comma in one', async () => {
    const { auth } = await createSession();
    const server = app.getHttpServer();
    const tooMany = Array.from({ length: DOCUMENT_CATEGORIES_MAX + 1 }, (_, index) => `c${index}`).reduce(
      (call, category) => call.field('categories', category),
      request(server).post('/api/documents').set('Authorization', auth)
    );

    const missing = await request(server).post('/api/documents').set('Authorization', auth).attach('file', PDF, 'oven.pdf').expect(400);
    const many = await tooMany.attach('file', PDF, 'oven.pdf').expect(400);

    const withComma = await request(server)
      .post('/api/documents')
      .set('Authorization', auth)
      .field('categories', 'oven, kitchen')
      .attach('file', PDF, 'oven.pdf')
      .expect(400);

    expect(missing.body).toMatchObject({ message: expect.arrayContaining(['categories must be an array']) as unknown });
    expect(withComma.body).toMatchObject({ message: ['each value in categories must not contain ","'] });
    expect(many.body).toMatchObject({ message: [`categories must contain no more than ${DOCUMENT_CATEGORIES_MAX} elements`] });
  });

  it('removes a pending document from the queue before deleting it', async () => {
    const session = await createSession();
    const document = await upload(session.auth);
    const removeSpy = jest.spyOn(ingestionQueue, 'remove');

    await request(app.getHttpServer()).delete(`/api/documents/${document.id}`).set('Authorization', session.auth).expect(204);

    expect(removeSpy).toHaveBeenCalledWith(document.id);
    await expect(documentRepository.findById(session.workspaceId, document.id)).resolves.toBeNull();
  });

  it('refuses to delete a document that is being processed', async () => {
    const session = await createSession();
    const document = await upload(session.auth);

    await documentRepository.updateStatus(session.workspaceId, document.id, DocumentStatusEnum.PROCESSING);
    const response = await request(app.getHttpServer()).delete(`/api/documents/${document.id}`).set('Authorization', session.auth);

    expect(response.status).toBe(409);
  });
});
