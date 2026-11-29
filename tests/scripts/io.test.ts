/**
 * tests/scripts/io.test.ts
 *
 * File and network helpers for the data build (US-12, US-13), task 54 of
 * .kiro/specs/content-pages/tasks.md. The suite stays dormant until
 * scripts/build-data/io.ts exists.
 *
 * Signatures follow design section 7.2:
 *   fetchText(url, timeoutMs, fetchFn?) -> Promise<string>
 *   readJsonIfPresent(path) -> unknown | null
 *   writeJson(path, value) -> number (bytes written)
 */

import { afterEach, beforeEach, describe, it, expect } from 'vitest';
import { loadIfPresent } from '../helpers/when-present.ts';

// ---------------------------------------------------------------------------
// Node built-ins
//
// @types/node is not a dependency of this project, so the node: modules have
// no type declarations. They are loaded through a non-literal specifier and
// typed by the minimal local interfaces below.
// ---------------------------------------------------------------------------

interface NodeFs {
  readonly mkdtempSync: (prefix: string) => string;
  readonly readFileSync: {
    (path: string): Uint8Array;
    (path: string, encoding: 'utf8'): string;
  };
  readonly rmSync: (path: string, options: { recursive: boolean; force: boolean }) => void;
  readonly writeFileSync: (path: string, data: string) => void;
  readonly existsSync: (path: string) => boolean;
}

interface NodeOs {
  readonly tmpdir: () => string;
}

interface NodePath {
  readonly join: (...parts: string[]) => string;
}

async function loadBuiltin<T>(specifier: string): Promise<T> {
  // Type assertion: the dynamic import is untyped; the caller supplies the
  // minimal interface that matches the built-in module.
  return (await import(/* @vite-ignore */ specifier)) as T;
}

const { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } =
  await loadBuiltin<NodeFs>('node:fs');
const { tmpdir } = await loadBuiltin<NodeOs>('node:os');
const { join } = await loadBuiltin<NodePath>('node:path');

/** UTF-8 byte length of a string. */
function byteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

// ---------------------------------------------------------------------------
// Local interface for the subject
// ---------------------------------------------------------------------------

interface FakeInit {
  readonly signal?: AbortSignal;
}

type FakeFetch = (url: string, init?: FakeInit) => Promise<Response>;

interface IoExports {
  readonly fetchText: (url: string, timeoutMs: number, fetchFn?: FakeFetch) => Promise<string>;
  readonly readJsonIfPresent: (path: string) => unknown;
  readonly writeJson: (path: string, value: unknown) => number;
}

const subject = await loadIfPresent<IoExports>('/scripts/build-data/io.ts');

// ---------------------------------------------------------------------------
// Fake fetch helpers
// ---------------------------------------------------------------------------

/** A fetch that answers with the given status and body. */
function respond(status: number, body: string): FakeFetch {
  return () => Promise.resolve(new Response(body, { status }));
}

/** A fetch that fails the way a dropped connection does. */
function failNetwork(): FakeFetch {
  return () => Promise.reject(new TypeError('fetch failed'));
}

