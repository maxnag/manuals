/**
 * @jest-environment node
 */
import { GlobalWorkerOptions, type PDFDataRangeTransport, getDocument } from 'pdfjs-dist';

import { openPDFDocument } from './pdf-document';
import { fetchAPI } from './request';
import { RequestError } from './request-error';

jest.mock('./request');

jest.mock('pdfjs-dist', () => {
  /**
   * Range transport of pdf.js reduced to what the viewer uses: the size and first bytes it was made with, and the
   * bytes handed back
   */
  class MockRangeTransport {
    readonly ranges: [number, Uint8Array | null][] = [];

    constructor(
      readonly length: number,
      readonly initialData: Uint8Array | null,
      readonly progressiveDone = false
    ) {}

    onDataRange(begin: number, chunk: Uint8Array | null): void {
      this.ranges.push([begin, chunk]);
    }
  }

  return {
    GlobalWorkerOptions: { workerPort: null },
    PDFDataRangeTransport: MockRangeTransport,
    getDocument: jest.fn(() => ({ promise: Promise.resolve({}), destroy: () => Promise.resolve() }))
  };
});

const ID = '3f2b8c1e-0000-4000-8000-000000000000';
const ETAG = '"9f86d081"';
const SIZE = 200_000;

/**
 * What the mocked transport records
 */
interface IRecordingTransport extends PDFDataRangeTransport {
  readonly ranges: [number, Uint8Array | null][];
}

/**
 * Bytes of a range response
 */
const bytesOf = (length: number, fill = 0x25): Uint8Array<ArrayBuffer> => new Uint8Array(length).fill(fill);

/**
 * Answer of the file route: a part with its Content-Range, or the whole file
 */
const fileResponse = (bytes: Uint8Array<ArrayBuffer>, contentRange?: string): Response =>
  new Response(bytes, {
    status: contentRange ? 206 : 200,
    headers: contentRange ? { 'content-range': contentRange, etag: ETAG } : { etag: ETAG }
  });

/**
 * Range transport the document was opened with
 */
const openedTransport = (): IRecordingTransport => (jest.mocked(getDocument).mock.calls[0]?.[0] as { range: IRecordingTransport }).range;

/**
 * Lets the promise of a requested range settle
 */
const settle = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 0));

/**
 * Workers the viewer started
 */
const startedWorkers: MockWorker[] = [];

/**
 * Worker the viewer starts; records itself in startedWorkers
 */
class MockWorker {
  constructor(
    readonly url: URL,
    readonly options: WorkerOptions
  ) {
    startedWorkers.push(this);
  }
}

/**
 * Init of the n-th call to the file route
 */
const sentInit = (call: number): RequestInit | undefined => jest.mocked(fetchAPI).mock.calls[call]?.[1];

