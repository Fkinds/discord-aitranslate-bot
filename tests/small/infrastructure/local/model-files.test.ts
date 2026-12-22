import { describe, it, expect } from '@jest/globals';
import {
  CANDIDATE_MODEL_FILES,
  LOCAL_MODEL_FILES,
  modelFilesToDownload,
  QWEN3_ASR_MODEL,
  SENSEVOICE_MODEL,
} from '../../../../src/infrastructure/local/model-files';

/** Every file `pnpm models:download --candidates` downloads. */
const ALL_MODEL_FILES = [...LOCAL_MODEL_FILES, ...CANDIDATE_MODEL_FILES];

describe('LOCAL_MODEL_FILES', () => {
  it('lists the voice detector and the speech recognizer', () => {
    expect(LOCAL_MODEL_FILES.map((file) => file.path)).toEqual([
      'silero-vad/silero_vad.onnx',
      'whisper-large-v3-turbo/turbo-encoder.int8.onnx',
      'whisper-large-v3-turbo/turbo-decoder.int8.onnx',
      'whisper-large-v3-turbo/turbo-tokens.txt',
    ]);
  });
});

describe('CANDIDATE_MODEL_FILES', () => {
  it('lists SenseVoice, and Qwen3-ASR with its tokenizer in a directory of its own', () => {
    expect(CANDIDATE_MODEL_FILES.map((file) => file.path)).toEqual([
      'sensevoice-small-2024-07-17/model.int8.onnx',
      'sensevoice-small-2024-07-17/tokens.txt',
      'qwen3-asr-0.6b-int8-2026-03-25/conv_frontend.onnx',
      'qwen3-asr-0.6b-int8-2026-03-25/encoder.int8.onnx',
      'qwen3-asr-0.6b-int8-2026-03-25/decoder.int8.onnx',
      'qwen3-asr-0.6b-int8-2026-03-25/tokenizer/vocab.json',
      'qwen3-asr-0.6b-int8-2026-03-25/tokenizer/merges.txt',
      'qwen3-asr-0.6b-int8-2026-03-25/tokenizer/tokenizer_config.json',
    ]);
  });
});

describe('the model files', () => {
  it.each(ALL_MODEL_FILES.map((file) => [file.path, file] as const))('downloads %s from a fixed revision', (_path, file) => {
    const url = new URL(file.url);

    expect(url.protocol).toBe('https:');
    expect(url.pathname).toMatch(/\/[0-9a-f]{40}\//);
  });

  it.each(ALL_MODEL_FILES.map((file) => [file.path, file] as const))('knows the size and SHA-256 of %s', (_path, file) => {
    expect(Number.isSafeInteger(file.bytes) && file.bytes > 0).toBe(true);
    expect(file.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('keeps every file under the models directory, each in its own place', () => {
    const paths = ALL_MODEL_FILES.map((file) => file.path);

    for (const path of paths) expect(path.split('/').every((part) => part !== '' && part !== '.' && part !== '..')).toBe(true);
    expect(new Set(paths).size).toBe(paths.length);
  });
});

const paths = (files: readonly { path: string }[]) => files.map((file) => file.path);

describe('modelFilesToDownload', () => {
  it.each([
    ['whisper', LOCAL_MODEL_FILES],
    ['sensevoice', [...LOCAL_MODEL_FILES, ...Object.values(SENSEVOICE_MODEL)]],
    ['qwen3-asr', [...LOCAL_MODEL_FILES, ...Object.values(QWEN3_ASR_MODEL)]],
  ] as const)("downloads Whisper's models and, with RECOGNIZER=%s, that recognizer's alone, Silero VAD once", (recognizer, files) => {
    expect(paths(modelFilesToDownload(recognizer, false))).toEqual(paths(files));
  });

  it.each([['whisper'], ['sensevoice'], ['qwen3-asr']] as const)(
    'downloads every candidate with --candidates and RECOGNIZER=%s, each once',
    (recognizer) => {
      expect(paths(modelFilesToDownload(recognizer, true)).sort()).toEqual(paths([...LOCAL_MODEL_FILES, ...CANDIDATE_MODEL_FILES]).sort());
    }
  );
});
