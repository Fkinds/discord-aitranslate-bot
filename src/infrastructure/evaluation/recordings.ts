import { LanguageCode } from '../../domain/language-code';
import { DomainError } from '../../domain/shared/domain-error';

/** A recorded utterance, by its file, and when it started and ended. */
export interface Recording {
  readonly file: string;
  readonly startedAt: Date;
  readonly endedAt: Date;
}

/** A sentence that was read out, in the language it is in, such as "ja". */
export interface Sentence {
  readonly language: LanguageCode;
  readonly text: string;
  /** The WAVE file it was read out in, from a dataset, relative to the list; none when it was recorded. */
  readonly audio?: string;
}

const TIME = '(\\d{4})(\\d{2})(\\d{2})T(\\d{2})(\\d{2})(\\d{2})\\.(\\d{3})Z';
const NAME = new RegExp(`^${TIME}-${TIME}\\.wav$`);

/**
 * The recording a file is, by its name, as RecordingVoiceListener names it:
 * "20261126T142500.123Z-20261126T142502.456Z.wav". Undefined for any other name.
 */
export function recordingIn(file: string, name: string): Recording | undefined {
  const match = NAME.exec(name);
  if (!match) return undefined;
  const at = (parts: string[]) => {
    const [year, month, day, hours, minutes, seconds, ms] = parts.map(Number) as [number, number, number, number, number, number, number];
    return new Date(Date.UTC(year, month - 1, day, hours, minutes, seconds, ms));
  };
  return { file, startedAt: at(match.slice(1, 8)), endedAt: at(match.slice(8, 15)) };
}

/**
 * The recordings in the takes of one sentence each, in the order they were
 * made: one recording starts a new take when it starts `gapMs` or more after
 * the one before it ended. A sentence may be cut into several utterances by
 * pauses within it, which are shorter.
 */
export function takesOf(recordings: readonly Recording[], gapMs: number): Recording[][] {
  const takes: Recording[][] = [];
  const sorted = [...recordings].sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime());
  for (const recording of sorted) {
    const take = takes.at(-1);
    const last = take?.at(-1);
    if (take && last && recording.startedAt.getTime() - last.endedAt.getTime() < gapMs) take.push(recording);
    else takes.push([recording]);
  }
  return takes;
}

/**
 * The sentences in a list of them, one a line, its language and its text
 * separated by a tab: "ja\tちょっと待って", and, from a dataset, the WAVE
 * file it was read out in, after another tab. Blank lines and lines starting
 * with "#" are skipped. The language is read as a LanguageCode, as the
 * language a recognizer heard is, so that "JA" is "ja" and "tl" is "fil".
 *
 * @throws RangeError for a line with no tab, or more than two, or with a
 * language that LanguageCode does not take.
 */
export function sentencesIn(list: string): Sentence[] {
  return list
    .split(/\r?\n/)
    .filter((line) => line.trim() !== '' && !line.startsWith('#'))
    .map((line, index) => {
      const [language, text, audio, ...more] = line.split('\t').map((column) => column.trim());
      if (text === undefined) throw new RangeError(`Sentence ${index + 1} has no tab between its language and its text: ${line}`);
      if (more.length > 0) throw new RangeError(`Sentence ${index + 1} has more than three columns: ${line}`);
      return { language: languageOf(language!, index), text, ...(audio ? { audio } : {}) };
    });
}

/**
 * The list of the sentences, as sentencesIn reads it: the comments first,
 * each after "# ", then one sentence a line, its language, its text and, from
 * a dataset, its WAVE file, separated by tabs. What it writes, sentencesIn
 * reads back as the same sentences.
 *
 * @throws RangeError for a comment with a line break, or a text or file that
 * sentencesIn would read back otherwise: with a tab or a line break, or
 * space around it, which it trims, or a file with no name, which it drops.
 */
export function sentenceList(sentences: readonly Sentence[], comments: readonly string[] = []): string {
  const lines = [
    ...comments.map((comment) => {
      if (/[\r\n]/.test(comment)) throw new RangeError(`A comment has a line break: ${JSON.stringify(comment)}`);
      return `# ${comment}`;
    }),
    ...sentences.map(({ language, text, audio }, i) => {
      if (audio === '') throw new RangeError(`Sentence ${i + 1} has a WAVE file with no name, which would be read back as none`);
      return [language.tag, text, ...(audio === undefined ? [] : [audio])].map((column) => readBack(column, i)).join('\t');
    }),
  ];
  return `${lines.join('\n')}\n`;
}

/** The column, when sentencesIn would read it back as it is. */
function readBack(column: string, index: number): string {
  if (/[\t\r\n]/.test(column) || column.trim() !== column) {
    throw new RangeError(`Sentence ${index + 1} would be read back otherwise: ${JSON.stringify(column)}`);
  }
  return column;
}

/** The languages the sentences are in, each once, in the order they first come. */
export function languagesOf(sentences: readonly Sentence[]): LanguageCode[] {
  return [...new Map(sentences.map(({ language }) => [language.tag, language])).values()];
}

/** The language of the sentence at an index. */
function languageOf(language: string, index: number): LanguageCode {
  try {
    return LanguageCode.of(language);
  } catch (error) {
    if (!(error instanceof DomainError)) throw error;
    throw new RangeError(`Sentence ${index + 1}: ${error.message}`, { cause: error });
  }
}
