import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { createWriteStream } from 'node:fs';
import { rm, stat } from 'node:fs/promises';
import { Readable } from 'node:stream';
import type { ReadableStream } from 'node:stream/web';
import { promisify } from 'node:util';
import type { Logger } from '../../usecases/ports/logger';

export interface ResumingOptions {
  readonly logger: Logger;
  /** How many times to try in all. */
  readonly attempts?: number;
  /** Give up on a try when no bytes arrive for this long. */
  readonly idleTimeoutMs?: number;
}

const DEFAULT_ATTEMPTS = 5;
const DEFAULT_IDLE_TIMEOUT_MS = 60_000;

/** The server refused the download, so that trying it again would only be refused again. */
class DownloadRefused extends Error {}

/**
 * Download `url` into `file`. A download cut off, or that sends nothing for
 * idleTimeoutMs, is taken up again where it stopped, with a range request
 * (RFC 9110, section 14), up to `attempts` tries in all: the archives of a
 * dataset are hundreds of megabytes, and the connection to them was reset
 * before the end in a trial. A file already there is taken for the start of
 * the download, and for all of it when the server answers that nothing is
 * left (416) of a file as long as it is, by its Content-Range (RFC 9110,
 * section 15.5.17); with any other 416, it is removed, for the next try to
 * start over. A server that ignores the range sends it whole again. An answer
 * of 4xx other than 408 and 429 is not tried again.
 *
 * @throws Error when the last try fails, saying the URL, the tries and why,
 * with the last failure as its cause; or at once when the server refuses.
 */
export async function downloadResuming(url: string, file: string, options: ResumingOptions): Promise<void> {
  const attempts = options.attempts ?? DEFAULT_ATTEMPTS;
  for (let attempt = 1; ; attempt++) {
    try {
      await tryDownload(url, file, options.idleTimeoutMs ?? DEFAULT_IDLE_TIMEOUT_MS);
      return;
    } catch (error) {
      if (error instanceof DownloadRefused) throw error;
      const reason = error instanceof Error ? error.message : String(error);
      if (attempt >= attempts) throw new Error(`Downloading ${url} failed after ${attempts} tries: ${reason}`, { cause: error });
      options.logger.warn(`Downloading ${url} stopped (${reason}); going on, try ${attempt + 1} of ${attempts}`);
    }
  }
}

/** Extract `members` of the gzipped tar archive `archive` into `dir`, with the system's tar. */
export async function extractTarGz(archive: string, members: readonly string[], dir: string): Promise<void> {
  await promisify(execFile)('tar', ['-xzf', archive, '-C', dir, ...members], { maxBuffer: 16 * 1024 * 1024 });
}

async function tryDownload(url: string, file: string, idleTimeoutMs: number): Promise<void> {
  const have = await stat(file).then(({ size }) => size, () => 0);
  const abort = new AbortController();
  let idle: NodeJS.Timeout | undefined;
  const awaitBytes = () => {
    clearTimeout(idle);
    idle = setTimeout(() => abort.abort(new Error(`no data from ${url} for ${idleTimeoutMs} ms`)), idleTimeoutMs);
  };
  try {
    awaitBytes();
    const response = await fetch(url, { signal: abort.signal, ...(have > 0 ? { headers: { Range: `bytes=${have}-` } } : {}) });
    if (response.status === 416 && have > 0) {
      const length = /^bytes \*\/(\d+)$/.exec(response.headers.get('content-range') ?? '')?.[1];
      if (length !== undefined && Number(length) === have) return;
      await rm(file, { force: true });
      const of = length === undefined ? 'with no length' : `for a file of ${length} bytes`;
      throw new Error(`${url} answered 416 to bytes=${have}-, ${of}; starting over`);
    }
    if (!response.ok || !response.body) {
      const refused = response.status >= 400 && response.status < 500 && response.status !== 408 && response.status !== 429;
      throw new (refused ? DownloadRefused : Error)(`${url} answered HTTP ${response.status}`);
    }
    // Each chunk is written as it comes, so that what came before a cut is kept for the next try.
    const out = createWriteStream(file, { flags: response.status === 206 ? 'a' : 'w' });
    try {
      for await (const chunk of Readable.fromWeb(response.body as ReadableStream<Uint8Array>)) {
        awaitBytes();
        if (!out.write(chunk)) await once(out, 'drain');
      }
    } finally {
      await new Promise<void>((resolve, reject) => out.end((error?: Error | null) => (error ? reject(error) : resolve())));
    }
  } catch (error) {
    throw abort.signal.aborted && abort.signal.reason instanceof Error ? abort.signal.reason : error;
  } finally {
    clearTimeout(idle);
  }
}
