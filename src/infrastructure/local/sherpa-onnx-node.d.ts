// Types for the parts of sherpa-onnx-node (https://github.com/k2-fsa/sherpa-onnx,
// Apache-2.0) that the bot uses: the local speech recognizer, and the resampler
// that turns Discord's voice into speech. The package ships no type
// declarations; these follow the JSDoc types in its types.js, vad.js and
// non-streaming-asr.js at 2.0.1, and resampler.js at 2.0.3.
declare module 'sherpa-onnx-node' {
  export interface SileroVadModelConfig {
    readonly model: string;
    /** How likely speech must be, from 0 to 1, for a window to count as speech. */
    readonly threshold?: number;
    /** Seconds of silence that end a stretch of speech. */
    readonly minSilenceDuration?: number;
    /** Seconds a stretch of speech must last to count. */
    readonly minSpeechDuration?: number;
    /** Seconds after which a stretch of speech is cut, even without silence. */
    readonly maxSpeechDuration?: number;
    /** Samples per window: 512 at 16 kHz. */
    readonly windowSize?: number;
  }

  export interface VadConfig {
    readonly sileroVad: SileroVadModelConfig;
    readonly sampleRate: number;
    readonly numThreads?: number;
    readonly provider?: string;
    readonly debug?: boolean;
  }

  export interface SpeechSegment {
    /** The index of its first sample. */
    readonly start: number;
    readonly samples: Float32Array;
  }

  /** Silero voice activity detection: finds the stretches of speech in samples fed to it. */
  export class Vad {
    constructor(config: VadConfig, bufferSizeInSeconds: number);
    acceptWaveform(samples: Float32Array): void;
    /** Whether no stretch of speech is waiting to be taken. */
    isEmpty(): boolean;
    /** The earliest stretch of speech; with `false`, its samples are a copy that stays valid after `pop()`. */
    front(enableExternalBuffer?: boolean): SpeechSegment;
    pop(): void;
    /** End the stretch of speech in progress, as if silence followed. */
    flush(): void;
    reset(): void;
  }

  export interface OfflineWhisperModelConfig {
    readonly encoder: string;
    readonly decoder: string;
    /** A language code such as "ja", or "" to have Whisper tell the language. */
    readonly language?: string;
    readonly task?: 'transcribe' | 'translate';
  }

  export interface OfflineSenseVoiceModelConfig {
    readonly model: string;
    /** "auto" to have SenseVoice tell the language, or one of "zh", "en", "ja", "ko" and "yue". */
    readonly language?: string;
    /** 1 to write numbers and punctuation as written text does (inverse text normalization), 0 not to. */
    readonly useInverseTextNormalization?: number;
  }

  /**
   * Qwen3-ASR's model files. The package's JavaScript has no JSDoc for them;
   * these are the names its native addon reads at 2.0.4.
   */
  export interface OfflineQwen3AsrModelConfig {
    readonly convFrontend: string;
    readonly encoder: string;
    readonly decoder: string;
    /** The directory of its tokenizer, which holds vocab.json, merges.txt and tokenizer_config.json. */
    readonly tokenizer: string;
  }

  export interface OfflineRecognizerConfig {
    readonly modelConfig: {
      /** The one model to recognize with: Whisper, SenseVoice or Qwen3-ASR. */
      readonly whisper?: OfflineWhisperModelConfig;
      readonly senseVoice?: OfflineSenseVoiceModelConfig;
      readonly qwen3Asr?: OfflineQwen3AsrModelConfig;
      /** The model's tokens; "" for Qwen3-ASR, which reads its tokenizer instead. */
      readonly tokens: string;
      readonly numThreads?: number;
      readonly provider?: string;
      readonly debug?: boolean;
    };
  }

  export interface OfflineRecognizerResult {
    readonly text: string;
    /** The language heard: "ja" from Whisper, "<|ja|>" from SenseVoice, always "" from Qwen3-ASR. */
    readonly lang: string;
  }

  export class OfflineStream {
    acceptWaveform(waveform: { readonly samples: Float32Array; readonly sampleRate: number }): void;
    /** Set an option of this stream only, such as Whisper's "max_tokens_per_second"; the value is a string, even for a number. */
    setOption(key: string, value: string): void;
  }

  export class OfflineRecognizer {
    /** Load the models without blocking the event loop. */
    static createAsync(config: OfflineRecognizerConfig): Promise<OfflineRecognizer>;
    createStream(): OfflineStream;
    /** Recognize the speech in the stream without blocking the event loop. */
    decodeAsync(stream: OfflineStream): Promise<OfflineRecognizerResult>;
  }

  /**
   * Changes the sample rate of audio, filtering out first, with a windowed
   * sinc, the sound the lower rate cannot carry (Kaldi's LinearResample).
   */
  export class LinearResampler {
    constructor(inputSampleRate: number, outputSampleRate: number);
    /** Resample a chunk of audio; some of its end is held back for the next chunk. */
    resample(samples: Float32Array): Float32Array;
    /** Resample the last chunk of audio, along with what was held back. */
    flush(samples: Float32Array): Float32Array;
    /** Forget what was held back, to resample other audio. */
    reset(): void;
  }
}
