import { describe, it, expect } from '@jest/globals';
import { LanguageCode } from '../../../../src/domain/language-code';
import { TranslationLanguages } from '../../../../src/domain/translation-languages';
import { heardIn, type HeardStretch, spokenLanguageAmong } from '../../../../src/infrastructure/local/speech-recognizer';

const JA = LanguageCode.of('ja');
const KO = LanguageCode.of('ko');

/** A stretch of `seconds` of speech at 16 kHz, in which `text` was written in the language of the tag `language`. */
function stretch(text: string, language: string | null, seconds: number): HeardStretch {
  return { text, language: language === null ? null : LanguageCode.of(language), samples: seconds * 16_000 };
}

describe('heardIn', () => {
  const dropsClosing = (text: string) => text === 'ご視聴ありがとうございました';

  it('joins what was written in each stretch, in the language heard in the longest, counting the speech in every stretch', () => {
    expect(heardIn([stretch('はい', 'ja', 1), stretch('', null, 0.5), stretch('그래요', 'ko', 2)])).toEqual({
      text: 'はい 그래요',
      language: KO,
      speechMs: 3_500,
      stretches: 3,
      discarded: 0,
    });
  });

  it('drops a stretch it is told to, takes the language from the rest, and counts it as discarded', () => {
    const heard = heardIn([stretch('그래요', 'ko', 1), stretch('ご視聴ありがとうございました', 'ja', 2)], dropsClosing);

    expect(heard).toEqual({ text: '그래요', language: KO, speechMs: 3_000, stretches: 2, discarded: 1 });
  });

  it('hears nothing when it drops every stretch written in', () => {
    const heard = heardIn([stretch('ご視聴ありがとうございました', 'ja', 1), stretch('', null, 0.5)], dropsClosing);

    expect(heard).toEqual({ text: '', language: null, speechMs: 1_500, stretches: 2, discarded: 1 });
  });

  it('drops no stretch unless told to', () => {
    expect(heardIn([stretch('ご視聴ありがとうございました', 'ja', 1)]).discarded).toBe(0);
  });

  it('hears nothing in no stretch of speech', () => {
    expect(heardIn([], dropsClosing)).toEqual({ text: '', language: null, speechMs: 0, stretches: 0, discarded: 0 });
  });
});

describe('spokenLanguageAmong', () => {
  const jaKo = TranslationLanguages.of(JA, KO);

  it.each([
    ['ja', JA],
    ['ko', KO],
  ])('takes "%s" for that language of the session', (heard, language) => {
    expect(spokenLanguageAmong(jaKo, LanguageCode.of(heard))).toEqual(language);
  });

  it.each([
    ['another language', 'en'],
    ['a variety Whisper tells apart', 'yue'],
  ])('takes %s for none of the session', (_case, heard) => {
    expect(spokenLanguageAmong(jaKo, LanguageCode.of(heard))).toBeNull();
  });

  it('takes no language for none of the session', () => {
    expect(spokenLanguageAmong(jaKo, null)).toBeNull();
  });

  it('takes the language of a session of one language', () => {
    expect(spokenLanguageAmong(TranslationLanguages.of(JA), LanguageCode.of('ja'))).toEqual(JA);
  });
});
