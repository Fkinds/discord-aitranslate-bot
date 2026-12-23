import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { downloadResuming, extractTarGz } from '../../../../src/infrastructure/evaluation/archive-download';
import { FakeLogger } from '../../../support/fakes/fake-logger';
import { HttpStub } from '../../../support/http-stub';

const ARCHIVE = Buffer.from('the audio archive of a dataset, hundreds of megabytes in truth');

// The downloader against a dataset's server on localhost, writing into a temporary directory.
describe('downloadResuming', () => {
  let server: HttpStub;
  let dir: string;
  let logger: FakeLogger;
  let file: string;

  const download = (options: { attempts?: number } = {}) =>
    downloadResuming(`${server.url}/test.tar.gz`, file, { logger, ...options });

  beforeEach(async () => {
    server = await HttpStub.start();
    dir = await mkdtemp(path.join(tmpdir(), 'dataset-'));
    logger = new FakeLogger();
    file = path.join(dir, 'test.tar.gz');
  });

  afterEach(async () => {
    await server.stop();
    await rm(dir, { recursive: true, force: true });
  });

  it('downloads the file', async () => {
    server.respond({ status: 200, body: ARCHIVE });

    await download();

    expect(await readFile(file)).toEqual(ARCHIVE);
    expect(server.requests[0]!.headers.range).toBeUndefined();
  });

  it('goes on from a file already there, with a range request', async () => {
    await writeFile(file, ARCHIVE.subarray(0, 10));
    server.respond({ status: 200, body: ARCHIVE, ranges: true });

    await download();

    expect(await readFile(file)).toEqual(ARCHIVE);
    expect(server.requests[0]!.headers.range).toBe('bytes=10-');
  });

  // How much of what came before the cut is kept depends on when the cut
  // comes; the server serves the rest from wherever the file then ends.
  it('tries a download cut off again, and ends with the whole file', async () => {
    server.respond({ status: 200, body: ARCHIVE, cutAfter: 10 }, { status: 200, body: ARCHIVE, ranges: true });

    await download();

    expect(await readFile(file)).toEqual(ARCHIVE);
    expect(server.requests).toHaveLength(2);
    expect(logger.messages('warn')).toEqual([expect.stringMatching(/stopped .*; going on, try 2$/)]);
  });

  it('takes the file whole again from a server that ignores the range', async () => {
    await writeFile(file, ARCHIVE.subarray(0, 10));
    server.respond({ status: 200, body: ARCHIVE });

    await download();

    expect(await readFile(file)).toEqual(ARCHIVE);
  });

  it('keeps the file there when the server answers that nothing is left of it', async () => {
    await writeFile(file, ARCHIVE);
    server.respond({ status: 416, body: { error: 'Range Not Satisfiable' } });

    await download();

    expect(await readFile(file)).toEqual(ARCHIVE);
    expect(server.requests[0]!.headers.range).toBe(`bytes=${ARCHIVE.length}-`);
  });

  it('gives up after the last try', async () => {
    server.respond({ status: 503, body: { error: 'busy' } }, { status: 503, body: { error: 'busy' } });

    await expect(download({ attempts: 2 })).rejects.toThrow(/failed: HTTP 503$/);
    expect(server.requests).toHaveLength(2);
  });
});

// The system's tar, on an archive made in a temporary directory.
describe('extractTarGz', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'archive-'));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('extracts the members asked for, and no others', async () => {
    await mkdir(path.join(dir, 'made', 'test'), { recursive: true });
    await writeFile(path.join(dir, 'made', 'test', '1.wav'), 'one');
    await writeFile(path.join(dir, 'made', 'test', '2.wav'), 'two');
    const archive = path.join(dir, 'test.tar.gz');
    await promisify(execFile)('tar', ['-czf', archive, '-C', path.join(dir, 'made'), 'test']);
    await mkdir(path.join(dir, 'out'));

    await extractTarGz(archive, ['test/2.wav'], path.join(dir, 'out'));

    expect(await readdir(path.join(dir, 'out', 'test'))).toEqual(['2.wav']);
    expect(await readFile(path.join(dir, 'out', 'test', '2.wav'), 'utf8')).toBe('two');
  });
});
