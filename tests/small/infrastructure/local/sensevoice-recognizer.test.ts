import { describe, it, expect } from '@jest/globals';
import { languageOf } from '../../../../src/infrastructure/local/sensevoice-recognizer';

describe('languageOf', () => {
  it.each([
    ['<|ja|>', 'ja'],
    ['<|ko|>', 'ko'],
    ['<|yue|>', 'yue'],
    ['<|de|>', 'de'],
  ])('takes the language SenseVoice names as %s by its tag, %j', (lang, tag) => {
    expect(languageOf(lang)?.tag).toBe(tag);
  });

  it.each([
    ['<|jw|>', 'jv'],
    ['<|tl|>', 'fil'],
  ])('takes the language it names by a code of Whisper\'s as %s by the tag LanguageCode gives it, %j', (lang, tag) => {
    expect(languageOf(lang)?.tag).toBe(tag);
  });

  it.each([
    ['<|minnan|>', 'nan'],
    ['<|wuyu|>', 'wuu'],
  ])('takes the language it names by a name of its own, %s, by its tag in BCP 47, %j', (lang, tag) => {
    expect(languageOf(lang)?.tag).toBe(tag);
  });

  it.each([['<|nospeech|>'], ['<|dialect|>'], ['<|zh/en|>'], ['<|en/zh|>'], ['<|withitn|>'], ['<|woitn|>']])(
    'is null for %j, which names no one language',
    (lang) => {
      expect(languageOf(lang)).toBeNull();
    }
  );

  it('is null for none, which sherpa-onnx gives when it heard no speech', () => {
    expect(languageOf('')).toBeNull();
  });

  it.each([['<|xx|>'], ['<|NEUTRAL|>'], ['ja']])('fails for %j, which is none of the names of its vocabulary', (lang) => {
    expect(() => languageOf(lang)).toThrow(
      `SenseVoice gave ${JSON.stringify(lang)} as the language it heard, which is none of the names of its vocabulary`
    );
  });
});
