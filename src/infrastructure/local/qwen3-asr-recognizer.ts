import path from 'node:path';
import { OfflineRecognizer } from 'sherpa-onnx-node';
import type { LanguageCode } from '../../domain/language-code';
import { SpeechAudio } from '../../usecases/ports/speech-audio';
import { QWEN3_ASR_MODEL, type ModelFile } from './model-files';
import { samplesOf, SpeechFinder } from './speech-finder';
import { type Heard, type HeardStretch, heardIn, type RecognizerOptions, type SpeechRecognizer } from './speech-recognizer';

/**
 * Hears speech with Qwen3-ASR-0.6B, after Silero VAD has found the stretches
 * of speech in it, as WhisperRecognizer does, to compare the two (#195). Each
 * stretch is heard on its own. As with SenseVoice, no stretch is dropped for
 * its words: the words nobody said that are dropped from Whisper's (#97) are
 * what Whisper learnt from subtitles.
 *
 * It never tells the language: Qwen3-ASR writes it before what was said, but
 * sherpa-onnx takes it off and leaves `lang` empty. The language is left for
 * the letters of what was heard to tell (languageByScript). If sherpa-onnx
 * gives a language, hearing fails (noLanguageIn), so that it is not dropped
 * unseen.
 *
 * It writes at most 128 tokens for a stretch, sherpa-onnx's default: sentences
 * of FLEURS close to the longest stretch, 20 seconds, took 39 to 59 (#195).
 *
 * Recognize one utterance at a time: the models are not shared between calls.
 */
export class Qwen3AsrRecognizer implements SpeechRecognizer {
  private constructor(
    private readonly speech: SpeechFinder,
    private readonly qwen3Asr: OfflineRecognizer
  ) {}

  /** Load the models from `modelsDir`, where `pnpm models:download --candidates` put them. */
  static async load(modelsDir: string, options: RecognizerOptions): Promise<Qwen3AsrRecognizer> {
    const at = (file: ModelFile) => path.join(modelsDir, ...file.path.split('/'));
    const qwen3Asr = await OfflineRecognizer.createAsync({
      modelConfig: {
        qwen3Asr: {
          convFrontend: at(QWEN3_ASR_MODEL.convFrontend),
          encoder: at(QWEN3_ASR_MODEL.encoder),
          decoder: at(QWEN3_ASR_MODEL.decoder),
          tokenizer: path.dirname(at(QWEN3_ASR_MODEL.vocabulary)),
        },
        tokens: '',
        numThreads: options.threads,
        provider: 'cpu',
        debug: false,
      },
    });
    return new Qwen3AsrRecognizer(SpeechFinder.load(modelsDir), qwen3Asr);
  }

  /** Qwen3-ASR hears among every language it knows, whatever languages it is given: it cannot be told to choose among a few. */
  async recognize(audio: SpeechAudio, _among: readonly LanguageCode[] = []): Promise<Heard> {
    const heard: HeardStretch[] = [];
    for (const stretch of this.speech.stretchesIn(samplesOf(audio))) {
      const stream = this.qwen3Asr.createStream();
      stream.acceptWaveform({ sampleRate: SpeechAudio.SAMPLE_RATE_HZ, samples: stretch });
      const result = await this.qwen3Asr.decodeAsync(stream);
      heard.push({ text: result.text.trim(), language: noLanguageIn(result.lang), samples: stretch.length });
    }
    return heardIn(heard);
  }
}

/**
 * No language, from the empty `lang` sherpa-onnx-node 2.0.4 gives for Qwen3-ASR;
 * it fails on any other, which a later sherpa-onnx-node gives, for it to be read.
 */
export function noLanguageIn(lang: string): null {
  if (lang !== '') {
    throw new Error(`sherpa-onnx gave ${JSON.stringify(lang)} as the language Qwen3-ASR heard, where 2.0.4 gave none: read it in Qwen3AsrRecognizer`);
  }
  return null;
}
