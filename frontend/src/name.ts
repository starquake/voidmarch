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

/** How long the page waits for knownToken's answer: the page is empty meanwhile, the first time. */
export const KNOWN_TOKEN_TIMEOUT_MS = 5000;

/** The pauses before the page asks again after a question with no answer (#667), and the one from then on. */
export const ASK_AGAIN_MS = [1000, 2000, 4000, 8000] as const;
export const MAX_ASK_AGAIN_MS = 15_000;

/** The refusals that can pass by themselves: a slow request, and the limit per address. */
const PASSING_REFUSALS: readonly number[] = [408, 429];

/**
 * Asks the server which of tokens it knows (#581), and returns the first it
 * knows, or undefined when it knows none or refuses the question for good.
 * It rejects when there is no answer: the server can't be reached, fails,
 * is over its limit or takes longer than timeoutMs (#667). With no tokens it
 * asks nothing.
 */
export async function knownToken(
  tokens: readonly string[],
  fetcher: typeof fetch = fetch,
  timeoutMs: number = KNOWN_TOKEN_TIMEOUT_MS,
): Promise<string | undefined> {
  if (tokens.length === 0) {
    return undefined;
  }
  const response = await fetcher('/api/players/known', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tokens }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (response.status >= 400 && response.status < 500 && !PASSING_REFUSALS.includes(response.status)) {
    return undefined;
  }
  if (!response.ok) {
    throw new Error(`The server said ${response.status}.`);
  }
  const { known } = (await response.json()) as { known?: unknown };
  if (!Array.isArray(known)) {
    throw new Error('The answer has no list of known keys.');
  }

  return tokens.find((token) => known.includes(token));
}

/**
 * The token to play with without the name screen: the saved one, or else the
 * newest set-aside one that the server knows again, which is saved once more
 * (#581). Undefined when there is neither. After a question with no answer it
 * calls again with the pause to wait, and asks once more when that resolves
 * to true (#667).
 */
export async function rememberedToken(
  again: (pauseMs: number) => Promise<boolean>,
  fetcher: typeof fetch = fetch,
  store?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>,
): Promise<string | undefined> {
  for (let failed = 0; ; failed++) {
    // Read anew each time: another tab may have found or made a token meanwhile.
    const saved = loadToken(store);
    if (saved !== undefined) {
      return saved;
    }
    try {
      const old = await knownToken(loadOldTokens(store), fetcher);
      if (old !== undefined) {
        reuseOldToken(old, store);
      }

      return old;
    } catch {
      // No answer is not "not known".
      if (!(await again(ASK_AGAIN_MS[failed] ?? MAX_ASK_AGAIN_MS))) {
        return undefined;
      }
    }
  }
}

/**
 * Finds the remembered token, with a message over the page while the server
 * doesn't answer (#667). Resolves with 'alone' when the player chooses to play
 * alone instead of waiting.
 */
export function askRemembered(): Promise<{ token: string | undefined } | 'alone'> {
  const screen = document.querySelector<HTMLElement>('#unanswered');
  const alone = document.querySelector<HTMLButtonElement>('#unanswered-alone');

  return new Promise((resolve) => {
    let waiting = true;
    const done = (found: { token: string | undefined } | 'alone'): void => {
      waiting = false;
      if (screen !== null) {
        screen.hidden = true;
      }
      resolve(found);
    };
    alone?.addEventListener('click', () => {
      done('alone');
    });
    const again = async (pauseMs: number): Promise<boolean> => {
      if (screen !== null && waiting) {
        screen.hidden = false;
      }
      await new Promise((wake) => setTimeout(wake, pauseMs));

      return waiting;
    };
    void rememberedToken(again).then((token) => {
      done({ token });
    });
  });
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
