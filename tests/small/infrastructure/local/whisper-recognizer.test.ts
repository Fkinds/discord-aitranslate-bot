import { describe, it, expect } from '@jest/globals';
import { LanguageCode } from '../../../../src/domain/language-code';
import {
  languageCandidatesFor,
  languageNamedBy,
  WHISPER_LANGUAGES,
} from '../../../../src/infrastructure/local/whisper-recognizer';

const languages = (...tags: string[]) => tags.map((tag) => LanguageCode.of(tag));

describe('languageCandidatesFor', () => {
  it.each([
    [['ja', 'ko'], 'ja,ko'],
    [['ja', 'vi'], 'ja,vi'],
    [['ja', 'ja'], 'ja'],
    [['jv', 'ko'], 'jw,ko'],
    [['fil'], 'tl'],
  ])('gives Whisper %j as %j, by its codes, each once', (tags, candidates) => {
    expect(languageCandidatesFor(languages(...tags))).toBe(candidates);
  });

  it.each([[[]], [['ja', 'zh-TW']], [['zh-Hant']]])('gives none for %j, for Whisper to tell among every language', (tags) => {
    expect(languageCandidatesFor(languages(...tags))).toBeNull();
  });

  it('gives each of the languages Whisper names as its code, from the tag it names', () => {
    for (const code of WHISPER_LANGUAGES) {
      expect(languageCandidatesFor([languageNamedBy(code)!])).toBe(code);
    }
  });
});

describe('languageNamedBy', () => {
  it.each([
    ['ja', 'ja'],
    ['yue', 'yue'],
    ['jw', 'jv'],
    ['tl', 'fil'],
  ])('takes Whisper\'s %j as %j, as LanguageCode writes it', (code, tag) => {
    expect(languageNamedBy(code)).toEqual(LanguageCode.of(tag));
  });

  it('is null when Whisper named no language', () => {
    expect(languageNamedBy('')).toBeNull();
  });

  it('fails on a code Whisper does not name', () => {
    expect(() => languageNamedBy('xx')).toThrow('Whisper named a language by "xx", which is not among WHISPER_LANGUAGES');
  });
});
