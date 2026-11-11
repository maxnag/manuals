import { createMock } from '@golevelup/ts-jest';
import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { randomBytes } from 'node:crypto';

import { APIErrorCodeEnum } from '@manuals/shared';

import { ProviderKeyCipherService } from './provider-key-cipher.service';

const API_KEY = 'sk-proj-0123456789abcdefghij';
const BINDING = { workspaceId: '7b1f0c1e-3c55-4c43-9c43-2d5a8f1e9a10', providerId: 2 };
const MASTER_V1 = randomBytes(32);
const MASTER_V2 = randomBytes(32);

/**
 * Cipher service with the given master keys by version
 */
const cipherWith = async (keys: ReadonlyMap<number, Buffer> | undefined): Promise<ProviderKeyCipherService> => {
  const configService = createMock<ConfigService>();

  jest.spyOn(configService, 'get').mockImplementation((key: string) => (key === 'PROVIDER_KEY_ENCRYPTION_KEYS' ? keys : undefined));

  const moduleFixture: TestingModule = await Test.createTestingModule({
    providers: [ProviderKeyCipherService, { provide: ConfigService, useValue: configService }]
  }).compile();

  return moduleFixture.get(ProviderKeyCipherService);
};

describe('ProviderKeyCipherService (unit)', () => {
  let service: ProviderKeyCipherService;

  beforeEach(async () => {
    service = await cipherWith(new Map([[1, MASTER_V1]]));
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('encrypt() / decrypt()', () => {
    it('round-trips a key with the current version, a 12-byte nonce and a 16-byte tag; the ciphertext does not contain it', () => {
      const encrypted = service.encrypt(API_KEY, BINDING);

      expect(encrypted.keyVersion).toBe(1);
      expect(encrypted.iv).toHaveLength(12);
      expect(encrypted.tag).toHaveLength(16);
      expect(encrypted.ciphertext.toString('utf8')).not.toContain('sk-proj');
      expect(service.decrypt(encrypted, BINDING)).toBe(API_KEY);
    });

    it('uses a new nonce every time: one key encrypted twice gives two ciphertexts', () => {
      const first = service.encrypt(API_KEY, BINDING);
      const second = service.encrypt(API_KEY, BINDING);

      expect(first.iv.equals(second.iv)).toBe(false);
      expect(first.ciphertext.equals(second.ciphertext)).toBe(false);
    });

    it.each([
      ['another workspace', { ...BINDING, workspaceId: '00000000-0000-0000-0000-0000000000e2' }],
      ['another provider', { ...BINDING, providerId: 3 }]
    ])('refuses a ciphertext moved to %s (additional authenticated data)', (_case, binding) => {
      const encrypted = service.encrypt(API_KEY, BINDING);

      expect(() => service.decrypt(encrypted, binding)).toThrow(/authenticate/);
    });

    it.each([
      ['ciphertext', 'ciphertext'],
      ['tag', 'tag'],
      ['nonce', 'iv']
    ] as const)('refuses a changed %s instead of returning garbage', (_case, part) => {
      const encrypted = service.encrypt(API_KEY, BINDING);
      const tampered = Buffer.from(encrypted[part]);

      tampered[0] = (tampered[0] ?? 0) ^ 1;

      expect(() => service.decrypt({ ...encrypted, [part]: tampered }, BINDING)).toThrow();
    });
  });

  describe('master key rotation', () => {
    it('encrypts with the highest version and still decrypts the older one', async () => {
      const old = service.encrypt(API_KEY, BINDING);
      const rotated = await cipherWith(
        new Map([
          [2, MASTER_V2],
          [1, MASTER_V1]
        ])
      );

      expect(rotated.currentVersion).toBe(2);
      expect(rotated.encrypt(API_KEY, BINDING).keyVersion).toBe(2);
      expect(rotated.decrypt(old, BINDING)).toBe(API_KEY);
    });

    it('reports a key of an older version as outdated, a current one as not', async () => {
      const rotated = await cipherWith(
        new Map([
          [1, MASTER_V1],
          [2, MASTER_V2]
        ])
      );

      expect(rotated.isOutdated(service.encrypt(API_KEY, BINDING))).toBe(true);
      expect(rotated.isOutdated(rotated.encrypt(API_KEY, BINDING))).toBe(false);
    });

    it('names the missing version when the master key of a stored key is gone', async () => {
      const old = service.encrypt(API_KEY, BINDING);
      const withoutV1 = await cipherWith(new Map([[2, MASTER_V2]]));

      expect(() => withoutV1.decrypt(old, BINDING)).toThrow('Master key version 1 is not in PROVIDER_KEY_ENCRYPTION_KEYS');
    });
  });

  describe('without master keys', () => {
    it('answers 503 provider_keys_unavailable to encrypt and decrypt, and reports nothing outdated', async () => {
      const unconfigured = await cipherWith(undefined);
      const encrypted = service.encrypt(API_KEY, BINDING);

      expect(unconfigured.currentVersion).toBeNull();
      expect(unconfigured.isOutdated(encrypted)).toBe(false);

      for (const call of [() => unconfigured.encrypt(API_KEY, BINDING), () => unconfigured.decrypt(encrypted, BINDING)]) {
        try {
          call();
          throw new Error('expected 503');
        } catch (error) {
          expect(error).toBeInstanceOf(ServiceUnavailableException);
          expect((error as ServiceUnavailableException).getResponse()).toMatchObject({ code: APIErrorCodeEnum.PROVIDER_KEYS_UNAVAILABLE });
        }
      }
    });
  });
});
