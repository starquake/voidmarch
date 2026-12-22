/** Where the server serves the client's files, each also by a URL with its content hash. */
export const STATIC = '/static/';

/**
 * Each static file's URL with its content hash (#470), by its plain URL, from
 * the page's import map, which the server fills in. Empty without one, as
 * outside a browser.
 */
export function fileUrls(importMap: string | null | undefined): ReadonlyMap<string, string> {
  if (importMap === null || importMap === undefined) {
    return new Map();
  }
  try {
    const { imports } = JSON.parse(importMap) as { imports?: unknown };
    if (typeof imports === 'object' && imports !== null) {
      return new Map(Object.entries(imports).filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
    }
  } catch {
    // A page whose map doesn't parse loads the plain URLs.
  }

  return new Map();
}

/** This page's hashed URLs. */
const PAGE = fileUrls(typeof document === 'undefined' ? undefined : document.querySelector('script[type="importmap"]')?.textContent);

/**
 * The URL to fetch a static file by: the one with its hash, which the browser
 * keeps for good and the modules' imports also resolve to, or url as it is
 * when the page has no hash for it.
 */
export function versioned(url: string, urls: ReadonlyMap<string, string> = PAGE): string {
  return urls.get(url) ?? url;
}