describe('openPDFDocument (unit)', () => {
  beforeAll(() => {
    Object.assign(globalThis, { Worker: MockWorker });
  });

  beforeEach(() => {
    GlobalWorkerOptions.workerPort = null;
    startedWorkers.length = 0;
  });

  afterEach(() => {
    jest.mocked(fetchAPI).mockReset();
    jest.mocked(getDocument).mockClear();
  });

  it('asks for the first part without If-Range and learns the size from Content-Range', async () => {
    jest.mocked(fetchAPI).mockResolvedValue(fileResponse(bytesOf(65_536), `bytes 0-65535/${SIZE}`));

    await openPDFDocument(ID, new AbortController().signal, jest.fn());

    expect(jest.mocked(fetchAPI).mock.calls[0]?.[0]).toBe(`documents/${ID}/file`);
    expect(sentInit(0)?.headers).toEqual({ range: 'bytes=0-65535' });
    expect(sentInit(0)?.signal).toBeInstanceOf(AbortSignal);
    expect(openedTransport()).toMatchObject({ length: SIZE, initialData: bytesOf(65_536), progressiveDone: false });
  });

  it('reads the rest by ranges only, fetching nothing ahead', async () => {
    jest.mocked(fetchAPI).mockResolvedValue(fileResponse(bytesOf(65_536), `bytes 0-65535/${SIZE}`));

    await openPDFDocument(ID, new AbortController().signal, jest.fn());

    expect(getDocument).toHaveBeenCalledWith(
      expect.objectContaining({ rangeChunkSize: 65_536, disableAutoFetch: true, disableStream: true })
    );
  });

  it.each([
    ['a file smaller than one part (206 with all of it)', fileResponse(bytesOf(1208), 'bytes 0-1207/1208')],
    ['a file sent whole (200)', fileResponse(bytesOf(1208))]
  ])('opens %s from memory, without a transport', async (_case, response) => {
    jest.mocked(fetchAPI).mockResolvedValue(response);

    await openPDFDocument(ID, new AbortController().signal, jest.fn());

    expect(getDocument).toHaveBeenCalledWith({ data: bytesOf(1208) });
  });

  it('lets the failure of the first part through: 404 for a manual that is not in the workspace', async () => {
    jest.mocked(fetchAPI).mockRejectedValue(new RequestError(404, 'Document not found'));

    await expect(openPDFDocument(ID, new AbortController().signal, jest.fn())).rejects.toEqual(expect.objectContaining({ status: 404 }));
    expect(getDocument).not.toHaveBeenCalled();
  });

  it('starts one module worker built from the package, for every document of the page', async () => {
    jest.mocked(fetchAPI).mockImplementation(() => Promise.resolve(fileResponse(bytesOf(10), 'bytes 0-9/10')));

    await openPDFDocument(ID, new AbortController().signal, jest.fn());
    await openPDFDocument(ID, new AbortController().signal, jest.fn());

    const worker = GlobalWorkerOptions.workerPort as unknown as MockWorker;

    expect(startedWorkers).toHaveLength(1);
    expect(worker.url.pathname).toMatch(/pdfjs-dist\/build\/pdf\.worker\.min\.mjs$/);
    expect(worker.options).toEqual({ type: 'module' });
  });

  describe('a later range', () => {
    let onFailure: jest.Mock;

    beforeEach(async () => {
      onFailure = jest.fn();
      jest.mocked(fetchAPI).mockResolvedValueOnce(fileResponse(bytesOf(65_536), `bytes 0-65535/${SIZE}`));
      await openPDFDocument(ID, new AbortController().signal, onFailure);
    });

    it('asks for the bytes pdf.js wants, inclusive, of the same version, and hands them back', async () => {
      const part = bytesOf(65_536, 0x0a);

      jest.mocked(fetchAPI).mockResolvedValueOnce(fileResponse(part, `bytes 131072-196607/${SIZE}`));

      openedTransport().requestDataRange(131_072, 196_608);
      await settle();

      expect(jest.mocked(fetchAPI).mock.calls[1]?.[0]).toBe(`documents/${ID}/file`);
      expect(sentInit(1)?.headers).toEqual({ range: 'bytes=131072-196607', 'if-range': ETAG });
      expect(sentInit(1)?.signal).toBeInstanceOf(AbortSignal);
      expect(openedTransport().ranges).toEqual([[131_072, part]]);
      expect(onFailure).not.toHaveBeenCalled();
    });

    it('reports a file replaced while it was open instead of mixing two versions', async () => {
      jest.mocked(fetchAPI).mockResolvedValueOnce(fileResponse(bytesOf(SIZE)));

      openedTransport().requestDataRange(131_072, 196_608);
      await settle();

      expect(openedTransport().ranges).toEqual([]);
      expect(onFailure).toHaveBeenCalledWith(expect.objectContaining({ status: 409 }));
    });

    it('reports a failed range once and cancels the others in flight', async () => {
      jest.mocked(fetchAPI).mockRejectedValueOnce(new RequestError(502, 'The API is unavailable'));
      jest.mocked(fetchAPI).mockImplementationOnce((_path, init) => {
        const signal = init?.signal as AbortSignal;

        return new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError'))));
      });

      openedTransport().requestDataRange(65_536, 131_072);
      openedTransport().requestDataRange(131_072, 196_608);
      await settle();

      expect(onFailure).toHaveBeenCalledTimes(1);
      expect(onFailure).toHaveBeenCalledWith(expect.objectContaining({ message: 'The API is unavailable' }));
    });

    it('reports nothing for ranges cancelled because the viewer was closed', async () => {
      jest.mocked(fetchAPI).mockImplementationOnce((_path, init) => {
        const signal = init?.signal as AbortSignal;

        return new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError'))));
      });

      openedTransport().requestDataRange(65_536, 131_072);
      openedTransport().abort();
      await settle();

      expect(onFailure).not.toHaveBeenCalled();
      expect(openedTransport().ranges).toEqual([]);
    });
  });
});
