import { execFile } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream } from 'node:stream/web';
import { promisify } from 'node:util';
import type { Logger } from '../../usecases/ports/logger';

export interface ResumingOptions {
  readonly logger: Logger;
  /** How many times to try in all. */
  readonly attempts?: number;
}

const DEFAULT_ATTEMPTS = 5;

/**
 * Download `url` into `file`. A download cut off is taken up again where it
 * stopped, with a range request (RFC 9110, section 14), up to `attempts`
 * tries in all: the archives of a dataset are hundreds of megabytes, and the
 * connection to them was reset before the end in a trial. A file already
 * there is taken for the start of the download, and for all of it when the
 * server answers 416; a server that ignores the range sends it whole again.
 *
 * @throws Error when the last try fails.
 */
export async function downloadResuming(url: string, file: string, options: ResumingOptions): Promise<void> {
  const attempts = options.attempts ?? DEFAULT_ATTEMPTS;
  for (let attempt = 1; ; attempt++) {
    const have = await stat(file).then(({ size }) => size, () => 0);
    try {
      const response = await fetch(url, have > 0 ? { headers: { Range: `bytes=${have}-` } } : {});
      if (response.status === 416) return; // Nothing is left to download.
      if (!(response.ok && response.body)) throw new Error(`Downloading ${url} failed: HTTP ${response.status}`);
      // A server that ignores the range sends the whole file again.
      const flags = response.status === 206 ? 'a' : 'w';
      await pipeline(Readable.fromWeb(response.body as ReadableStream<Uint8Array>), createWriteStream(file, { flags }));
      return;
    } catch (error) {
      if (attempt >= attempts) throw error;
      const reason = error instanceof Error ? error.message : String(error);
      options.logger.warn(`Downloading ${url} stopped (${reason}); going on, try ${attempt + 1}`);
    }
  }
}

/** Extract `members` of the gzipped tar archive `archive` into `dir`, with the system's tar. */
export async function extractTarGz(archive: string, members: readonly string[], dir: string): Promise<void> {
  await promisify(execFile)('tar', ['-xzf', archive, '-C', dir, ...members], { maxBuffer: 16 * 1024 * 1024 });
}
