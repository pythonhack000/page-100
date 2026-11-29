/// <reference types="vite/client" />

// Lazy globs: nothing is imported until `loadIfPresent` asks for a path, so
// files with side effects (for example src/main.ts) are never executed here.
const loaders: Record<string, () => Promise<unknown>> = {
  ...import.meta.glob('/src/**/*.ts'),
  ...import.meta.glob('/scripts/**/*.ts'),
};

/**
 * Loads the module at `path` (root-relative, for example `/src/pages/p888.ts`).
 * Returns `null` when the file does not exist, so a test file can stay dormant
 * with `describe.runIf(subject !== null)` until its implementation is written.
 *
 * `T` is the caller's local interface for the subject.
 */
export async function loadIfPresent<T = unknown>(path: string): Promise<T | null> {
  const key = path.startsWith('/') ? path : `/${path}`;
  const load = loaders[key];
  if (load === undefined) {
    return null;
  }
  // The caller declares the module shape through T; the glob cannot know it.
  return (await load()) as T;
}
