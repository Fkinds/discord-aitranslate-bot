import { describe, it, expect, beforeAll } from '@jest/globals';
import { Qwen3AsrRecognizer } from '../../../../src/infrastructure/local/qwen3-asr-recognizer';
import { SpeechAudio } from '../../../../src/usecases/ports/speech-audio';
import { pcm } from '../../../support/audio';
import { candidateModelsDir, LOCAL_MODEL_TIMEOUT_MS } from '../../../support/local-models';
import { recordedSpeech } from '../../../support/recording';

// Qwen3-ASR-0.6B from the candidate models, on the recording of the fixtures.
describe('Qwen3AsrRecognizer', () => {
  let recognizer: Qwen3AsrRecognizer;

  beforeAll(async () => {
    recognizer = await Qwen3AsrRecognizer.load(candidateModelsDir(), { threads: 4 });
  }, LOCAL_MODEL_TIMEOUT_MS);

  it(
    'hears what was said in Japanese, in the speech it was in, without telling the language',
    async () => {
      const audio = recordedSpeech();

      const heard = await recognizer.recognize(audio);

      expect(heard.text).toMatch(/岩田さんの車/);
      expect(heard.language).toBeNull();
      expect(heard.stretches).toBeGreaterThan(0);
      expect(heard.speechMs).toBeLessThanOrEqual(audio.durationMs);
    },
    LOCAL_MODEL_TIMEOUT_MS
  );

  it.each([
    ['silence', SpeechAudio.fromPcm(pcm(2, () => 0))],
    ['no audio at all', SpeechAudio.fromPcm(new Uint8Array(0))],
  ])(
    'hears nothing in %s',
    async (_case, audio) => {
      expect(await recognizer.recognize(audio)).toEqual({ text: '', language: null, speechMs: 0, stretches: 0, discarded: 0 });
    },
    LOCAL_MODEL_TIMEOUT_MS
  );
});
