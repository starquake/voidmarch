/**
 * The build the game runs, as the bottom right shows it (#442): the version
 * on staging and production, the pull request and the commit on a preview,
 * and the commit anywhere else.
 */

/** How long the page waits for /version before it plays without the label. */
export const VERSION_READ_MS = 10_000;

/** A string with something in it, or undefined. */
function text(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined;
}

/** The label's text for the server's /version answer, or undefined when it says too little. */
export function versionLabel(info: unknown): string | undefined {
  if (typeof info !== 'object' || info === null) {
    return undefined;
  }
  const { deployEnv, prNumber, releaseTag, version, commit } = info as Record<string, unknown>;
  const shortCommit = text(commit);
  switch (deployEnv) {
    case 'production':
    case 'staging': {
      const tag = text(releaseTag);
      if (tag !== undefined) {
        return tag;
      }
      const release = text(version);

      return release === undefined ? shortCommit : `v${release}`;
    }
    case 'preview':
      return typeof prNumber === 'number' && shortCommit !== undefined ? `pr-${String(prNumber)} ${shortCommit}` : shortCommit;
    default:
      return shortCommit;
  }
}

/** Reads /version and makes the label's text; undefined when the read fails, so the game plays without it. */
export async function readVersionLabel(fetcher: typeof fetch = fetch, timeoutMs: number = VERSION_READ_MS): Promise<string | undefined> {
  try {
    const response = await fetcher('/version', { cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) });
    if (!response.ok) {
      return undefined;
    }

    return versionLabel(await response.json());
  } catch {
    return undefined;
  }
}
