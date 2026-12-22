import { describe, it, expect } from '@jest/globals';
import { noLanguageIn } from '../../../../src/infrastructure/local/qwen3-asr-recognizer';

describe('noLanguageIn', () => {
  it('is null for the empty language sherpa-onnx gives for Qwen3-ASR', () => {
    expect(noLanguageIn('')).toBeNull();
  });

  it.each([['ja'], ['Japanese'], [' ']])('fails on %j, a language sherpa-onnx gave, not to drop it unseen', (lang) => {
    expect(() => noLanguageIn(lang)).toThrow(`sherpa-onnx gave ${JSON.stringify(lang)} as the language Qwen3-ASR heard`);
  });
});
