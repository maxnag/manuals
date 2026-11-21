import { DocumentStatusEnum } from '@manuals/shared';

import { IChunkDraft } from './chunk.interface';

/**
 * A chunk ready to be stored: draft + hash of its embedding input + vector
 */
export interface IStoredChunk extends IChunkDraft {
  /**
   * sha256 of the exact text that was embedded (context header + content)
   *
   * @var {string}
   */
  readonly contentHash: string;

  /**
   * Embedding of the active model
   *
   * @var {number[]}
   */
  readonly embedding: readonly number[];
}

/**
 * Everything needed to replace a document and its chunks in one transaction
 */
export interface IDocumentReplacement {
  /**
   * Workspace the document belongs to
   *
   * @var {string}
   */
  readonly workspaceId: string;

  /**
   * File name; every stored version with this name is replaced
   *
   * @var {string}
   */
  readonly sourceFile: string;

  /**
   * Human-readable title
   *
   * @var {string}
   */
  readonly title: string;

  /**
   * Kind of product the manual is for, the one its chunks were embedded with; null when it was not named
   *
   * @var {string | null}
   */
  readonly appliance: string | null;

  /**
   * Categories of the manual in the order given; compared case-insensitively, and a category the workspace has is
   * stored under its own spelling
   *
   * @var {string[]}
   */
  readonly categories: readonly string[];

  /**
   * ISO 639-1 languages of the chunks
   *
   * @var {string[]}
   */
  readonly languages: readonly string[];

  /**
   * sha256 of the file
   *
   * @var {string}
   */
  readonly fileHash: string;

  /**
   * Number of pages; null for formats without pages
   *
   * @var {number | null}
   */
  readonly pageCount: number | null;

  /**
   * Embedding model the vectors belong to
   *
   * @var {number}
   */
  readonly modelId: number;

  /**
   * Chunks with their embeddings
   *
   * @var {IStoredChunk[]}
   */
  readonly chunks: readonly IStoredChunk[];
}

/**
 * Stored state of a document, used to skip unchanged files
 */
export interface IDocumentState {
  /**
   * Document id
   *
   * @var {string}
   */
  readonly id: string;

  /**
   * sha256 of the stored file
   *
   * @var {string}
   */
  readonly file_hash: string;

  /**
   * Processing state; a document with the same chunks, all embedded, is complete even when it is not marked ready yet
   *
   * @var {DocumentStatusEnum}
   */
  readonly status: DocumentStatusEnum;

  /**
   * Number of chunks
   *
   * @var {number}
   */
  readonly chunk_count: number;

  /**
   * Number of chunks with an embedding of the given model
   *
   * @var {number}
   */
  readonly embedded_count: number;

  /**
   * Content hashes of the chunks in chunk order; equal hashes mean the new version chunks the file the same way
   *
   * @var {string[]}
   */
  readonly content_hashes: readonly string[];

  /**
   * Kind of product named when the stored file was indexed; null when it was not named
   *
   * @var {string | null}
   */
  readonly appliance: string | null;
}

/**
 * A document of the workspace with the same file content
 */
export interface IDuplicateDocument {
  /**
   * File name of the stored copy
   *
   * @var {string}
   */
  readonly source_file: string;
}

/**
 * What serving the stored file of a document needs from its row
 */
export interface IDocumentFile {
  /**
   * File name the user uploaded; the name a download is saved under
   *
   * @var {string}
   */
  readonly source_file: string;

  /**
   * sha256 of the file content; changes with every new version stored under the same document id
   *
   * @var {string}
   */
  readonly file_hash: string;
}

/**
 * An upload waiting for processing
 */
export interface IPendingDocument {
  /**
   * Workspace of the upload
   *
   * @var {string}
   */
  readonly workspaceId: string;

  /**
   * File name of the upload
   *
   * @var {string}
   */
  readonly sourceFile: string;

  /**
   * Title given with the upload
   *
   * @var {string | null}
   */
  readonly title: string | null;

  /**
   * Categories given with the upload in their order; compared case-insensitively,
   * and a category the workspace has is stored under its own spelling
   *
   * @var {string[]}
   */
  readonly categories: readonly string[];

  /**
   * sha256 of the file
   *
   * @var {string}
   */
  readonly fileHash: string;
}
