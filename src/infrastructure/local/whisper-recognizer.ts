import path from 'node:path';
import { OfflineRecognizer } from 'sherpa-onnx-node';
import { LanguageCode } from '../../domain/language-code';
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
 * The codes Whisper names languages by: those of `LANGUAGES` in openai/whisper's
 * whisper/tokenizer.py at 86098128c0b4f24f0e2aa2994de830614b474227, every one
 * of which large-v3-turbo takes as a language candidate. They are Whisper's
 * own, and two are not the tags LanguageCode gives: "jw", which BCP 47
 * deprecates for "jv" (RFC 5646, section 4.5, by the Preferred-Value of the
 * IANA registry), and "tl", a tag of BCP 47 that LanguageCode turns into "fil",
 * by an alias of CLDR that Intl follows (#203).
 */
export const WHISPER_LANGUAGES: readonly string[] = Object.freeze([
  'en', 'zh', 'de', 'es', 'ru', 'ko', 'fr', 'ja', 'pt', 'tr', 'pl', 'ca', 'nl', 'ar', 'sv', 'it', 'id', 'hi', 'fi', 'vi',
  'he', 'uk', 'el', 'ms', 'cs', 'ro', 'da', 'hu', 'ta', 'no', 'th', 'ur', 'hr', 'bg', 'lt', 'la', 'mi', 'ml', 'cy', 'sk',
  'te', 'fa', 'lv', 'bn', 'sr', 'az', 'sl', 'kn', 'et', 'mk', 'br', 'eu', 'is', 'hy', 'ne', 'mn', 'bs', 'kk', 'sq', 'sw',
  'gl', 'mr', 'pa', 'si', 'km', 'sn', 'yo', 'so', 'af', 'oc', 'ka', 'be', 'tg', 'sd', 'gu', 'am', 'yi', 'lo', 'uz', 'fo',
  'ht', 'ps', 'tk', 'nn', 'mt', 'sa', 'lb', 'my', 'bo', 'tl', 'mg', 'as', 'tt', 'haw', 'ln', 'ha', 'ba', 'jw', 'su', 'yue',
]);

/** Whisper's code for each language, by the tag LanguageCode gives it. */
const WHISPER_CODES: ReadonlyMap<string, string> = new Map(WHISPER_LANGUAGES.map((code) => [LanguageCode.of(code).tag, code]));

/** Each language, by Whisper's code. */
const LANGUAGES: ReadonlyMap<string, LanguageCode> = new Map([...WHISPER_CODES].map(([tag, code]) => [code, LanguageCode.of(tag)]));

/**
 * The language candidates for Whisper to tell what was said among, as
 * sherpa-onnx takes them, such as "ja,ko": Whisper's code for each language,
 * once. None, for Whisper to tell among every language, when there are no
 * languages, or one of them is a language Whisper does not name, such as
 * zh-TW: sherpa-onnx hears nothing with a candidate it does not know, or one
 * given twice.
 */
export function languageCandidatesFor(among: readonly LanguageCode[]): string | null {
  const codes = among.map((language) => WHISPER_CODES.get(language.tag));
  if (codes.length === 0 || codes.some((code) => code === undefined)) return null;
  return [...new Set(codes)].join(',');
}

/**
 * The language Whisper named by its code, such as Javanese, whose tag is "jv",
 * for "jw"; null when Whisper named none.
 * @throws RangeError for a code Whisper does not name, which another model would.
 */
export function languageNamedBy(code: string): LanguageCode | null {
  if (code === '') return null;
  const language = LANGUAGES.get(code);
  if (language === undefined) throw new RangeError(`Whisper named a language by ${JSON.stringify(code)}, which is not among WHISPER_LANGUAGES`);
  return language;
}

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
   * of them alone (sherpa-onnx's `language_candidates`), in the same pass,
   * unless one of them is a language it does not name, when it tells among
   * every language (languageCandidatesFor).
   */
  async recognize(audio: SpeechAudio, among: readonly LanguageCode[] = []): Promise<Heard> {
    const candidates = languageCandidatesFor(among);
    const heard: HeardStretch[] = [];
    for (const stretch of this.speech.stretchesIn(samplesOf(audio))) {
      const stream = this.whisper.createStream();
      stream.setOption('max_tokens_per_second', String(MAX_TOKENS_PER_SECOND));
      if (candidates !== null) stream.setOption('language_candidates', candidates);
      stream.acceptWaveform({ sampleRate: SpeechAudio.SAMPLE_RATE_HZ, samples: stretch });
      const result = await this.whisper.decodeAsync(stream);
      heard.push({ text: result.text.trim(), language: languageNamedBy(result.lang), samples: stretch.length });
    }
    return heardIn(heard, nobodySaid);
  }
}
