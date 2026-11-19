import type { StreamableFile } from '@nestjs/common';

/**
 * Conditions of a request for a document file, as the client sent them
 */
export interface IDocumentFileRequest {
  /**
   * Range header: one byte range, e.g. "bytes=0-1023"
   *
   * @var {string | undefined}
   */
  readonly range?: string;

  /**
   * If-None-Match header: entity tags of the copies the client already has
   *
   * @var {string | undefined}
   */
  readonly ifNoneMatch?: string;

  /**
   * If-Range header: the range is served only while the file still has this entity tag
   *
   * @var {string | undefined}
   */
  readonly ifRange?: string;

  /**
   * Whether the file is saved as a download rather than shown in the browser
   *
   * @var {boolean}
   */
  readonly download: boolean;
}

/**
 * The answer to a request for a document file: status, headers and, unless it is 304 or 416, the bytes
 */
export interface IDocumentFileResponse {
  /**
   * HTTP status: 200 (whole file), 206 (one range), 304 (the client's copy is current) or 416 (range outside the file)
   *
   * @var {number}
   */
  readonly status: number;

  /**
   * Response headers besides those of the file stream (Content-Type, Content-Disposition, Content-Length)
   *
   * @var {Record<string, string>}
   */
  readonly headers: Readonly<Record<string, string>>;

  /**
   * The bytes to send; null when the answer has no body
   *
   * @var {StreamableFile | null}
   */
  readonly file: StreamableFile | null;
}
