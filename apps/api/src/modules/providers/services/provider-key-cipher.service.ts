import { HttpStatus, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

import { APIErrorCodeEnum } from '@manuals/shared';

import { PROVIDER_KEY_CIPHER, PROVIDER_KEY_IV_BYTES, PROVIDER_KEY_TAG_BYTES } from '../../../constants';
import { EnvType } from '../../config/helpers/env.helper';
import { IEncryptedProviderKey, IProviderKeyBinding } from '../interfaces/provider-key.interface';

/**
 * Encrypts the API keys users store, with AES-256-GCM and the versioned master keys of the server environment.
 * The key is bound to its row (workspace and provider) as additional authenticated data: a ciphertext copied
 * into another row fails to decrypt. New keys are encrypted with the highest master key version; a key encrypted
 * with an older version still decrypts and is re-encrypted by the caller — this is how the master key is rotated
 */
@Injectable()
export class ProviderKeyCipherService {
  /**
   * Master keys by version; empty when PROVIDER_KEY_ENCRYPTION_KEYS is not set, which the environment schema allows
   * only together with the server fallback
   *
   * @var {ReadonlyMap<number, Buffer>}
   */
  private readonly masterKeys: ReadonlyMap<number, Buffer>;

  /**
   * Version new keys are encrypted with: the highest one; null without master keys
   *
   * @var {number | null}
   */
  readonly currentVersion: number | null;

  /**
   * @param {ConfigService<EnvType, true>} configService
   */
  constructor(private readonly configService: ConfigService<EnvType, true>) {
    this.masterKeys = this.configService.get('PROVIDER_KEY_ENCRYPTION_KEYS', { infer: true }) ?? new Map<number, Buffer>();
    this.currentVersion = this.masterKeys.size === 0 ? null : Math.max(...this.masterKeys.keys());
  }

  /**
   * Encrypts an API key with the current master key and a new random nonce
   *
   * @param {string} apiKey
   * @param {IProviderKeyBinding} binding
   *
   * @throws {ServiceUnavailableException} If no master key is configured
   *
   * @returns {IEncryptedProviderKey}
   */
  encrypt(apiKey: string, binding: IProviderKeyBinding): IEncryptedProviderKey {
    const keyVersion = this.requireCurrentVersion();
    const iv = randomBytes(PROVIDER_KEY_IV_BYTES);
    const cipher = createCipheriv(PROVIDER_KEY_CIPHER, this.masterKey(keyVersion), iv, { authTagLength: PROVIDER_KEY_TAG_BYTES });

    cipher.setAAD(this.aad(binding));

    const ciphertext = Buffer.concat([cipher.update(apiKey, 'utf8'), cipher.final()]);

    return { ciphertext, iv, tag: cipher.getAuthTag(), keyVersion };
  }

  /**
   * Decrypts an API key of the given row with the master key version it was encrypted with
   *
   * @param {IEncryptedProviderKey} encrypted
   * @param {IProviderKeyBinding} binding
   *
   * @throws {ServiceUnavailableException} If no master key is configured
   * @throws {Error} If the master key version is not configured, or the ciphertext, the nonce, the tag or the binding
   * do not match
   *
   * @returns {string}
   */
  decrypt(encrypted: IEncryptedProviderKey, binding: IProviderKeyBinding): string {
    this.requireCurrentVersion();

    const decipher = createDecipheriv(PROVIDER_KEY_CIPHER, this.masterKey(encrypted.keyVersion), encrypted.iv, {
      authTagLength: PROVIDER_KEY_TAG_BYTES
    });

    decipher.setAAD(this.aad(binding));
    decipher.setAuthTag(encrypted.tag);

    return Buffer.concat([decipher.update(encrypted.ciphertext), decipher.final()]).toString('utf8');
  }

  /**
   * Whether a key is encrypted with an older master key and should be re-encrypted with the current one
   *
   * @param {IEncryptedProviderKey} encrypted
   *
   * @returns {boolean}
   */
  isOutdated(encrypted: IEncryptedProviderKey): boolean {
    return this.currentVersion !== null && encrypted.keyVersion !== this.currentVersion;
  }

  /**
   * Additional authenticated data of a row
   *
   * @param {IProviderKeyBinding} binding
   *
   * @returns {Buffer}
   */
  private aad(binding: IProviderKeyBinding): Buffer {
    return Buffer.from(`${binding.workspaceId}:${binding.providerId}`, 'utf8');
  }

  /**
   * Master key of a version
   *
   * @param {number} version
   *
   * @throws {Error} If the version is not configured: the key encrypted with it cannot be read
   *
   * @returns {Buffer}
   */
  private masterKey(version: number): Buffer {
    const key = this.masterKeys.get(version);

    if (key === undefined) {
      throw new Error(`Master key version ${version} is not in PROVIDER_KEY_ENCRYPTION_KEYS`);
    }

    return key;
  }

  /**
   * The current master key version
   *
   * @throws {ServiceUnavailableException} If PROVIDER_KEY_ENCRYPTION_KEYS is not set
   *
   * @returns {number}
   */
  private requireCurrentVersion(): number {
    if (this.currentVersion === null) {
      throw new ServiceUnavailableException({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        code: APIErrorCodeEnum.PROVIDER_KEYS_UNAVAILABLE,
        message: 'Storing API keys is not configured on this server'
      });
    }

    return this.currentVersion;
  }
}
