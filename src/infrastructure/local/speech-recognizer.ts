import type { LanguageCode } from '../../domain/language-code';
import type { TranslationLanguages } from '../../domain/translation-languages';
import { SpeechAudio } from '../../usecases/ports/speech-audio';

/** What was heard in speech. */
export interface Heard {
  /** What was said, word for word; empty when no speech was heard. */
  readonly text: string;
  /** The language the recognizer heard; null when no speech was heard, or the recognizer does not tell. */
  readonly language: LanguageCode | null;
  /** How long the stretches of speech found in it last, in milliseconds; 0 when none was found. */
  readonly speechMs: number;
  /** How many stretches of speech were found in it, each heard on its own. */
  readonly stretches: number;
  /**
   * How many of the stretches were dropped for what was written in them
   * being words nobody said, such as "ご視聴ありがとうございました"
   * (nobodySaid); 0 from a recognizer that drops none.
   */
  readonly discarded: number;
}

/** What was written for one stretch of speech. */
export interface HeardStretch {
  /** What was written, word for word; empty when nothing was. */
  readonly text: string;
  /** The language it was heard in; null when not known. */
  readonly language: LanguageCode | null;
  /** How many samples the stretch lasts, at SpeechAudio.SAMPLE_RATE_HZ. */
  readonly samples: number;
}

/**
 * What was heard in the stretches of speech found in an utterance, each heard
 * on its own: what was written in them, joined by spaces, in the language
 * heard in the longest. A stretch nothing was written in counts for neither,
 * nor does one that `drops` tells to drop, which it counts as discarded.
 * `speechMs` and `stretches` count every stretch found.
 */
export function heardIn(stretches: readonly HeardStretch[], drops: (text: string) => boolean = () => false): Heard {
  const speech = {
    speechMs: (stretches.reduce((sum, stretch) => sum + stretch.samples, 0) / SpeechAudio.SAMPLE_RATE_HZ) * 1000,
    stretches: stretches.length,
  };
  const written = stretches.filter((stretch) => stretch.text !== '');
  const kept = written.filter((stretch) => !drops(stretch.text));
  const discarded = written.length - kept.length;
  if (kept.length === 0) return { text: '', language: null, ...speech, discarded };
  const longest = kept.reduce((a, b) => (b.samples > a.samples ? b : a));
  return { text: kept.map((stretch) => stretch.text).join(' '), language: longest.language, ...speech, discarded };
}

/** Hears what was said in speech, and, when it can tell, in which language. */
export interface SpeechRecognizer {
  /**
   * @param among the languages what was said is likely to be in, as a hint;
   *   none when it may be in any language. A recognizer may tell what was
   *   said among them alone, or not heed them, so that the language it gives
   *   may be another one, or null: the caller matches it with the session's.
   */
  recognize(audio: SpeechAudio, among?: readonly LanguageCode[]): Promise<Heard>;
}

export interface RecognizerOptions {
  /** The CPU threads the recognizer may use. */
  readonly threads: number;
}

/** The session's language that the recognizer heard, or null for any other language, or none. */
export function spokenLanguageAmong(languages: TranslationLanguages, heard: LanguageCode | null): LanguageCode | null {
  return languages.languages.find((language) => language.equals(heard)) ?? null;
}
