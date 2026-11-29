// Shared file and network helpers for the data build (US-12, US-13).

export type RunResult = 'fresh' | 'stale' | 'missing';

// @types/node is not installed, so declare the few Node APIs this script uses.
interface NodeFs {
  readFileSync(path: string, encoding: 'utf8'): string;
  writeFileSync(path: string, data: string): void;
}

// A variable specifier keeps tsc from resolving Node modules it has no types for.
// The assertion is safe: this is the built-in Node module with the shape declared above.
async function loadNode<T>(specifier: string): Promise<T> {
  return (await import(/* @vite-ignore */ specifier)) as T;
}

const fs = await loadNode<NodeFs>('node:fs');
const encoder = new TextEncoder();

// Returns the response body. Throws on a network error, a non-2xx status or a timeout.
export async function fetchText(
  url: string,
  timeoutMs: number,
  fetchFn: typeof fetch = fetch,
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new Error(`timeout after ${timeoutMs} ms: ${url}`));
  }, timeoutMs);
  try {
    const response = await fetchFn(url, { signal: controller.signal });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${url}`);
    }
    return await response.text();
  } finally {
    clearTimeout(timer);
  }
}

// Returns the parsed file, or null when it is missing or does not parse.
export function readJsonIfPresent(path: string): unknown | null {
  try {
    return JSON.parse(fs.readFileSync(path, 'utf8')) as unknown;
  } catch {
    return null;
  }
}

// Writes minified JSON with no trailing newline. Returns the number of bytes written.
export function writeJson(path: string, value: unknown): number {
  const text = JSON.stringify(value);
  fs.writeFileSync(path, text);
  return encoder.encode(text).length;
}
