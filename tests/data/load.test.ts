/**
 * tests/data/load.test.ts
 *
 * Loading of the four page files with a fake fetch (US-02), task 22 of
 * .kiro/specs/content-pages/tasks.md. The suite stays dormant until
 * src/data/load.ts exists.
 */

import { describe, it, expect } from 'vitest';
import { loadIfPresent } from '../helpers/when-present.ts';
import type { SiteData } from '../../src/data/types.ts';
import newsRaw from '../pages/fixtures/news.json?raw';
import weatherRaw from '../pages/fixtures/weather.json?raw';
import ratesRaw from '../pages/fixtures/rates.json?raw';
import weightsRaw from '../pages/fixtures/weights.json?raw';

// ---------------------------------------------------------------------------
// Local interface for the subject
// ---------------------------------------------------------------------------

interface LoadExports {
  readonly loadSiteData: (fetchFn: typeof fetch, timeoutMs?: number) => Promise<SiteData>;
}

const subject = await loadIfPresent<LoadExports>('/src/data/load.ts');

function api(): LoadExports {
  if (subject === null) {
    throw new Error('src/data/load.ts is not present');
  }
  return subject;
}

// ---------------------------------------------------------------------------
// Fixtures and fake fetch
// ---------------------------------------------------------------------------

type Key = keyof SiteData;

const KEYS: readonly Key[] = ['news', 'weather', 'rates', 'weights'];

const URLS: Readonly<Record<Key, string>> = {
  news: 'data/news.json',
  weather: 'data/weather.json',
  rates: 'data/rates.json',
  weights: 'data/weights.json',
};

const BODIES: Readonly<Record<Key, string>> = {
  news: newsRaw,
  weather: weatherRaw,
  rates: ratesRaw,
  weights: weightsRaw,
};

const TIMEOUT_MS = 30;

type Behaviour = 'ok' | 'http404' | 'network' | 'malformed' | 'invalid' | 'timeout';

function keyOfUrl(url: string): Key | null {
  for (const key of KEYS) {
    if (url === URLS[key]) {
      return key;
    }
  }
  return null;
}

function respond(behaviour: Behaviour, key: Key, signal: AbortSignal | undefined): Promise<Response> {
  switch (behaviour) {
    case 'ok':
      return Promise.resolve(new Response(BODIES[key], { status: 200 }));
    case 'http404':
      return Promise.resolve(new Response('not found', { status: 404 }));
    case 'network':
      return Promise.reject(new TypeError('network error'));
    case 'malformed':
      return Promise.resolve(new Response('{"v":1,', { status: 200 }));
    case 'invalid':
      // Valid JSON that no parse* function accepts.
      return Promise.resolve(new Response('{"v":1,"unexpected":true}', { status: 200 }));
    case 'timeout':
      // Never settles by itself; rejects only if the caller aborts the request.
      return new Promise<Response>((_resolve, reject) => {
        signal?.addEventListener('abort', () => {
          reject(new DOMException('aborted', 'AbortError'));
        });
      });
  }
}

interface Fake {
  readonly fetchFn: typeof fetch;
  readonly requests: string[];
}

function makeFake(behaviours: Partial<Record<Key, Behaviour>>): Fake {
  const requests: string[] = [];
  const fetchFn = ((input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = String(input);
    requests.push(url);
    const key = keyOfUrl(url);
    if (key === null) {
      return Promise.reject(new Error(`unexpected request: ${url}`));
    }
    return respond(behaviours[key] ?? 'ok', key, init?.signal ?? undefined);
  }) as typeof fetch; // the fake implements only the (input, init) call shape used by the loader
  return { fetchFn, requests };
}

function expected(key: Key): unknown {
  return JSON.parse(BODIES[key]);
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe.runIf(subject !== null)('loadSiteData', () => {
  it('returns all four values when every file is fine', async () => {
    const fake = makeFake({});
    const data = await api().loadSiteData(fake.fetchFn, TIMEOUT_MS);
    for (const key of KEYS) {
      expect(data[key]).toEqual(expected(key));
    }
  });

  it('requests exactly the four files, once each', async () => {
    const fake = makeFake({});
    await api().loadSiteData(fake.fetchFn, TIMEOUT_MS);
    expect(fake.requests).toHaveLength(4);
    expect([...fake.requests].sort()).toEqual(
      ['data/news.json', 'data/rates.json', 'data/weather.json', 'data/weights.json'],
    );
  });

  const failures: readonly Behaviour[] = ['http404', 'network', 'malformed', 'invalid', 'timeout'];

  for (const key of KEYS) {
    for (const behaviour of failures) {
      it(`gives null for ${key} only when its request is ${behaviour}`, async () => {
        const fake = makeFake({ [key]: behaviour });
        const data = await api().loadSiteData(fake.fetchFn, TIMEOUT_MS);
        for (const other of KEYS) {
          if (other === key) {
            expect(data[other]).toBeNull();
          } else {
            expect(data[other]).toEqual(expected(other));
          }
        }
        expect(fake.requests).toHaveLength(4);
      });
    }
  }

  it('starts all four requests before the first one resolves', async () => {
    const requests: string[] = [];
    const resolvers: (() => void)[] = [];
    const fetchFn = ((input: RequestInfo | URL): Promise<Response> => {
      const url = String(input);
      requests.push(url);
      const key = keyOfUrl(url);
      return new Promise<Response>((resolve) => {
        resolvers.push(() => {
          resolve(new Response(key === null ? '{}' : BODIES[key], { status: 200 }));
        });
      });
    }) as typeof fetch; // the fake implements only the (input, init) call shape used by the loader

    const pending = api().loadSiteData(fetchFn, 5000);

    // Let the loader run to its first await without resolving anything.
    await new Promise<void>((done) => {
      setTimeout(done, 10);
    });
    expect(requests).toHaveLength(4);

    for (const resolve of resolvers) {
      resolve();
    }
    const data = await pending;
    for (const key of KEYS) {
      expect(data[key]).toEqual(expected(key));
    }
  });
});
