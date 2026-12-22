import path from 'node:path';
import { UserId } from '../domain/discord-ids';
import { LanguageCode, SUPPORTED_LANGUAGES } from '../domain/language-code';
import { DomainError } from '../domain/shared/domain-error';
import { TranslationLanguages } from '../domain/translation-languages';
import { translatesInto } from './local/languages';
import { ollamaUrlFrom } from './ollama/ollama-host';

export const LOG_LEVELS = ['error', 'warn', 'info', 'debug'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

/** The values of RECOGNIZER, which hears speech on this machine; the first is the default. */
export const RECOGNIZERS = ['whisper', 'sensevoice', 'qwen3-asr'] as const;
export type RecognizerKind = (typeof RECOGNIZERS)[number];

export type TranslatorConfig =
  /**
   * Without an API key, the SDK finds the credentials: a sign-in with `ant auth login`, or Workload Identity Federation.
   * `recognizer`, from RECOGNIZER, hears speech on this machine, as with TranslateGemma.
   */
  | { readonly kind: 'claude'; readonly apiKey: string | undefined; readonly modelsDir: string; readonly recognizer: RecognizerKind }
  | { readonly kind: 'gemini'; readonly apiKey: string; readonly model: string }
  /**
   * `ollamaUrl` is where Ollama is, read from OLLAMA_HOST as Ollama reads it.
   * `glossaryFile`, from GLOSSARY_FILE, is the glossary TranslateGemma
   * translates the terms of as it says, an absolute path; none when unset.
   * `recognizer`, from RECOGNIZER, hears speech on this machine.
   */
  | {
      readonly kind: 'translategemma';
      readonly ollamaUrl: string;
      readonly model: string;
      readonly modelsDir: string;
      readonly recognizer: RecognizerKind;
      readonly glossaryFile?: string;
    }
  | { readonly kind: 'fake' };

export interface Config {
  readonly discordToken: string;
  readonly discordClientId: string;
  readonly translator: TranslatorConfig;
  /** The languages /translate-join translates into when none are chosen. */
  readonly defaultLanguages: TranslationLanguages;
  readonly logLevel: LogLevel;
  /** Whose utterances to record, and where, to measure how well they are heard; unset to record none. */
  readonly recording?: RecordingConfig;
}

export interface RecordingConfig {
  readonly userId: UserId;
  /** An absolute path. */
  readonly dir: string;
}

/** The settings are missing or malformed; the message says which and how. */
export class ConfigError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = new.target.name;
  }
}

/**
 * The Gemini model when GEMINI_MODEL is unset: the newest stable Flash model
 * that takes audio, as of 2026-11.
 */
export const DEFAULT_GEMINI_MODEL = 'gemini-3.8-flash';

/** The TranslateGemma model when TRANSLATEGEMMA_MODEL is unset: the 12B one, which translated better than 4B in the trials (#86). */
export const DEFAULT_TRANSLATEGEMMA_MODEL = 'translategemma:12b';

/** Where the local models are kept when MODELS_DIR is unset, relative to the working directory. */
export const DEFAULT_MODELS_DIR = 'models';

type Env = Readonly<Record<string, string | undefined>>;

type TranslatorKind = TranslatorConfig['kind'];

/** The values of TRANSLATOR; the first is the default. */
const TRANSLATORS: readonly TranslatorKind[] = ['claude', 'gemini', 'translategemma', 'fake'];

/**
 * The translators that hear speech on this machine, with the recognizer
 * RECOGNIZER names, and translate the text into only the languages offered in
 * the commands.
 */
const HEARING_ON_THIS_MACHINE: readonly TranslatorKind[] = ['claude', 'translategemma'];

function isTranslatorKind(value: string): value is TranslatorKind {
  return (TRANSLATORS as readonly string[]).includes(value);
}

export function isRecognizerKind(value: string): value is RecognizerKind {
  return (RECOGNIZERS as readonly string[]).includes(value);
}

/**
 * The variable that holds the API key each translator needs, if it needs one.
 * Claude needs none: without ANTHROPIC_API_KEY, its SDK finds other credentials.
 */