/** A fetch that never answers on its own and rejects when its signal aborts. */
function hang(): FakeFetch {
  return (_url, init) =>
    new Promise<Response>((_resolve, reject) => {
      const signal = init?.signal;
      if (signal === undefined) {
        return; // no signal passed: stays pending, the test times out
      }
      if (signal.aborted) {
        reject(signal.reason);
        return;
      }
      signal.addEventListener('abort', () => reject(signal.reason));
    });
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe.runIf(subject !== null)('build-data io helpers', () => {
  // Non-null here: the suite only runs when the module was found.
  const mod = (): IoExports => {
    if (subject === null) {
      throw new Error('build-data io module is missing');
    }
    return subject;
  };

  let dir = '';

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'page100-io-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  describe('writeJson', () => {
    it('writes minified JSON with no trailing newline', () => {
      const path = join(dir, 'out.json');
      mod().writeJson(path, { v: 1, list: [1, 2, 3], nested: { a: 'b' } });
      const text = readFileSync(path, 'utf8');
      expect(text).toBe('{"v":1,"list":[1,2,3],"nested":{"a":"b"}}');
      expect(text.endsWith('\n')).toBe(false);
    });

    it('returns the byte count of the file', () => {
      const path = join(dir, 'out.json');
      const bytes = mod().writeJson(path, { a: 'abc', b: [1, 2] });
      expect(bytes).toBe(readFileSync(path).length);
      expect(bytes).toBe(byteLength('{"a":"abc","b":[1,2]}'));
    });

    it('counts bytes, not characters', () => {
      const path = join(dir, 'utf8.json');
      const bytes = mod().writeJson(path, 'é'); // two bytes in UTF-8
      expect(bytes).toBe(readFileSync(path).length);
      expect(bytes).toBe(byteLength('"é"'));
    });

    it('overwrites an existing file', () => {
      const path = join(dir, 'out.json');
      mod().writeJson(path, { first: 'a much longer value than the second' });
      mod().writeJson(path, { b: 2 });
      expect(readFileSync(path, 'utf8')).toBe('{"b":2}');
    });
  });

  describe('readJsonIfPresent', () => {
    it('returns null for a missing file', () => {
      expect(mod().readJsonIfPresent(join(dir, 'missing.json'))).toBeNull();
    });

    it('returns null for an unparseable file', () => {
      const path = join(dir, 'broken.json');
      writeFileSync(path, '{"a":');
      expect(mod().readJsonIfPresent(path)).toBeNull();
    });

    it('returns null for an empty file', () => {
      const path = join(dir, 'empty.json');
      writeFileSync(path, '');
      expect(mod().readJsonIfPresent(path)).toBeNull();
    });

    it('returns the parsed value for a valid file', () => {
      const path = join(dir, 'ok.json');
      writeFileSync(path, '{"v":1,"list":[1,2]}');
      expect(mod().readJsonIfPresent(path)).toEqual({ v: 1, list: [1, 2] });
    });

    it('reads back what writeJson wrote', () => {
      const path = join(dir, 'round.json');
      const value = { v: 1, updated: '2026-11-29T15:30:00Z', stale: false, list: [1, -2, 3.5] };
      mod().writeJson(path, value);
      expect(mod().readJsonIfPresent(path)).toEqual(value);
    });

    it('does not create the file when it is missing', () => {
      const path = join(dir, 'still-missing.json');
      mod().readJsonIfPresent(path);
      expect(existsSync(path)).toBe(false);
    });
  });

  describe('fetchText', () => {
    it('returns the body text of a 200 response', async () => {
      const text = await mod().fetchText('https://example.test/feed', 1000, respond(200, '<rss/>'));
      expect(text).toBe('<rss/>');
    });

    it('requests the given URL', async () => {
      const seen: string[] = [];
      const fake: FakeFetch = (url) => {
        seen.push(url);
        return Promise.resolve(new Response('ok', { status: 200 }));
      };
      await mod().fetchText('https://example.test/feed', 1000, fake);
      expect(seen).toEqual(['https://example.test/feed']);
    });

    it('throws on a 404 status', async () => {
      await expect(
        mod().fetchText('https://example.test/feed', 1000, respond(404, 'not found')),
      ).rejects.toThrow();
    });

    it('throws on a 500 status', async () => {
      await expect(
        mod().fetchText('https://example.test/feed', 1000, respond(500, 'oops')),
      ).rejects.toThrow();
    });

    it('throws on a network error', async () => {
      await expect(
        mod().fetchText('https://example.test/feed', 1000, failNetwork()),
      ).rejects.toThrow();
    });

    it('throws on timeout', async () => {
      await expect(mod().fetchText('https://example.test/feed', 20, hang())).rejects.toThrow();
    });
  });
});
