/**
 * What Whisper writes for a stretch of speech in which nobody said it: the
 * closing words of videos and programmes, which it learnt from their
 * subtitles. Each was posted, and translated, from voice chats where nobody
 * would say it on its own (#97): "ご視聴ありがとうございました" 25 times in
 * 9,818 posts, "次回予告" twice and "다음 영상에서 만나요" once. The others are
 * the same closing in the other languages of the voice chats, which Whisper is
 * known to write too.
 *
 * Short words people do say, such as "Thank you." and "감사합니다.", are not
 * here, though Whisper writes them for noise too: dropping them would drop
 * what was said.
 */
const CLOSINGS: readonly string[] = [
  'ご視聴ありがとうございました',
  '次回予告',
  '다음 영상에서 만나요',
  '시청해주셔서 감사합니다',
  'Thanks for watching',
  'Thank you for watching',
].map(comparable);

/**
 * A note of a sound, such as "*laughs*", which Whisper writes between
 * asterisks for laughter, crying or music. One that is the whole of a stretch
 * has nothing in it that was said. One that was not closed, such as
 * "*laughs", is not taken for a note: as Whisper writes Japanese right after
 * Latin letters, "*laughsそうだね" could not be told from it.
 */
const NOTE_OF_A_SOUND = /^\*[^*]+\*$/;

/**
 * Whether what Whisper wrote for a stretch of speech is words nobody said:
 * one of the closings it learnt from subtitles, or a note of a sound such as
 * "*laughs*", and nothing else. Words said before or after one are not.
 */
export function nobodySaid(text: string): boolean {
  return NOTE_OF_A_SOUND.test(text.trim()) || CLOSINGS.includes(comparable(text));
}

/**
 * The text as it is compared: in Unicode normalization form NFKC (UAX #15),
 * so that full-width and half-width letters are the same, in lower case, and
 * without punctuation, symbols or spaces.
 */
function comparable(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\p{P}\p{S}\p{Z}\s]/gu, '');
}