const API_KEYS: Readonly<Record<TranslatorKind, string | undefined>> = {
  claude: undefined,
  gemini: 'GOOGLE_GEMINI_API_KEY',
  translategemma: undefined,
  fake: undefined,
};

/**
 * Read the settings from environment variables. An empty variable counts as
 * unset, as it always has. A relative MODELS_DIR is taken from `workingDir`.
 *
 * @throws ConfigError naming every required variable that is missing, or the
 *   first malformed one.
 */
export function readConfig(env: Env, workingDir: string): Config {
  const value = (name: string): string | undefined => env[name] || undefined;

  const kind = value('TRANSLATOR') ?? TRANSLATORS[0]!;
  if (!isTranslatorKind(kind)) {
    throw new ConfigError(`TRANSLATOR must be one of ${TRANSLATORS.join(', ')}, got ${JSON.stringify(kind)}`);
  }

  if (value('GLOSSARY_FILE') !== undefined && kind !== 'translategemma') {
    throw new ConfigError(`GLOSSARY_FILE works only with TRANSLATOR=translategemma, got TRANSLATOR=${kind}`);
  }
  if (value('RECOGNIZER') !== undefined && !HEARING_ON_THIS_MACHINE.includes(kind)) {
    throw new ConfigError(`RECOGNIZER works only with TRANSLATOR=${HEARING_ON_THIS_MACHINE.join(' or ')}, got TRANSLATOR=${kind}`);
  }

  const apiKey = API_KEYS[kind];
  const required = ['DISCORD_BOT_TOKEN', 'DISCORD_CLIENT_ID', ...(apiKey === undefined ? [] : [apiKey])];
  const missing = required.filter((name) => value(name) === undefined);
  if (missing.length > 0) {
    throw new ConfigError(`Missing required environment variables: ${missing.join(', ')}`);
  }

  const defaultLanguages = languagesFrom(value('DEFAULT_TARGET_LANGUAGE') ?? 'ja');
  const untranslatable = defaultLanguages.languages.filter((language) => !translatesInto(language));
  if (HEARING_ON_THIS_MACHINE.includes(kind) && untranslatable.length > 0) {
    throw new ConfigError(
      `DEFAULT_TARGET_LANGUAGE: TRANSLATOR=${kind} does not translate into ${untranslatable.join(', ')}. ` +
        `Use the languages offered in the commands (${SUPPORTED_LANGUAGES.join(', ')}), or TRANSLATOR=gemini`
    );
  }

  return {
    discordToken: value('DISCORD_BOT_TOKEN')!,
    discordClientId: value('DISCORD_CLIENT_ID')!,
    translator: translatorFrom(kind, value, workingDir),
    defaultLanguages,
    logLevel: logLevelFrom(value('LOG_LEVEL') ?? 'info'),
    ...recordingFrom(value, workingDir),
  };
}

/** RECORD_SPEECH_OF and RECORDINGS_DIR, which go together; a relative directory is taken from `workingDir`. */
function recordingFrom(
  value: (name: string) => string | undefined,
  workingDir: string
): { recording?: RecordingConfig } {
  const [member, dir] = [value('RECORD_SPEECH_OF'), value('RECORDINGS_DIR')];
  if (member === undefined && dir === undefined) return {};
  if (member === undefined || dir === undefined) {
    throw new ConfigError('RECORD_SPEECH_OF and RECORDINGS_DIR go together: set both to record, or neither');
  }
  try {
    return { recording: { userId: UserId.of(member), dir: path.resolve(workingDir, dir) } };
  } catch (error) {
    if (!(error instanceof DomainError)) throw error;
    throw new ConfigError(`RECORD_SPEECH_OF: ${error.message}`, { cause: error });
  }
}

