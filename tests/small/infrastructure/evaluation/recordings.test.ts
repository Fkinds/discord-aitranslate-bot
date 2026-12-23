import { describe, it, expect } from '@jest/globals';
import { LanguageCode } from '../../../../src/domain/language-code';
import { recordingNameFor } from '../../../../src/infrastructure/discord/speech-recorder';
import {
  languagesOf,
  recordingIn,
  sentenceList,
  sentencesIn,
  takesOf,
  type Recording,
} from '../../../../src/infrastructure/evaluation/recordings';

/** A recording from `start` to `end` seconds after 14:25:00. */
const recording = (start: number, end: number): Recording => ({
  file: `${start}.wav`,
  startedAt: new Date(Date.UTC(2026, 10, 26, 14, 25, 0) + start * 1000),
  endedAt: new Date(Date.UTC(2026, 10, 26, 14, 25, 0) + end * 1000),
});

describe('recordingIn', () => {
  it('reads when an utterance started and ended from the name the recorder gave it', () => {
    const startedAt = new Date('2026-11-26T14:25:00.123Z');
    const endedAt = new Date('2026-11-26T14:25:02.456Z');

    expect(recordingIn('/r/a.wav', recordingNameFor(startedAt, endedAt))).toEqual({ file: '/r/a.wav', startedAt, endedAt });
  });

  it.each(['sentences.tsv', 'notes.wav', '20261126T142500Z-20261126T142502Z.wav'])('is undefined for any other name: %s', (name) => {
    expect(recordingIn(`/r/${name}`, name)).toBeUndefined();
  });
});

describe('takesOf', () => {
  it('puts the utterances of a sentence cut by short pauses in one take, and starts a take after a long pause', () => {
    const takes = takesOf([recording(0, 1.2), recording(1.5, 2.5), recording(5, 6.5), recording(9, 10)], 1_500);

    expect(takes.map((take) => take.map(({ file }) => file))).toEqual([['0.wav', '1.5.wav'], ['5.wav'], ['9.wav']]);
  });

  it('goes by when the utterances started, whatever order they come in', () => {
    const takes = takesOf([recording(5, 6), recording(0, 1)], 1_500);

    expect(takes.map((take) => take.map(({ file }) => file))).toEqual([['0.wav'], ['5.wav']]);
  });

  it('makes no takes of no recordings', () => {
    expect(takesOf([], 1_500)).toEqual([]);
  });
});

const JA = LanguageCode.of('ja');
const KO = LanguageCode.of('ko');

describe('sentencesIn', () => {
  it('reads one sentence a line, its language and its text separated by a tab, skipping blanks and comments', () => {
    expect(sentencesIn('# Japanese\nja\tちょっと待って\n\nko\t지금 갈게 \r\n')).toEqual([
      { language: JA, text: 'ちょっと待って' },
      { language: KO, text: '지금 갈게' },
    ]);
  });

  it('reads each language as a LanguageCode, as the language a recognizer heard is', () => {
    expect(sentencesIn('JA\tはい\ntl\tOo\nzh-hant-tw\t好\n').map(({ language }) => language.tag)).toEqual(['ja', 'fil', 'zh-Hant-TW']);
  });

  it('refuses a language that is not a language tag, saying which sentence', () => {
    expect(() => sentencesIn('ja\tはい\n# comment\nja ko\t네')).toThrow(/^Sentence 2: LanguageCode must be a well-formed language tag/);
  });

  it('refuses a line with no tab, saying which', () => {
    expect(() => sentencesIn('ja\tはい\nko 네')).toThrow('Sentence 2 has no tab between its language and its text: ko 네');
  });

  it('reads the WAVE file of a sentence from a dataset, after another tab', () => {
    expect(sentencesIn('ja\t岩田さんの車で行きました\tja/1.wav\nko\t네\n')).toEqual([
      { language: JA, text: '岩田さんの車で行きました', audio: 'ja/1.wav' },
      { language: KO, text: '네' },
    ]);
  });

  it('refuses a line of more than three columns, saying which', () => {
    expect(() => sentencesIn('ja\tはい\t1.wav\tmore')).toThrow('Sentence 1 has more than three columns: ja\tはい\t1.wav\tmore');
  });
});

describe('languagesOf', () => {
  it('gives each language once, in the order the languages first come, however the tags were written', () => {
    expect(languagesOf(sentencesIn('ko\t네\nja\tはい\nKO\t응\nja\tうん\n'))).toEqual([KO, JA]);
  });
});

describe('sentenceList', () => {
  const sentences = [
    { language: JA, text: '岩田さんの車で行きました', audio: 'ja/1.wav' },
    { language: KO, text: '네' },
  ];

  it('writes the comments, then one sentence a line, as sentencesIn reads them back', () => {
    const list = sentenceList(sentences, ['FLEURS, test split']);
    expect(list).toBe('# FLEURS, test split\nja\t岩田さんの車で行きました\tja/1.wav\nko\t네\n');
    expect(sentencesIn(list)).toEqual(sentences);
  });

  it.each([
    ['a tab in a text', { language: JA, text: 'はい\tいいえ' }, 'would be read back otherwise'],
    ['a line break in a file', { language: JA, text: 'はい', audio: 'ja/\n1.wav' }, 'would be read back otherwise'],
    ['space around a text, which sentencesIn trims', { language: JA, text: '\u3000はい' }, 'would be read back otherwise'],
    ['a file with no name, which sentencesIn drops', { language: JA, text: 'はい', audio: '' }, 'has a WAVE file with no name'],
  ])('refuses %s', (_case, sentence, problem) => {
    expect(() => sentenceList([sentence])).toThrow(new RegExp(`^Sentence 1 ${problem}`));
  });

  it('refuses a comment with a line break', () => {
    expect(() => sentenceList([], ['two\nlines'])).toThrow(/^A comment has a line break/);
  });
});
