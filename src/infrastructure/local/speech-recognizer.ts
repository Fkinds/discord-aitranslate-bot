import { LanguageCode } from '../../domain/language-code';
import { DomainError } from '../../domain/shared/domain-error';
import type { TranslationLanguages } from '../../domain/translation-languages';
import { SpeechAudio } from '../../usecases/ports/speech-audio';

/** What was heard in speech. */
export interface Heard {
  /** What was said, word for word; empty when no speech was heard. */
  readonly text: string;
  /** The language the recognizer heard, by the tag LanguageCode gives it, such as "ja"; null when no speech was heard, or the recognizer does not tell. */
  readonly language: string | null;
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
  /** The language it was heard in, by the tag LanguageCode gives it, such as "ja"; null when not known. */
  readonly language: string | null;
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

/**
 * The session's language that the recognizer heard, or null for any other
 * language. The recognizers name the languages offered in the commands by
 * their language tags, such as "ja" and "ko".
 */
export function spokenLanguageAmong(languages: TranslationLanguages, heard: string | null): LanguageCode | null {
  return languages.languages.find((language) => language.tag === heard) ?? null;
}

/** The language the recognizer heard, by its code; null when it is not known, or the code is not a language tag. */
export function languageHeard(heard: string | null): LanguageCode | null {
  if (heard === null) return null;
  try {
    return LanguageCode.of(heard);
  } catch (error) {
    if (error instanceof DomainError) return null;
    throw error;
  }
}
