import { describe, it, expect } from '@jest/globals';
import { LanguageCode } from '../../../../src/domain/language-code';
import { TranslationLanguages } from '../../../../src/domain/translation-languages';
import {
  languageByScript,
  languageByScriptAmong,
  languageOfPairByScript,
} from '../../../../src/infrastructure/local/language-by-script';

const languageOf = (tag: string | null) => (tag === null ? null : LanguageCode.of(tag));

/** The tag of the language languageByScript gives, for the tag of the one heard. */
const byScript = (text: string, heard: string | null) => languageByScript(text, languageOf(heard))?.tag ?? null;

/** The tag of the language languageOfPairByScript gives, for the tags of the one heard and of the pair. */
const ofPair = (text: string, heard: string | null, pair: readonly string[]) =>
  languageOfPairByScript(text, languageOf(heard), pair.map((tag) => LanguageCode.of(tag)))?.tag ?? null;

/** The tag of the language languageByScriptAmong gives, for the tags of the one heard and of the session's languages. */
const among = (text: string, heard: string | null, [first, second]: readonly [string, string?]) =>
  languageByScriptAmong(
    text,
    languageOf(heard),
    TranslationLanguages.of(LanguageCode.of(first), second === undefined ? undefined : LanguageCode.of(second))
  )?.tag ?? null;

describe('languageByScript', () => {
  it.each([
    ['hangul Whisper took for Japanese', '고마워', 'ja', 'ko'],
    ['hangul Whisper took for Chinese', '지금 갈게', 'zh', 'ko'],
    ['kana Whisper took for Korean', 'こまわ', 'ko', 'ja'],
    ['katakana Whisper took for English', 'エイ', 'en', 'ja'],
    ['kana and kanji Whisper took for Chinese', '明日って何時集合だっけ', 'zh', 'ja'],
  ])('corrects the language by the letters: %s', (_, text, heard, expected) => {
    expect(byScript(text, heard)).toBe(expected);
  });

  it.each([
    ['kanji alone, which may be Japanese or Chinese', '東京', 'zh'],
    ['Latin letters', 'OK', 'en'],
    ['a language Whisper heard right', '안녕하세요', 'ko'],
    ['nothing in either script', '...', 'vi'],
  ])('keeps the language Whisper heard for %s', (_, text, heard) => {
    expect(byScript(text, heard)).toBe(heard);
  });

  it('goes by the script there is more of, when there are both', () => {
    expect(byScript('오늘 ゲーム 몇 시야?', 'ja')).toBe('ko');
    expect(byScript('今日 김 さんと話した', 'ko')).toBe('ja');
  });

  it('keeps the language Whisper heard when there is as much of each, or when it heard none', () => {
    expect(byScript('가あ', 'zh')).toBe('zh');
    expect(byScript('', null)).toBeNull();
  });
});

describe('languageOfPairByScript', () => {
  const JA_KO = ['ja', 'ko'];

  it.each([
    ['kanji alone SenseVoice took for Chinese', '了解', 'zh', 'ja'],
    ['kanji alone SenseVoice took for Cantonese', '本当', 'yue', 'ja'],
    ['kanji and kana', '了解です', 'zh', 'ja'],
    ['hangul', '네', 'en', 'ko'],
    ['hangul and kanji', '김 了解', 'zh', 'ko'],
    ['kanji with no language heard', '了解', null, 'ja'],
  ])('takes %s for the language of the pair it is written in', (_, text, heard, expected) => {
    expect(ofPair(text, heard, JA_KO)).toBe(expected);
  });

  it('keeps a language of the pair that was heard, whatever the letters', () => {
    expect(ofPair('了解', 'ko', JA_KO)).toBe('ko');
    expect(ofPair('네', 'ja', JA_KO)).toBe('ja');
  });

  it.each([
    ['Latin letters', 'OK', 'en'],
    ['nothing in any of the scripts', '...', 'zh'],
  ])('keeps the language heard for %s, to be translated into both', (_, text, heard) => {
    expect(ofPair(text, heard, JA_KO)).toBe(heard);
  });

  it('takes no letters for a language the pair does not have', () => {
    expect(ofPair('了解', 'zh', ['ko', 'en'])).toBe('zh');
    expect(ofPair('네', 'zh', ['ja', 'en'])).toBe('zh');
  });

  it('leaves kanji alone to the language heard when the pair has Chinese, in which it may be said', () => {
    expect(ofPair('你好', 'yue', ['ja', 'zh'])).toBe('yue');
    expect(ofPair('你好', 'zh', ['ja', 'zh-TW'])).toBe('zh');
    expect(ofPair('了解です', 'yue', ['ja', 'zh'])).toBe('ja');
  });
});

describe('languageByScriptAmong', () => {
  it('corrects the language by the letters, and then takes kanji alone for the language of a pair', () => {
    expect(among('了解', 'zh', ['ja', 'ko'])).toBe('ja');
    expect(among('고마워', 'ja', ['ja', 'ko'])).toBe('ko');
  });

  it('corrects the language by the letters alone with one language, in which anything may be said', () => {
    expect(among('了解', 'zh', ['ja'])).toBe('zh');
    expect(among('고마워', 'ja', ['ja'])).toBe('ko');
  });
});
