import path from 'node:path';
import { OfflineRecognizer } from 'sherpa-onnx-node';
import type { LanguageCode } from '../../domain/language-code';
import { SpeechAudio } from '../../usecases/ports/speech-audio';
import { WHISPER_MODEL, type ModelFile } from './model-files';
import { samplesOf, SpeechFinder } from './speech-finder';
import { type Heard, type HeardStretch, heardIn, type RecognizerOptions, type SpeechRecognizer } from './speech-recognizer';
import { nobodySaid } from './words-nobody-said';

/**
 * The most tokens Whisper may write for each second of speech. sherpa-onnx
 * stops decoding there, at 6 unless told otherwise, which cut short what was
 * said quickly in Japanese and Korean. 12 is the value of the example in the
 * change that made it an option (k2-fsa/sherpa-onnx#4211). Decoding still
 * stops at the end of what was said; only a stretch Whisper repeats itself in
 * runs on to the limit.
 */
const MAX_TOKENS_PER_SECOND = 12;

/**
 * Hears speech with Whisper large-v3-turbo, after Silero VAD has found the
 * stretches of speech in it. Silence and noise, in which Whisper is known to
 * hear words nobody said, never reach Whisper. Each stretch of speech is
 * transcribed on its own; the language is the one heard in the longest.
 *
 * Some noise that sounds like speech still reaches Whisper, which then writes
 * words nobody said, such as "ご視聴ありがとうございました" (#97). A stretch
 * whose words are nothing but those is dropped (nobodySaid), and the rest of
 * the utterance is heard without it.
 *
 * Recognize one utterance at a time: the models are not shared between calls.
 */
export class WhisperRecognizer implements SpeechRecognizer {
  private constructor(
    private readonly speech: SpeechFinder,
    private readonly whisper: OfflineRecognizer
  ) {}

  /** Load the models from `modelsDir`, where `pnpm models:download` put them. */
  static async load(modelsDir: string, options: RecognizerOptions): Promise<WhisperRecognizer> {
    const at = (file: ModelFile) => path.join(modelsDir, ...file.path.split('/'));
    const whisper = await OfflineRecognizer.createAsync({
      modelConfig: {
        whisper: { encoder: at(WHISPER_MODEL.encoder), decoder: at(WHISPER_MODEL.decoder), language: '', task: 'transcribe' },
        tokens: at(WHISPER_MODEL.tokens),
        numThreads: options.threads,
        provider: 'cpu',
        debug: false,
      },
    });
    return new WhisperRecognizer(SpeechFinder.load(modelsDir), whisper);
  }

  /**
   * With languages to tell what was said among, Whisper picks the likeliest
   * of them alone (sherpa-onnx's `language_candidates`), in the same pass.
   * They must be languages Whisper knows, by the codes it names them by, such
   * as those offered in the commands.
   */
  async recognize(audio: SpeechAudio, among: readonly LanguageCode[] = []): Promise<Heard> {
    const heard: HeardStretch[] = [];
    for (const stretch of this.speech.stretchesIn(samplesOf(audio))) {
      const stream = this.whisper.createStream();
      stream.setOption('max_tokens_per_second', String(MAX_TOKENS_PER_SECOND));
      if (among.length > 0) stream.setOption('language_candidates', among.map((language) => language.tag).join(','));
      stream.acceptWaveform({ sampleRate: SpeechAudio.SAMPLE_RATE_HZ, samples: stretch });
      const result = await this.whisper.decodeAsync(stream);
      heard.push({ text: result.text.trim(), language: result.lang || null, samples: stretch.length });
    }
    return heardIn(heard, nobodySaid);
  }
}
