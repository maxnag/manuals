import { GlobalWorkerOptions, PDFDataRangeTransport, type PDFDocumentLoadingTask, getDocument } from 'pdfjs-dist';

import { PDF_RANGE_CHUNK_BYTES } from '../constants';
import { documentFileRoute } from './document-link';
import { fetchAPI } from './request';
import { RequestError } from './request-error';

/**
 * Total size in a Content-Range header: "bytes 0-65535/1048576"
 */
const CONTENT_RANGE_TOTAL = /^bytes \d+-\d+\/(\d+)$/;

/**
 * Bytes of a file read from the BFF, with what is needed to read the rest of the same version
 */
interface IFileRange {
  /**
   * Bytes of the range, or of the whole file when the API sent all of it
   *
   * @var {Uint8Array}
   */
  readonly bytes: Uint8Array;

  /**
   * Size of the whole file
   *
   * @var {number}
   */
  readonly size: number;

  /**
   * Version of the file (ETag); later ranges are asked only of this version
   *
   * @var {string | null}
   */
  readonly etag: string | null;

  /**
   * Whether the bytes are only a part of the file
   *
   * @var {boolean}
   */
  readonly partial: boolean;
}

/**
 * Reads bytes of the original file of a manual through the BFF. The size comes from Content-Range: Next drops
 * Content-Length from route handler responses
 *
 * @param {string} documentId
 * @param {number} first Inclusive, as in the Range header
 * @param {number} last Inclusive
 * @param {string | null} etag Version the bytes must come from; another version answers with the whole file
 * @param {AbortSignal} signal
 *
 * @throws {RequestError} If the API refuses: 404 for a manual that is gone
 *
 * @returns {Promise<IFileRange>}
 */
const readFileRange = async (
  documentId: string,
  first: number,
  last: number,
  etag: string | null,
  signal: AbortSignal
): Promise<IFileRange> => {
  const headers: Record<string, string> = { range: `bytes=${first}-${last}` };

  if (etag) {
    headers['if-range'] = etag;
  }

  const response = await fetchAPI(documentFileRoute(documentId), { headers, signal });
  const bytes = new Uint8Array(await response.arrayBuffer());
  const total = CONTENT_RANGE_TOTAL.exec(response.headers.get('content-range') ?? '')?.[1];
  const partial = response.status === 206 && total !== undefined;

  return { bytes, size: partial ? +total : bytes.length, etag: response.headers.get('etag'), partial };
};

/**
 * Hands pdf.js the bytes it asks for, read by range requests through the BFF. pdf.js would make range requests by
 * itself only with a Content-Length in the response, which the BFF cannot pass, and would download the whole file
 * instead; with this transport it reads the end of the file (the cross-reference table) and the pages being viewed
 */
class DocumentRangeTransport extends PDFDataRangeTransport {
  /**
   * Cancels every range request still in flight when the document is closed
   *
   * @var {AbortController}
   */
  readonly #abortController = new AbortController();

  /**
   * @param {string} documentId
   * @param {IFileRange} first
   * @param {(error: Error) => void} onFailure
   */
  constructor(
    private readonly documentId: string,
    private readonly first: IFileRange,
    private readonly onFailure: (error: Error) => void
  ) {
    super(first.size, first.bytes, first.bytes.length === first.size);
  }

  /**
   * Called by pdf.js with an exclusive end; the bytes are passed back with onDataRange
   *
   * @param {number} begin
   * @param {number} end
   *
   * @returns {void}
   */
  override requestDataRange(begin: number, end: number): void {
    void this.load(begin, end);
  }

  /**
   * Cancels the range requests in flight
   *
   * @returns {void}
   */
  override abort(): void {
    this.#abortController.abort();
  }

  /**
   * Reads one range; a failure is reported once through onFailure, since pdf.js has no way to receive it
   *
   * @param {number} begin
   * @param {number} end
   *
   * @returns {Promise<void>}
   */
  private async load(begin: number, end: number): Promise<void> {
    const { signal } = this.#abortController;

    try {
      const range = await readFileRange(this.documentId, begin, end - 1, this.first.etag, signal);

      if (!range.partial) {
        throw new RequestError(409, 'The manual was replaced while it was open; reload the page to see the new version');
      }

      this.onDataRange(begin, range.bytes);
    } catch (error) {
      if (!signal.aborted) {
        this.abort();
        this.onFailure(error instanceof Error ? error : new Error(String(error)));
      }
    }
  }
}

/**
 * Starts the pdf.js worker once per page load: a module worker that the bundler builds from the package, so its
 * version always matches the library. One worker serves every document opened on the page
 *
 * @returns {void}
 */
const startWorker = (): void => {
  GlobalWorkerOptions.workerPort ??= new Worker(new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url), { type: 'module' });
};

/**
 * Opens the original file of a manual in pdf.js. The first range tells the size; a file smaller than one range comes
 * whole and needs no transport. pdf.js fetches nothing ahead (disableAutoFetch, disableStream): a phone downloads the
 * pages it shows, not a 50 MB manual
 *
 * @param {string} documentId
 * @param {AbortSignal} signal Cancels the first request when the viewer is left before the file opens
 * @param {(error: Error) => void} onFailure Called when a later range fails; pdf.js waits for it forever otherwise
 *
 * @throws {RequestError} If the first range fails: 404 for a manual that is not in the workspace
 *
 * @returns {Promise<PDFDocumentLoadingTask>}
 */
export const openPDFDocument = async (
  documentId: string,
  signal: AbortSignal,
  onFailure: (error: Error) => void
): Promise<PDFDocumentLoadingTask> => {
  startWorker();

  const first = await readFileRange(documentId, 0, PDF_RANGE_CHUNK_BYTES - 1, null, signal);

  if (!first.partial || first.bytes.length === first.size) {
    return getDocument({ data: first.bytes });
  }

  return getDocument({
    range: new DocumentRangeTransport(documentId, first, onFailure),
    rangeChunkSize: PDF_RANGE_CHUNK_BYTES,
    disableAutoFetch: true,
    disableStream: true
  });
};
