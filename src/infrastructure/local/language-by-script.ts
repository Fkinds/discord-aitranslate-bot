import { LanguageCode } from '../../domain/language-code';

const JA = LanguageCode.of('ja');
const KO = LanguageCode.of('ko');
const HANGUL = /\p{Script=Hangul}/gu;
const KANA = /[\p{Script=Hiragana}\p{Script=Katakana}]/gu;
const KANJI = /\p{Script=Han}/u;

/**
 * The language of what was heard, by its letters where they tell Japanese
 * and Korean apart: Korean when it has more hangul than kana, Japanese when it
 * has more kana than hangul, and otherwise the language the recognizer heard.
 * Text in kanji alone may be Japanese or Chinese, so it is left to the
 * recognizer.
 *
 * Whisper often names another language for a short utterance, and the
 * language decides what it is translated from and into.
 */
export function languageByScript(text: string, heard: LanguageCode | null): LanguageCode | null {
  const hangul = countOf(HANGUL, text);
  const kana = countOf(KANA, text);
  if (hangul > kana) return KO;
  if (kana > hangul) return JA;
  return heard;
}

/**
 * The language of a pair that what was heard is in, by its letters, when the
 * language heard is neither of the pair: Korean when it has hangul, Japanese
 * when it has kana, or kanji and the pair has no Chinese, for a pair with that
 * language; otherwise the language heard, which is translated into both.
 *
 * SenseVoice cannot be told to tell what was said between the two of a pair
 * alone, as Whisper is, and takes a short utterance in kanji alone, such as
 * 了解, for Chinese.
 *
 * @param pair the pair's languages, such as Japanese and Korean.
 */
export function languageOfPairByScript(
  text: string,
  heard: LanguageCode | null,
  pair: readonly LanguageCode[]
): LanguageCode | null {
  const has = (language: LanguageCode | null) => pair.some((one) => one.equals(language));
  if (has(heard)) return heard;
  if (has(KO) && countOf(HANGUL, text) > 0) return KO;
  const kanjiIsJapanese = KANJI.test(text) && !pair.some(({ tag }) => tag === 'zh' || tag.startsWith('zh-'));
  if (has(JA) && (countOf(KANA, text) > 0 || kanjiIsJapanese)) return JA;
  return heard;
}

function countOf(pattern: RegExp, text: string): number {
  return text.match(pattern)?.length ?? 0;
}
