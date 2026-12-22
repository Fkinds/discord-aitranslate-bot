import type { RecognizerKind } from '../config';

/**
 * A file that a local model needs, as its source published it at a fixed
 * version, so that every download gets the same bytes.
 */
export interface ModelFile {
  /** Where the file goes under the models directory, with "/" between the parts. */
  readonly path: string;
  /** Where to download it: a URL that names a fixed revision, never a branch. */
  readonly url: string;
  /** Its size in bytes. */
  readonly bytes: number;
  /** The SHA-256 of its contents (FIPS 180-4), in lowercase hex. */
  readonly sha256: string;
}

function huggingFace(repository: string, revision: string, name: string): string {
  return `https://huggingface.co/${repository}/resolve/${revision}/${name}`;
}

/**
 * Silero VAD v6.2.3 (MIT), which tells speech from silence and noise.
 * https://github.com/snakers4/silero-vad
 */
export const VAD_MODEL = {
  model: {
    path: 'silero-vad/silero_vad.onnx',
    url: 'https://raw.githubusercontent.com/snakers4/silero-vad/5cd7945676eb32225748052e2e6a0580e4686a08/src/silero_vad/data/silero_vad.onnx',
    bytes: 2_327_524,
    sha256: '1a153a22f4509e292a94e67d6f9b85e8deb25b4988682b7e174c65279d8788e3',
  },
} as const satisfies Record<string, ModelFile>;

const WHISPER_REPOSITORY = 'csukuangfj/sherpa-onnx-whisper-turbo';
const WHISPER_REVISION = '2ca6ff69fc878651b770880507669577ac41c2ff';

/**
 * Whisper large-v3-turbo (MIT), which transcribes speech and tells its
 * language, quantized to int8 for sherpa-onnx by the maintainer of sherpa-onnx.
 * https://huggingface.co/csukuangfj/sherpa-onnx-whisper-turbo
 */
export const WHISPER_MODEL = {
  encoder: {
    path: 'whisper-large-v3-turbo/turbo-encoder.int8.onnx',
    url: huggingFace(WHISPER_REPOSITORY, WHISPER_REVISION, 'turbo-encoder.int8.onnx'),
    bytes: 674_716_297,
    sha256: 'b02dcdf54f348741e93fe732b67d933c8dcb6735655f710640143081db38878b',
  },
  decoder: {
    path: 'whisper-large-v3-turbo/turbo-decoder.int8.onnx',
    url: huggingFace(WHISPER_REPOSITORY, WHISPER_REVISION, 'turbo-decoder.int8.onnx'),
    bytes: 361_080_764,
    sha256: '20accd02388482eb3a46bd615631adfdc85e1eb2c7db9ea3f02a40ffe6b81547',
  },
  tokens: {
    path: 'whisper-large-v3-turbo/turbo-tokens.txt',
    url: huggingFace(WHISPER_REPOSITORY, WHISPER_REVISION, 'turbo-tokens.txt'),
    bytes: 816_730,
    sha256: 'b34b360dbb493e781e479794586d661700670d65564001f23024971d1f2fa126',
  },
} as const satisfies Record<string, ModelFile>;

/** Every file for hearing speech on this machine: what `pnpm models:download` downloads. */
export const LOCAL_MODEL_FILES: readonly ModelFile[] = Object.freeze([...Object.values(VAD_MODEL), ...Object.values(WHISPER_MODEL)]);

const SENSEVOICE_REPOSITORY = 'csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17';
const SENSEVOICE_REVISION = '2365baeacb507f821a0c8120fcee3d484dba7a07';

/**
 * SenseVoice-Small, of 2024-07-17, which transcribes speech in Chinese,
 * English, Japanese, Korean and Cantonese and tells its language, quantized to
 * int8 for sherpa-onnx by the maintainer of sherpa-onnx. Its weights are under
 * FunASR's model license, which asks that "SenseVoiceSmall" by FunAudioLLM be
 * named wherever it is used: https://github.com/modelscope/FunASR/blob/main/MODEL_LICENSE
 * https://huggingface.co/FunAudioLLM/SenseVoiceSmall
 */
export const SENSEVOICE_MODEL = {
  model: {
    path: 'sensevoice-small-2024-07-17/model.int8.onnx',
    url: huggingFace(SENSEVOICE_REPOSITORY, SENSEVOICE_REVISION, 'model.int8.onnx'),
    bytes: 239_233_841,
    sha256: 'c71f0ce00bec95b07744e116345e33d8cbbe08cef896382cf907bf4b51a2cd51',
  },
  tokens: {
    path: 'sensevoice-small-2024-07-17/tokens.txt',
    url: huggingFace(SENSEVOICE_REPOSITORY, SENSEVOICE_REVISION, 'tokens.txt'),
    bytes: 315_894,
    sha256: 'f449eb28dc567533d7fa59be34e2abca8784f771850c78a47fb731a31429a1dc',
  },
} as const satisfies Record<string, ModelFile>;

const QWEN3_ASR_REPOSITORY = 'csukuangfj2/sherpa-onnx-qwen3-asr-0.6B-int8-2026-03-25';
const QWEN3_ASR_REVISION = '68818b2313fe77bd06f6a7c5068ff3ef59d02b8a';

