/**
 * Data of a job of the ingestion queue
 */
export interface IIngestionJob {
  /**
   * Workspace of the document
   *
   * @var {string}
   */
  readonly workspaceId: string;

  /**
   * Document to process; also the job id, so the same document is never queued twice
   *
   * @var {string}
   */
  readonly documentId: string;

  /**
   * ISO 639-1 languages to keep; all when omitted
   *
   * @var {string[]}
   */
  readonly languages?: readonly string[];

  /**
   * Id of the upload request, so the log lines of the processing can be found by it; absent in jobs queued before it existed
   *
   * @var {string}
   */
  readonly requestId?: string;
}
