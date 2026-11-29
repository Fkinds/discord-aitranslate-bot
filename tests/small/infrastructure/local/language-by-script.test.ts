import { describe, it, expect } from '@jest/globals';
import { languageByScript, languageOfPairByScript } from '../../../../src/infrastructure/local/language-by-script';

describe('languageByScript', () => {
  it.each([
    ['hangul Whisper took for Japanese', '고마워', 'ja', 'ko'],
    ['hangul Whisper took for Chinese', '지금 갈게', 'zh', 'ko'],
    ['kana Whisper took for Korean', 'こまわ', 'ko', 'ja'],
    ['katakana Whisper took for English', 'エイ', 'en', 'ja'],
    ['kana and kanji Whisper took for Chinese', '明日って何時集合だっけ', 'zh', 'ja'],
  ])('corrects the language by the letters: %s', (_, text, heard, expected) => {
    expect(languageByScript(text, heard)).toBe(expected);
  });

  it.each([
    ['kanji alone, which may be Japanese or Chinese', '東京', 'zh'],
    ['Latin letters', 'OK', 'en'],
    ['a language Whisper heard right', '안녕하세요', 'ko'],
    ['nothing in either script', '...', 'vi'],
  ])('keeps the language Whisper heard for %s', (_, text, heard) => {
    expect(languageByScript(text, heard)).toBe(heard);
  });

  it('goes by the script there is more of, when there are both', () => {
    expect(languageByScript('오늘 ゲーム 몇 시야?', 'ja')).toBe('ko');
    expect(languageByScript('今日 김 さんと話した', 'ko')).toBe('ja');
  });

  it('keeps the language Whisper heard when there is as much of each, or when it heard none', () => {
    expect(languageByScript('가あ', 'zh')).toBe('zh');
    expect(languageByScript('', null)).toBeNull();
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
    expect(languageOfPairByScript(text, heard, JA_KO)).toBe(expected);
  });

  it('keeps a language of the pair that was heard, whatever the letters', () => {
    expect(languageOfPairByScript('了解', 'ko', JA_KO)).toBe('ko');
    expect(languageOfPairByScript('네', 'ja', JA_KO)).toBe('ja');
  });

  it.each([
    ['Latin letters', 'OK', 'en'],
    ['nothing in any of the scripts', '...', 'zh'],
  ])('keeps the language heard for %s, to be translated into both', (_, text, heard) => {
    expect(languageOfPairByScript(text, heard, JA_KO)).toBe(heard);
  });

  it('takes no letters for a language the pair does not have', () => {
    expect(languageOfPairByScript('了解', 'zh', ['ko', 'en'])).toBe('zh');
    expect(languageOfPairByScript('네', 'zh', ['ja', 'en'])).toBe('zh');
  });

  it('leaves kanji alone to the language heard when the pair has Chinese, in which it may be said', () => {
    expect(languageOfPairByScript('你好', 'yue', ['ja', 'zh'])).toBe('yue');
    expect(languageOfPairByScript('你好', 'zh', ['ja', 'zh-TW'])).toBe('zh');
    expect(languageOfPairByScript('了解です', 'yue', ['ja', 'zh'])).toBe('ja');
  });
});