/**
 * Qwen3-ASR-0.6B (Apache-2.0), which transcribes speech in Japanese, Korean
 * and many other languages, exported to ONNX and quantized to int8 by
 * Wasser1462, as the maintainer of sherpa-onnx published it for sherpa-onnx
 * (#195). Its tokenizer is the three files of one directory.
 * https://huggingface.co/Qwen/Qwen3-ASR-0.6B
 * https://huggingface.co/csukuangfj2/sherpa-onnx-qwen3-asr-0.6B-int8-2026-03-25
 */
export const QWEN3_ASR_MODEL = {
  convFrontend: {
    path: 'qwen3-asr-0.6b-int8-2026-03-25/conv_frontend.onnx',
    url: huggingFace(QWEN3_ASR_REPOSITORY, QWEN3_ASR_REVISION, 'conv_frontend.onnx'),
    bytes: 44_148_281,
    sha256: 'd22dc4423e0940e49884e903d2ea2f7e5567c14fc1aed97e4e26d6b8f208ef9e',
  },
  encoder: {
    path: 'qwen3-asr-0.6b-int8-2026-03-25/encoder.int8.onnx',
    url: huggingFace(QWEN3_ASR_REPOSITORY, QWEN3_ASR_REVISION, 'encoder.int8.onnx'),
    bytes: 182_491_662,
    sha256: '60748d3e6744a57c9c91e1b17424a6c2990567e8adceb0783940c03ed98fa9d9',
  },
  decoder: {
    path: 'qwen3-asr-0.6b-int8-2026-03-25/decoder.int8.onnx',
    url: huggingFace(QWEN3_ASR_REPOSITORY, QWEN3_ASR_REVISION, 'decoder.int8.onnx'),
    bytes: 755_914_231,
    sha256: '4f6885be5959ae26af3089d38ee7972c5fafbeeb1cf8d5e76eab6d8b61ca5771',
  },
  vocabulary: {
    path: 'qwen3-asr-0.6b-int8-2026-03-25/tokenizer/vocab.json',
    url: huggingFace(QWEN3_ASR_REPOSITORY, QWEN3_ASR_REVISION, 'tokenizer/vocab.json'),
    bytes: 2_776_833,
    sha256: 'ca10d7e9fb3ed18575dd1e277a2579c16d108e32f27439684afa0e10b1440910',
  },
  merges: {
    path: 'qwen3-asr-0.6b-int8-2026-03-25/tokenizer/merges.txt',
    url: huggingFace(QWEN3_ASR_REPOSITORY, QWEN3_ASR_REVISION, 'tokenizer/merges.txt'),
    bytes: 1_671_853,
    sha256: '8831e4f1a044471340f7c0a83d7bd71306a5b867e95fd870f74d0c5308a904d5',
  },
  tokenizerConfig: {
    path: 'qwen3-asr-0.6b-int8-2026-03-25/tokenizer/tokenizer_config.json',
    url: huggingFace(QWEN3_ASR_REPOSITORY, QWEN3_ASR_REVISION, 'tokenizer/tokenizer_config.json'),
    bytes: 12_487,
    sha256: '4942d005604266809309cabc9f4e9cb89ce855d59b14681fdc0e1cc62ea26c4c',
  },
} as const satisfies Record<string, ModelFile>;

/**
 * The files of the recognizers compared with Whisper by `pnpm eval:speech`,
 * which `pnpm models:download --candidates` downloads too. The bot uses
 * SenseVoice with RECOGNIZER=sensevoice, and Qwen3-ASR with
 * RECOGNIZER=qwen3-asr; without --candidates, `pnpm models:download`
 * downloads only the one RECOGNIZER names.
 */
export const CANDIDATE_MODEL_FILES: readonly ModelFile[] = Object.freeze([
  ...Object.values(SENSEVOICE_MODEL),
  ...Object.values(QWEN3_ASR_MODEL),
]);

/** The files each recognizer RECOGNIZER names needs: Silero VAD's, and its own. */
export const RECOGNIZER_MODEL_FILES: Readonly<Record<RecognizerKind, readonly ModelFile[]>> = Object.freeze({
  whisper: LOCAL_MODEL_FILES,
  sensevoice: Object.freeze([...Object.values(VAD_MODEL), ...Object.values(SENSEVOICE_MODEL)]),
  'qwen3-asr': Object.freeze([...Object.values(VAD_MODEL), ...Object.values(QWEN3_ASR_MODEL)]),
});

/**
 * The files for `pnpm models:download` to download, each once: Whisper's,
 * which `pnpm eval:speech` compares the others with, and those of the
 * recognizer RECOGNIZER names; with `candidates`, those of every recognizer it
 * compares too.
 */
export function modelFilesToDownload(recognizer: RecognizerKind, candidates: boolean): readonly ModelFile[] {
  const files = [...LOCAL_MODEL_FILES, ...RECOGNIZER_MODEL_FILES[recognizer], ...(candidates ? CANDIDATE_MODEL_FILES : [])];
  return [...new Map(files.map((file) => [file.path, file])).values()];
}
