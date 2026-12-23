import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { SENSEVOICE_MODEL } from '../../../../src/infrastructure/local/model-files';
import { SENSEVOICE_NAMES, SenseVoiceRecognizer } from '../../../../src/infrastructure/local/sensevoice-recognizer';
import { SpeechAudio } from '../../../../src/usecases/ports/speech-audio';
import { candidateModelsDir, LOCAL_MODEL_TIMEOUT_MS } from '../../../support/local-models';
import { recordedSpeech } from '../../../support/recording';

// SenseVoice-Small from the candidate models, on the recording of the fixtures.
describe('SenseVoiceRecognizer', () => {
  let recognizer: SenseVoiceRecognizer;

  beforeAll(async () => {
    recognizer = await SenseVoiceRecognizer.load(candidateModelsDir(), { threads: 4 });
  }, LOCAL_MODEL_TIMEOUT_MS);

  it(
    'hears what was said in Japanese, and that it was Japanese, and the speech it was in',
    async () => {
      const audio = recordedSpeech();

      const heard = await recognizer.recognize(audio);

      expect(heard.language?.tag).toBe('ja');
      expect(heard.text).toMatch(/岩田さんの車/);
      expect(heard.stretches).toBeGreaterThan(0);
      expect(heard.speechMs).toBeLessThanOrEqual(audio.durationMs);
    },
    LOCAL_MODEL_TIMEOUT_MS
  );

  it.each([
    ['silence', SpeechAudio.fromPcm(new Uint8Array(2 * 32_000))],
    ['no audio at all', SpeechAudio.fromPcm(new Uint8Array(0))],
  ])(
    'hears nothing in %s',
    async (_case, audio) => {
      expect(await recognizer.recognize(audio)).toEqual({ text: '', language: null, speechMs: 0, stretches: 0, discarded: 0 });
    },
    LOCAL_MODEL_TIMEOUT_MS
  );
});

// The names of the vocabulary of SenseVoice-Small from the candidate models, which model-files.ts pins by its hash.
describe('SENSEVOICE_NAMES', () => {
  it('has each name its vocabulary writes as it does a language\'s, and no other', async () => {
    const tokens = await readFile(path.join(candidateModelsDir(), ...SENSEVOICE_MODEL.tokens.path.split('/')), 'utf8');
    const names = tokens
      .split('\n')
      .map((line) => line.split(' ')[0]!)
      .filter((token) => /^<\|[a-z/]+\|>$/.test(token));

    expect([...SENSEVOICE_NAMES.keys()].sort()).toEqual(names.sort());
  });
});
