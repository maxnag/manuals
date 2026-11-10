import { Injectable } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';
import { randomUUID } from 'node:crypto';

/**
 * Password hashing with argon2id (the library default) and the OWASP baseline parameters, which are also the library
 * defaults: 19 MiB of memory, 2 iterations, 1 lane. The hash is a PHC string carrying algorithm, parameters and salt,
 * so stronger parameters later still verify the old hashes
 */
@Injectable()
export class PasswordService {
  /**
   * Hash of a random password, made once; checked when the email is unknown, so that an unknown email takes as long
   * to reject as a wrong password and the response time does not tell which emails have an account
   *
   * @var {Promise<string> | undefined}
   */
  private dummyHash: Promise<string> | undefined;

  /**
   * Hashes a password with a fresh random salt
   *
   * @param {string} password
   *
   * @returns {Promise<string>}
   */
  hash(password: string): Promise<string> {
    return hash(password);
  }

  /**
   * Checks a password against a stored hash; without a hash (unknown email) spends the same time and returns false
   *
   * @param {string | undefined} passwordHash
   * @param {string} password
   *
   * @returns {Promise<boolean>}
   */
  async verify(passwordHash: string | undefined, password: string): Promise<boolean> {
    if (passwordHash === undefined) {
      this.dummyHash ??= hash(randomUUID());
      await verify(await this.dummyHash, password);

      return false;
    }

    return verify(passwordHash, password);
  }
}
