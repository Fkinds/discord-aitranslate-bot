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
export function languageByScript(text: string, heard: string | null): string | null {
  const hangul = countOf(HANGUL, text);
  const kana = countOf(KANA, text);
  if (hangul > kana) return 'ko';
  if (kana > hangul) return 'ja';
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
 * @param pair the tags of the pair's languages, such as "ja" and "ko".
 */
export function languageOfPairByScript(text: string, heard: string | null, pair: readonly string[]): string | null {
  if (heard !== null && pair.includes(heard)) return heard;
  if (pair.includes('ko') && countOf(HANGUL, text) > 0) return 'ko';
  const kanjiIsJapanese = KANJI.test(text) && !pair.some((tag) => tag === 'zh' || tag.startsWith('zh-'));
  if (pair.includes('ja') && (countOf(KANA, text) > 0 || kanjiIsJapanese)) return 'ja';
  return heard;
}

function countOf(pattern: RegExp, text: string): number {
  return text.match(pattern)?.length ?? 0;
}
