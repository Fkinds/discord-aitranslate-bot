import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { LanguageCode } from './domain/language-code';
import { toWav } from './infrastructure/audio/wav';
import { downloadResuming, extractTarGz } from './infrastructure/evaluation/archive-download';
import { sentenceList, type Sentence } from './infrastructure/evaluation/recordings';
import {
  FLEURS_LANGUAGES,
  FLEURS_REVISION,
  fleursUrl,
  fleursUtterances,
  sampleOf,
  speechFromFloatWav,
} from './infrastructure/evaluation/fleurs';
import type { Logger } from './usecases/ports/logger';

/** How many utterances of different sentences to take of each language. */
const DEFAULT_COUNT = 100;
/** How many times to try to download an archive, going on from where the last try stopped. */
const DOWNLOAD_ATTEMPTS = 5;

/** What the downloads tell, written on the console as the rest of eval:fleurs writes. */
const CONSOLE: Logger = { error: console.error, warn: console.log, info: console.log, debug: () => undefined };

const USAGE = `Usage: pnpm eval:fleurs <directory> [--count <n>]

Takes sentences read out in Japanese and Korean from the test split of FLEURS
(Google, CC BY 4.0, revision ${FLEURS_REVISION.slice(0, 7)}), for pnpm eval:speech: the
first ${DEFAULT_COUNT} utterances of different sentences of each language, or --count.
Downloads each language's transcript and audio archive (0.4 GB for Japanese,
0.2 GB for Korean), and writes into <directory>:
  ja/<id>.wav, ko/<id>.wav  each utterance as 16-bit mono at 16 kHz
  sentences.tsv             each sentence's language, text and WAVE file`;

async function takeFleurs(dir: string, count: number, logger: Logger): Promise<void> {
  const sentences: Sentence[] = [];
  for (const { fleurs, tag } of FLEURS_LANGUAGES) {
    const archive = await mkdtemp(path.join(tmpdir(), `fleurs-${fleurs}-`));
    try {
      const transcript = path.join(archive, 'test.tsv');
      await downloadResuming(fleursUrl(`data/${fleurs}/test.tsv`), transcript, { logger, attempts: DOWNLOAD_ATTEMPTS });
      const sample = sampleOf(fleursUtterances(await readFile(transcript, 'utf8')), count);
      console.log(`Taking ${sample.length} utterances in ${fleurs} from its audio archive`);

      const tarball = path.join(archive, 'archive.tar.gz');
      await downloadResuming(fleursUrl(`data/${fleurs}/audio/test.tar.gz`), tarball, { logger, attempts: DOWNLOAD_ATTEMPTS });
      await extractTarGz(
        tarball,
        sample.map(({ file }) => `test/${file}`),
        archive
      );
      await mkdir(path.join(dir, tag), { recursive: true });
      for (const { id, file, text } of sample) {
        const speech = speechFromFloatWav(await readFile(path.join(archive, 'test', file)));
        await writeFile(path.join(dir, tag, `${id}.wav`), toWav(speech));
        sentences.push({ language: LanguageCode.of(tag), text, audio: `${tag}/${id}.wav` });
      }
    } finally {
      await rm(archive, { recursive: true, force: true });
    }
  }
  const comments = [
    `FLEURS (Google, CC BY 4.0), test split, revision ${FLEURS_REVISION}: https://huggingface.co/datasets/google/fleurs`,
    `The first ${count} utterances of different sentences of each language, for pnpm eval:speech.`,
  ];
  await writeFile(path.join(dir, 'sentences.tsv'), sentenceList(sentences, comments));
  console.log(`Wrote ${path.join(dir, 'sentences.tsv')}; measure with pnpm eval:speech ${dir} --recognizers whisper,sensevoice,qwen3-asr`);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const countAt = args.indexOf('--count');
  const count = countAt < 0 ? DEFAULT_COUNT : Number(args[countAt + 1]);
  const dir = args.find((arg, i) => !arg.startsWith('--') && !(countAt >= 0 && i === countAt + 1));
  if (!dir || !Number.isInteger(count) || count < 1) {
    console.error(USAGE);
    process.exit(2);
  }
  await takeFleurs(path.resolve(dir), count, CONSOLE);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
