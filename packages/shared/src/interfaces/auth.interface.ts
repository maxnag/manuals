/**
 * Body of POST /api/auth/login
 */
export interface ILoginRequest {
  /**
   * Email of the account; case does not matter
   *
   * @var {string}
   */
  readonly email: string;

  /**
   * Password of the account
   *
   * @var {string}
   */
  readonly password: string;
}

/**
 * Body of POST /api/auth/register
 */
export interface IRegisterRequest extends ILoginRequest {
  /**
   * First name, shown as entered
   *
   * @var {string}
   */
  readonly first_name: string;

  /**
   * Last name, shown as entered
   *
   * @var {string}
   */
  readonly last_name: string;
}

/**
 * Body of POST /api/auth/forgot-password
 */
export interface IForgotPasswordRequest {
  /**
   * Email of the account; case does not matter
   *
   * @var {string}
   */
  readonly email: string;
}

/**
 * Body of POST /api/auth/reset-password
 */
export interface IResetPasswordRequest {
  /**
   * Token of the reset link from the email
   *
   * @var {string}
   */
  readonly token: string;

  /**
   * The new password
   *
   * @var {string}
   */
  readonly password: string;
}

/**
 * Account of the signed-in user; GET /api/auth/me
 */
export interface IUser {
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
  readonly first_name: string;

  /**
   * Last name
   *
   * @var {string}
   */
  readonly last_name: string;

  /**
   * The user's private workspace; e.g. for MCP_WORKSPACE_ID of the MCP server
   *
   * @var {string}
   */
  readonly workspace_id: string;
}

/**
 * Response of POST /api/auth/register, /login, /refresh and /reset-password
 */
export interface IAuthResponse {
  /**
   * Bearer token for the Authorization header of every other request
   *
   * @var {string}
   */
  readonly token: string;

  /**
   * ISO 8601 time the token expires at; a token is renewed before that with POST /api/auth/refresh
   *
   * @var {string}
   */
  readonly expires_at: string;

  /**
   * The signed-in user
   *
   * @var {IUser}
   */
  readonly user: IUser;
}
