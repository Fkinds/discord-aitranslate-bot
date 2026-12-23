import type { StubResponse } from './http-stub';

/** What the API says when the credits have run out, as https://platform.claude.com/docs/en/about-claude/api-credits-for-subscribers gives it. */
export const LOW_BALANCE =
  'Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.';

/** A Messages API answer whose text is `text`. */
export function answer(text: string): StubResponse {
  return {
    status: 200,
    body: {
      id: 'msg_1',
      type: 'message',
      role: 'assistant',
      model: 'claude-haiku-5-5',
      content: [{ type: 'text', text }],
      stop_reason: 'end_turn',
      stop_sequence: null,
      stop_details: null,
      usage: { input_tokens: 120, output_tokens: 30 },
    },
  };
}

/** An answer of the API with `status`, whose error is of `type` and says `message`. */
export function failure(status: number, type: string, message: string): StubResponse {
  return { status, body: errorBody(type, message) };
}

/** A 429 whose error has `code`, such as enforced_spend_limit_reached, which the SDK throws as the class it gives the code. */
export function limitReached(code: string, message: string): StubResponse {
  return { status: 429, body: errorBody('rate_limit_error', message, code) };
}

/** The body of an error of the API, with `code` if given. */
export function errorBody(type: string, message: string, code?: string): Record<string, unknown> {
  return { type: 'error', error: { type, message, ...(code === undefined ? {} : { details: { error_code: code } }) } };
}