function translatorFrom(
  kind: TranslatorKind,
  value: (name: string) => string | undefined,
  workingDir: string
): TranslatorConfig {
  switch (kind) {
    case 'claude':
      return {
        kind,
        apiKey: value('ANTHROPIC_API_KEY'),
        modelsDir: modelsDirFrom(value, workingDir),
        recognizer: recognizerFrom(value),
      };
    case 'gemini':
      return { kind, apiKey: value('GOOGLE_GEMINI_API_KEY')!, model: value('GEMINI_MODEL') ?? DEFAULT_GEMINI_MODEL };
    case 'translategemma': {
      const glossaryFile = value('GLOSSARY_FILE');
      return {
        kind,
        ...translateGemmaFrom(value),
        modelsDir: modelsDirFrom(value, workingDir),
        recognizer: recognizerFrom(value),
        ...(glossaryFile === undefined ? {} : { glossaryFile: path.resolve(workingDir, glossaryFile) }),
      };
    }
    case 'fake':
      return { kind };
  }
}

/** Where Ollama is, from OLLAMA_HOST, and the TranslateGemma model it runs. */
function translateGemmaFrom(value: (name: string) => string | undefined): { ollamaUrl: string; model: string } {
  try {
    return { ollamaUrl: ollamaUrlFrom(value('OLLAMA_HOST')).href, model: value('TRANSLATEGEMMA_MODEL') ?? DEFAULT_TRANSLATEGEMMA_MODEL };
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    throw new ConfigError(error.message, { cause: error });
  }
}

function modelsDirFrom(value: (name: string) => string | undefined, workingDir: string): string {
  return path.resolve(workingDir, value('MODELS_DIR') ?? DEFAULT_MODELS_DIR);
}

function recognizerFrom(value: (name: string) => string | undefined): RecognizerKind {
  const recognizer = value('RECOGNIZER') ?? RECOGNIZERS[0];
  if (!isRecognizerKind(recognizer)) {
    throw new ConfigError(`RECOGNIZER must be one of ${RECOGNIZERS.join(', ')}, got ${JSON.stringify(recognizer)}`);
  }
  return recognizer;
}

/** The settings for `pnpm models:download`, which needs no Discord or Gemini keys. */
export interface ModelsConfig {
  /** An absolute path. */
  readonly modelsDir: string;
  /** With TRANSLATOR=translategemma, the model for Ollama to pull, and where Ollama is. */
  readonly translateGemma?: { readonly ollamaUrl: string; readonly model: string };
  /** The recognizer RECOGNIZER names, whose model to download too. */
  readonly recognizer: RecognizerKind;
  readonly logLevel: LogLevel;
}

/**
 * Read the settings for downloading the local models. A relative MODELS_DIR is
 * taken from `workingDir`.
 *
 * @throws ConfigError when a setting is malformed.
 */
export function readModelsConfig(env: Env, workingDir: string): ModelsConfig {
  const value = (name: string): string | undefined => env[name] || undefined;
  return {
    modelsDir: modelsDirFrom(value, workingDir),
    ...(value('TRANSLATOR') === 'translategemma' ? { translateGemma: translateGemmaFrom(value) } : {}),
    recognizer: recognizerFrom(value),
    logLevel: logLevelFrom(value('LOG_LEVEL') ?? 'info'),
  };
}

/** One language tag, or two separated by a comma for a pair, such as "ja,ko". */
function languagesFrom(value: string): TranslationLanguages {
  const tags = value.split(',').map((tag) => tag.trim());
  if (tags.length > 2) {
    throw new ConfigError(`DEFAULT_TARGET_LANGUAGE takes one language or two, got ${JSON.stringify(value)}`);
  }
  try {
    const [first, second] = tags.map((tag) => LanguageCode.of(tag));
    return TranslationLanguages.of(first!, second);
  } catch (error) {
    if (!(error instanceof DomainError)) throw error;
    throw new ConfigError(`DEFAULT_TARGET_LANGUAGE: ${error.message}`, { cause: error });
  }
}

function logLevelFrom(level: string): LogLevel {
  const known: readonly string[] = LOG_LEVELS;
  if (!known.includes(level)) {
    throw new ConfigError(`LOG_LEVEL must be one of ${LOG_LEVELS.join(', ')}, got ${JSON.stringify(level)}`);
  }
  return level as LogLevel;
}
