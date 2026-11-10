/**
 * Response of POST /api/sessions
 */
export interface ISessionResponse {
  /**
   * Bearer token for the Authorization header of every other request
   *
   * @var {string}
   */
  readonly token: string;

  /**
   * Workspace the token gives access to; its documents are visible to no other session
   *
   * @var {string}
   */
  readonly workspace_id: string;

  /**
   * ISO 8601 time the token expires at
   *
   * @var {string}
   */
  readonly expires_at: string;
}
