/**
 * A user as stored: the account, its workspace and the password hash; never leaves the API
 */
export interface IUserRecord {
  /**
   * User id
   *
   * @var {string}
   */
  readonly id: string;

  /**
   * Email, lower-cased
   *
   * @var {string}
   */
  readonly email: string;

  /**
   * First name
   *
   * @var {string}
   */
  readonly firstName: string;

  /**
   * Last name
   *
   * @var {string}
   */
  readonly lastName: string;

  /**
   * PHC string of the password hash
   *
   * @var {string}
   */
  readonly passwordHash: string;

  /**
   * The workspace the user owns
   *
   * @var {string}
   */
  readonly workspaceId: string;

  /**
   * Version every session token of the user must carry; a password reset raises it
   *
   * @var {number}
   */
  readonly sessionVersion: number;
}

/**
 * A user to create: the account fields, already normalized, and the hash of the password
 */
export type NewUserType = Omit<IUserRecord, 'id' | 'workspaceId' | 'sessionVersion'>;
