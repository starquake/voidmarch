import { loadOldTokens, loadToken, reuseOldToken } from './settings.ts';

/** The longest name, matching the server. */
export const MAX_NAME_LENGTH = 16;

const NAME = /^[\p{L}\p{N} _-]+$/u;

/** Why a name can't be used, or undefined when it's fine; spaces around it are ignored. */
export function nameProblem(raw: string): string | undefined {
  const name = raw.trim();
  if (name === '') {
    return 'Pick a name first.';
  }
  // Code points, like the server's utf8.RuneCountInString, so both agree on the limit.
  if (Array.from(name).length > MAX_NAME_LENGTH) {
    return `A name is at most ${MAX_NAME_LENGTH} characters.`;
  }
  if (!NAME.test(name)) {
    return 'Use letters, digits, spaces, - or _.';
  }

  return undefined;
}

/** Registers a name with the server and returns the player's token. */
export async function register(name: string, fetcher: typeof fetch = fetch): Promise<string> {
  const response = await fetcher('/api/players', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: name.trim() }),
  });
  const body = (await response.json()) as { token?: string; error?: string };
  if (!response.ok || body.token === undefined) {
    throw new RegisterError(body.error ?? `The server said ${response.status}.`);
  }

  return body.token;
}

/** How long the page waits for knownToken's answer: the page is empty meanwhile. */
export const KNOWN_TOKEN_TIMEOUT_MS = 5000;

/**
 * Asks the server which of tokens it knows (#581), and returns the first it
 * knows, or undefined when it knows none, can't be asked or takes longer than
 * timeoutMs. With no tokens it asks nothing.
 */
export async function knownToken(
  tokens: readonly string[],
  fetcher: typeof fetch = fetch,
  timeoutMs: number = KNOWN_TOKEN_TIMEOUT_MS,
): Promise<string | undefined> {
  if (tokens.length === 0) {
    return undefined;
  }
  try {
    const response = await fetcher('/api/players/known', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tokens }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) {
      return undefined;
    }
    const body = (await response.json()) as { known?: unknown };
    const known: unknown[] = Array.isArray(body.known) ? body.known : [];

    return tokens.find((token) => known.includes(token));
  } catch {
    return undefined;
  }
}

/**
 * The token to play with without the name screen: the saved one, or else the
 * newest set-aside one that the server knows again, which is saved once more
 * (#581). Undefined when there is neither.
 */
export async function rememberedToken(
  fetcher: typeof fetch = fetch,
  store?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>,
): Promise<string | undefined> {
  const saved = loadToken(store);
  if (saved !== undefined) {
    return saved;
  }
  const old = await knownToken(loadOldTokens(store), fetcher);
  if (old !== undefined) {
    reuseOldToken(old, store);
  }

  return old;
}

/** A refusal the player can act on, such as a name the server won't take. */
export class RegisterError extends Error {
  override name = 'RegisterError';
}

/**
 * Shows the name screen and resolves with a token, or with undefined when the
 * server can't be reached and the player chooses to play alone.
 */
export function askName(): Promise<string | undefined> {
  const form = document.querySelector<HTMLFormElement>('#name-form');
  const input = document.querySelector<HTMLInputElement>('#name');
  const error = document.querySelector<HTMLElement>('#name-error');
  const alone = document.querySelector<HTMLButtonElement>('#play-alone');
  if (form === null || input === null || error === null || alone === null) {
    return Promise.resolve(undefined);
  }

  form.hidden = false;
  input.focus();

  return new Promise((resolve) => {
    const done = (token: string | undefined): void => {
      form.hidden = true;
      resolve(token);
    };
    alone.addEventListener('click', () => {
      done(undefined);
    });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const problem = nameProblem(input.value);
      if (problem !== undefined) {
        error.textContent = problem;

        return;
      }
      error.textContent = '';
      register(input.value)
        .then(done)
        .catch((err: unknown) => {
          error.textContent =
            err instanceof RegisterError ? err.message : "Can't reach the server. Try again, or play alone for now.";
          alone.hidden = false;
        });
    });
  });
}
