import type { RecognizerKind } from '../config';
import { type ModelFile, RECOGNIZER_MODEL_FILES } from './model-files';
import { Qwen3AsrRecognizer } from './qwen3-asr-recognizer';
import { SenseVoiceRecognizer } from './sensevoice-recognizer';
import type { RecognizerOptions, SpeechRecognizer } from './speech-recognizer';
import { WhisperRecognizer } from './whisper-recognizer';

/** A recognizer RECOGNIZER names: its name for the log, the model files it needs, and how to load it from them. */
export interface LocalRecognizer {
  readonly name: string;
  readonly files: readonly ModelFile[];
  load(modelsDir: string, options: RecognizerOptions): Promise<SpeechRecognizer>;
}

/**
 * Each recognizer RECOGNIZER names, as the bot and `pnpm eval:speech` both
 * load it; `pnpm models:download` reads the files alone, from model-files.ts,
 * so as not to load sherpa-onnx. FunASR's model license asks that
 * SenseVoiceSmall by FunAudioLLM be named wherever it is used.
 */
export const LOCAL_RECOGNIZERS: Readonly<Record<RecognizerKind, LocalRecognizer>> = {
  whisper: {
    name: 'Whisper large-v3-turbo',
    files: RECOGNIZER_MODEL_FILES.whisper,
    load: (modelsDir, options) => WhisperRecognizer.load(modelsDir, options),
  },
  sensevoice: {
    name: 'SenseVoiceSmall by FunAudioLLM',
    files: RECOGNIZER_MODEL_FILES.sensevoice,
    load: (modelsDir, options) => SenseVoiceRecognizer.load(modelsDir, options),
  },
  'qwen3-asr': {
    name: 'Qwen3-ASR-0.6B',
    files: RECOGNIZER_MODEL_FILES['qwen3-asr'],
    load: (modelsDir, options) => Qwen3AsrRecognizer.load(modelsDir, options),
  },
};

