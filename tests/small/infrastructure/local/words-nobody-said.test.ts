import { describe, it, expect } from '@jest/globals';
import { nobodySaid } from '../../../../src/infrastructure/local/words-nobody-said';

describe('nobodySaid', () => {
  it.each([
    ['ご視聴ありがとうございました'],
    ['次回予告'],
    ['다음 영상에서 만나요'],
    ['시청해주셔서 감사합니다'],
    ['Thanks for watching'],
    ['Thank you for watching'],
  ])('takes the closing "%s" for words nobody said', (text) => {
    expect(nobodySaid(text)).toBe(true);
  });

  it.each([
    ['with punctuation', 'ご視聴ありがとうございました。'],
    ['with spaces', 'ご視聴 ありがとう ございました'],
    ['with a full stop and spaces', '다음 영상에서 만나요.'],
    ['without spaces', '시청해주셔서감사합니다'],
    ['in capitals', 'THANKS FOR WATCHING!'],
    ['in full-width letters', 'Ｔｈａｎｋ ｙｏｕ ｆｏｒ ｗａｔｃｈｉｎｇ'],
    ['with spaces around it', '  次回予告  '],
  ])('takes a closing written %s for words nobody said', (_case, text) => {
    expect(nobodySaid(text)).toBe(true);
  });

  it.each([['*laughs*'], ['*mimics music*'], [' *crying* ']])('takes the note of a sound %j for words nobody said', (text) => {
    expect(nobodySaid(text)).toBe(true);
  });

  it.each([
    ['nothing', ''],
    ['a short word people say', 'Thank you.'],
    ['a word Whisper writes for noise that people say too', 'you'],
    ['thanks in Korean', '감사합니다.'],
    ['yes in Korean', '네'],
    ['a goodbye', 'Bye.'],
    ['"the end"', 'おわり'],
    ['words said before a closing', 'あなたは ご視聴ありがとうございました'],
    ['words said after a closing', 'ご視聴ありがとうございましたね'],
    ['a note not closed', '*laughs'],
    ['a note not closed, with words right after it', '*laughsそうだね'],
    ['a note with words said after it', '*laughs* なにこれ'],
    ['words with a note after them', '키오는 일본 여자 *Mmmm'],
  ])('does not take %s for words nobody said', (_case, text) => {
    expect(nobodySaid(text)).toBe(false);
  });
});
