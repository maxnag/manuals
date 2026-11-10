import { Test, TestingModule } from '@nestjs/testing';

import { PasswordService } from './password.service';

describe('PasswordService (unit)', () => {
  let moduleFixture: TestingModule;
  let passwordService: PasswordService;

  beforeEach(async () => {
    moduleFixture = await Test.createTestingModule({ providers: [PasswordService] }).compile();
    passwordService = moduleFixture.get<PasswordService>(PasswordService);
  });

  afterEach(async () => {
    await moduleFixture.close();
  });

  it('should be defined', () => {
    expect(passwordService).toBeDefined();
  });

  it('hashes with argon2id and the OWASP baseline parameters, never storing the password', async () => {
    const hash = await passwordService.hash('correct horse');

    expect(hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(hash).not.toContain('correct horse');
  });

  it('salts every hash: the same password gives different hashes', async () => {
    const [first, second] = await Promise.all([passwordService.hash('same'), passwordService.hash('same')]);

    expect(first).not.toBe(second);
  });

  it('accepts the right password and refuses a wrong one', async () => {
    const hash = await passwordService.hash('correct horse');

    await expect(passwordService.verify(hash, 'correct horse')).resolves.toBe(true);
    await expect(passwordService.verify(hash, 'correct horsE')).resolves.toBe(false);
  });

  it('refuses any password without a hash (unknown email), still spending a verification', async () => {
    await expect(passwordService.verify(undefined, 'anything')).resolves.toBe(false);
    await expect(passwordService.verify(undefined, 'anything else')).resolves.toBe(false);
  });
});
