import path from 'node:path';
import { OfflineRecognizer } from 'sherpa-onnx-node';
import { LanguageCode } from '../../domain/language-code';
import { SpeechAudio } from '../../usecases/ports/speech-audio';
import { SENSEVOICE_MODEL, type ModelFile } from './model-files';
import { samplesOf, SpeechFinder } from './speech-finder';
import { type Heard, type HeardStretch, heardIn, type RecognizerOptions, type SpeechRecognizer } from './speech-recognizer';

/**
 * The names SenseVoice-Small's vocabulary (tokens.txt) gives languages, in its
 * order: Whisper's codes, and two names of its own, "minnan" and "wuyu", for
 * Min Nan and Wu Chinese.
 */
const LANGUAGE_NAMES: readonly string[] = [
  'zh', 'en', 'yue', 'minnan', 'wuyu', 'ja', 'de', 'es', 'ru', 'ko', 'fr', 'pt', 'tr', 'pl', 'ca', 'nl', 'ar', 'sv',
  'it', 'id', 'hi', 'fi', 'vi', 'he', 'uk', 'el', 'ms', 'cs', 'ro', 'da', 'hu', 'ta', 'no', 'th', 'ur', 'hr', 'bg',
  'lt', 'la', 'mi', 'ml', 'cy', 'sk', 'te', 'fa', 'lv', 'bn', 'sr', 'az', 'sl', 'kn', 'et', 'mk', 'br', 'eu', 'is',
  'hy', 'ne', 'mn', 'bs', 'kk', 'sq', 'sw', 'gl', 'mr', 'pa', 'si', 'km', 'sn', 'yo', 'so', 'af', 'oc', 'ka', 'be',
  'tg', 'sd', 'gu', 'am', 'yi', 'lo', 'uz', 'fo', 'ht', 'ps', 'tk', 'nn', 'mt', 'sa', 'lb', 'my', 'bo', 'tl', 'mg',
  'as', 'tt', 'haw', 'ln', 'ha', 'ba', 'jw', 'su',
];

/** The tags in BCP 47 of the languages its vocabulary gives names of its own, their codes of ISO 639-3. */
const TAGS_OF_ITS_OWN_NAMES: ReadonlyMap<string, string> = new Map([
  ['minnan', 'nan'],
  ['wuyu', 'wuu'],
]);

/**
 * The names its vocabulary writes as it does a language's that name no one
 * language: "<|zh/en|>" and "<|en/zh|>", of two; "<|dialect|>"; "<|nospeech|>";
 * and "<|withitn|>" and "<|woitn|>", which tell whether it writes numbers as
 * written text does.
 */
const NAMES_OF_NO_LANGUAGE: readonly string[] = ['zh/en', 'en/zh', 'dialect', 'nospeech', 'withitn', 'woitn'];

/**
 * Each name its vocabulary writes as it does a language's, such as "<|jw|>",
 * with the tag LanguageCode gives the language it names, "jv"; null for a
 * name of no one language.
 */
export const SENSEVOICE_NAMES: ReadonlyMap<string, string | null> = new Map<string, string | null>([
  ...LANGUAGE_NAMES.map((name) => [`<|${name}|>`, LanguageCode.of(TAGS_OF_ITS_OWN_NAMES.get(name) ?? name).tag] as const),
  ...NAMES_OF_NO_LANGUAGE.map((name) => [`<|${name}|>`, null] as const),
]);

/**
 * Hears speech with SenseVoice-Small, after Silero VAD has found the stretches
 * of speech in it, as WhisperRecognizer does, to compare the two. It writes
 * numbers and punctuation as written text does. Each stretch is heard on its
 * own; the language is the one heard in the longest. Unlike Whisper's, no
 * stretch is dropped for its words: the 1,079 posts of a session heard with
 * SenseVoice had none of the words nobody said that Whisper writes (#97).
 *
 * SenseVoice cannot be told to tell what was said among a few languages: it
 * tells among all it knows, Chinese, English, Japanese, Korean and Cantonese,
 * whatever languages it is given.
 *
 * Recognize one utterance at a time: the models are not shared between calls.
 */
export class SenseVoiceRecognizer implements SpeechRecognizer {
  private constructor(
    private readonly speech: SpeechFinder,
    private readonly senseVoice: OfflineRecognizer
  ) {}

  /** Load the models from `modelsDir`, where `pnpm models:download --candidates` put them. */
  static async load(modelsDir: string, options: RecognizerOptions): Promise<SenseVoiceRecognizer> {
    const at = (file: ModelFile) => path.join(modelsDir, ...file.path.split('/'));
    const senseVoice = await OfflineRecognizer.createAsync({
      modelConfig: {
        senseVoice: { model: at(SENSEVOICE_MODEL.model), language: 'auto', useInverseTextNormalization: 1 },
        tokens: at(SENSEVOICE_MODEL.tokens),
        numThreads: options.threads,
        provider: 'cpu',
        debug: false,
      },
    });
    return new SenseVoiceRecognizer(SpeechFinder.load(modelsDir), senseVoice);
  }

  async recognize(audio: SpeechAudio, _among: readonly LanguageCode[] = []): Promise<Heard> {
    const heard: HeardStretch[] = [];
    for (const stretch of this.speech.stretchesIn(samplesOf(audio))) {
      const stream = this.senseVoice.createStream();
      stream.acceptWaveform({ sampleRate: SpeechAudio.SAMPLE_RATE_HZ, samples: stretch });
      const result = await this.senseVoice.decodeAsync(stream);
      heard.push({ text: result.text.trim(), language: languageOf(result.lang), samples: stretch.length });
    }
    return heardIn(heard);
  }
}

/**
 * The tag LanguageCode gives the language SenseVoice heard, from how it names
 * it, such as "ja" for "<|ja|>" (SENSEVOICE_NAMES); null for a name
 * of no one language, or for none, which sherpa-onnx gives when it heard no
 * speech.
 * @throws RangeError for anything else, which is not where SenseVoice names the language.
 */
export function languageOf(lang: string): string | null {
  if (lang === '') return null;
  const tag = SENSEVOICE_NAMES.get(lang);
  if (tag === undefined) throw new RangeError(`SenseVoice gave ${JSON.stringify(lang)} as the language it heard, which is none of the names of its vocabulary`);
  return tag;
}
