/**
 * State of the database as seen by the health check
 */
export interface IDatabaseStatus {
  /**
   * Installed pgvector version; null when the extension is not installed
   *
   * @var {string | null}
   */
  readonly pgvector_version: string | null;

  /**
   * Number of applied migrations; null when the migrations table does not exist yet
   *
   * @var {number | null}
   */
  readonly migrations_applied: number | null;
}
