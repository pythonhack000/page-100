/**
 * tests/scripts/rss.test.ts
 *
 * News fetcher for the data build (US-12, US-13), task 56 of
 * .kiro/specs/content-pages/tasks.md. The suite stays dormant until
 * scripts/build-data/fetch-news.ts exists.
 *
 * Signatures follow design section 7.3:
 *   parseRss(xml) -> { title }[]
 *     titles are cleaned (cleanText); empty and duplicate titles are dropped.
 *   buildNewsFile(results, updated) -> NewsFile
 *     truncates each headline to 120 characters and keeps 12 per feed.
 *
 * The design does not fix the signature of run(), so this test fixes it:
 *   run({ fetchFn, dir, now? }) -> Promise<'fresh' | 'stale' | 'missing'>
 *     fetchFn  fake fetch used for every feed request
 *     dir      directory that receives news.json (a temp directory here)
 *     now      Date used for `updated` (defaults to the current time)
 */

import { afterEach, beforeEach, describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { loadIfPresent } from '../helpers/when-present.ts';

// ---------------------------------------------------------------------------
// Node built-ins (no @types/node in this project, see tests/scripts/io.test.ts)
// ---------------------------------------------------------------------------

interface NodeFs {
  readonly mkdtempSync: (prefix: string) => string;
  readonly readFileSync: (path: string, encoding: 'utf8') => string;
  readonly rmSync: (path: string, options: { recursive: boolean; force: boolean }) => void;
  readonly writeFileSync: (path: string, data: string) => void;
  readonly existsSync: (path: string) => boolean;
  readonly readdirSync: (path: string) => string[];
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

const { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync, readdirSync } =
  await loadBuiltin<NodeFs>('node:fs');
const { tmpdir } = await loadBuiltin<NodeOs>('node:os');
const { join } = await loadBuiltin<NodePath>('node:path');

// ---------------------------------------------------------------------------
// Local interface for the subject
// ---------------------------------------------------------------------------

interface RssItem {
  readonly title: string;
}

interface FeedConfig {
  readonly page: number;
  readonly sec: string;
  readonly src: string;
  readonly url: string;
}

interface NewsFeedShape {
  readonly p: number;
  readonly sec: string;
  readonly src: string;
  readonly h: readonly string[];
}

interface NewsFileShape {
  readonly v: 1;
  readonly updated: string;
  readonly stale: boolean;
  readonly feeds: readonly NewsFeedShape[];
}

type FakeFetch = (url: string, init?: { readonly signal?: AbortSignal }) => Promise<Response>;

type RunResult = 'fresh' | 'stale' | 'missing';

interface FetchNewsExports {
  readonly parseRss: (xml: string) => RssItem[];
  readonly buildNewsFile: (
    results: readonly { feed: FeedConfig; items: readonly RssItem[] }[],
    updated: string,
  ) => NewsFileShape;
  readonly run: (options: {
    fetchFn: FakeFetch;
    dir: string;
    now?: Date;
  }) => Promise<RunResult>;
}

const subject = await loadIfPresent<FetchNewsExports>('/scripts/build-data/fetch-news.ts');

// ---------------------------------------------------------------------------
// Samples
// ---------------------------------------------------------------------------

const RSS_SAMPLE = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>Channel title is not a headline</title>
    <link>https://example.test/</link>
    <item>
      <title>First headline</title>
      <description>Ignored summary</description>
    </item>
    <item>
      <title>Second headline</title>
    </item>
  </channel>
</rss>`;

const ATOM_SAMPLE = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Feed title is not a headline</title>
  <entry>
    <title type="html">Atom headline one</title>
    <summary>Ignored</summary>
  </entry>
  <entry>
    <title>Atom headline two</title>
  </entry>
</feed>`;

function rssWith(...titles: string[]): string {
  const items = titles.map((t) => `<item><title>${t}</title></item>`).join('');
  return `<rss version="2.0"><channel><title>Channel</title>${items}</channel></rss>`;
}

const FEED: FeedConfig = {
  page: 101,
  sec: 'WORLD',
  src: 'World feed',
  url: 'https://example.test/feed.xml',
};

function titles(items: readonly RssItem[]): string[] {
  return items.map((i) => i.title);
}

function items(...list: string[]): RssItem[] {
  return list.map((title) => ({ title }));
}

// ---------------------------------------------------------------------------
// Fake fetch helpers
// ---------------------------------------------------------------------------

function respond(status: number, body: string): FakeFetch {
  return () => Promise.resolve(new Response(body, { status }));
}

function failNetwork(): FakeFetch {
  return () => Promise.reject(new TypeError('fetch failed'));
}

const NOW = new Date(Date.UTC(2026, 10, 29, 15, 30, 0));
const NOW_ISO = '2026-11-29T15:30:00Z';

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe.runIf(subject !== null)('fetch-news', () => {
  // Non-null here: the suite only runs when the module was found.
  const mod = (): FetchNewsExports => {
    if (subject === null) {
      throw new Error('fetch-news module is missing');
    }
    return subject;
  };

  describe('parseRss', () => {
    it('reads <item><title> from an RSS 2.0 feed and skips the channel title', () => {
      expect(titles(mod().parseRss(RSS_SAMPLE))).toEqual(['First headline', 'Second headline']);
    });

    it('reads <entry><title> from an Atom feed, with or without attributes', () => {
      expect(titles(mod().parseRss(ATOM_SAMPLE))).toEqual(['Atom headline one', 'Atom headline two']);
    });

    it('unwraps CDATA', () => {
      const xml = rssWith('<![CDATA[Plain CDATA headline]]>');
      expect(titles(mod().parseRss(xml))).toEqual(['Plain CDATA headline']);
    });

    it('unwraps CDATA that contains markup characters', () => {
      const xml = rssWith('<![CDATA[Tom & Jerry <b>win</b>]]>');
      expect(titles(mod().parseRss(xml))).toEqual(['Tom & Jerry win']);
    });

    it('decodes named entities', () => {
      const xml = rssWith('Fish &amp; chips &quot;to go&quot; &apos;now&apos;');
      expect(titles(mod().parseRss(xml))).toEqual([`Fish & chips "to go" 'now'`]);
    });

    it('decodes decimal and hex numeric entities', () => {
      const xml = rssWith('Caf&#233; &#65;&#x42;C');
      const [first] = titles(mod().parseRss(xml));
      // The non-ASCII e-acute is dropped by the ASCII reduction; A, B, C stay.
      expect(first).toBe('Caf ABC');
    });

    it('removes HTML from titles, including HTML written as entities', () => {
      const xml = rssWith('Plain <b>bold</b> title', '&lt;i&gt;Escaped&lt;/i&gt; markup');
      expect(titles(mod().parseRss(xml))).toEqual(['Plain bold title', 'Escaped markup']);
    });

    it('leaves no angle brackets in any title', () => {
      const xml = rssWith('a &lt; b', 'x &gt; y', '<![CDATA[<p>para</p>]]>');
      for (const t of titles(mod().parseRss(xml))) {
        expect(t).not.toMatch(/[<>]/);
      }
    });

    it('maps typographic characters to ASCII', () => {
      const xml = rssWith('\u201CQuoted\u201D \u2013 it\u2019s here');
      expect(titles(mod().parseRss(xml))).toEqual([`"Quoted" - it's here`]);
    });

    it('does not change letter case', () => {
      const xml = rssWith('MiXeD Case Title');
      expect(titles(mod().parseRss(xml))).toEqual(['MiXeD Case Title']);
    });

    it('collapses whitespace and trims', () => {
      const xml = rssWith('  spaced \n\t out   title  ');
      expect(titles(mod().parseRss(xml))).toEqual(['spaced out title']);
    });

    it('drops empty titles', () => {
      const xml = rssWith('', '   ', '<b></b>', 'Kept');
      expect(titles(mod().parseRss(xml))).toEqual(['Kept']);
    });

    it('drops duplicate titles and keeps the first', () => {
      const xml = rssWith('Same', 'Other', 'Same', 'Third', 'Other');
      expect(titles(mod().parseRss(xml))).toEqual(['Same', 'Other', 'Third']);
    });

    it('treats titles that clean to the same text as duplicates', () => {
      const xml = rssWith('Fish &amp; chips', 'Fish & chips');
      expect(titles(mod().parseRss(xml))).toEqual(['Fish & chips']);
    });

    it('returns an empty list for a document with no items', () => {
      expect(mod().parseRss('<rss><channel><title>Only a title</title></channel></rss>')).toEqual([]);
      expect(mod().parseRss('')).toEqual([]);
    });

    it('never throws and returns printable ASCII without brackets', () => {
      fc.assert(
        fc.property(fc.string({ unit: 'binary' }), (text) => {
          const result = mod().parseRss(rssWith(text));
          for (const t of titles(result)) {
            expect(t).toMatch(/^[\x20-\x7E]+$/);
            expect(t).not.toMatch(/[<>]/);
            expect(t).toBe(t.trim());
          }
        }),
        { numRuns: 200 },
      );
    });
  });

  describe('buildNewsFile', () => {
    it('builds a version 1 file with the given timestamp and stale false', () => {
      const file = mod().buildNewsFile([{ feed: FEED, items: items('One') }], NOW_ISO);
      expect(file.v).toBe(1);
      expect(file.updated).toBe(NOW_ISO);
      expect(file.stale).toBe(false);
    });

    it('copies page, section and source labels from the feed config', () => {
      const file = mod().buildNewsFile([{ feed: FEED, items: items('One', 'Two') }], NOW_ISO);
      expect(file.feeds).toEqual([{ p: 101, sec: 'WORLD', src: 'World feed', h: ['One', 'Two'] }]);
    });

    it('keeps 12 headlines per feed, in order', () => {
      const many = Array.from({ length: 20 }, (_, i) => `Headline ${i + 1}`);
      const file = mod().buildNewsFile([{ feed: FEED, items: items(...many) }], NOW_ISO);
      expect(file.feeds[0]?.h).toEqual(many.slice(0, 12));
    });

    it('applies the 12 headline limit to each feed separately', () => {
      const other: FeedConfig = { ...FEED, page: 102, sec: 'LOCAL', src: 'Local feed' };
      const many = (prefix: string): string[] =>
        Array.from({ length: 15 }, (_, i) => `${prefix} ${i + 1}`);
      const file = mod().buildNewsFile(
        [
          { feed: FEED, items: items(...many('A')) },
          { feed: other, items: items(...many('B')) },
        ],
        NOW_ISO,
      );
      expect(file.feeds.map((f) => f.h.length)).toEqual([12, 12]);
      expect(file.feeds.map((f) => f.p)).toEqual([101, 102]);
    });

    it('keeps a headline of exactly 120 characters unchanged', () => {
      const exact = 'x'.repeat(120);
      const file = mod().buildNewsFile([{ feed: FEED, items: items(exact) }], NOW_ISO);
      expect(file.feeds[0]?.h).toEqual([exact]);
    });

    it('cuts headlines over 120 characters at a word boundary', () => {
      const long = `${'word '.repeat(40)}end`; // 203 characters
      const file = mod().buildNewsFile([{ feed: FEED, items: items(long) }], NOW_ISO);
      const [headline] = file.feeds[0]?.h ?? [];
      expect(headline).toBeDefined();
      expect(headline?.length).toBeLessThanOrEqual(120);
      expect(long.startsWith(headline ?? '')).toBe(true);
      expect(headline?.endsWith(' ')).toBe(false);
    });

    it('cuts a single word over 120 characters at 120', () => {
      const file = mod().buildNewsFile(
        [{ feed: FEED, items: items('y'.repeat(300)) }],
        NOW_ISO,
      );
      expect(file.feeds[0]?.h).toEqual(['y'.repeat(120)]);
    });

    it('never produces a headline over 120 characters', () => {
      fc.assert(
        fc.property(fc.array(fc.string({ minLength: 1, maxLength: 400 }), { maxLength: 30 }), (list) => {
          const file = mod().buildNewsFile([{ feed: FEED, items: items(...list) }], NOW_ISO);
          const h = file.feeds[0]?.h ?? [];
          expect(h.length).toBeLessThanOrEqual(12);
          for (const line of h) {
            expect(line.length).toBeLessThanOrEqual(120);
          }
        }),
        { numRuns: 200 },
      );
    });
  });

  describe('run', () => {
    let dir = '';
    let newsPath = '';

    beforeEach(() => {
      dir = mkdtempSync(join(tmpdir(), 'page100-news-'));
      newsPath = join(dir, 'news.json');
    });

    afterEach(() => {
      rmSync(dir, { recursive: true, force: true });
    });

    const previousFile: NewsFileShape = {
      v: 1,
      updated: '2026-11-28T09:00:00Z',
      stale: false,
      feeds: [{ p: 101, sec: 'WORLD', src: 'World feed', h: ['Old headline one', 'Old headline two'] }],
    };

    function readNews(): NewsFileShape {
      // Type assertion: the file was written by the code under test, and the
      // fields are checked by the expectations that follow.
      return JSON.parse(readFileSync(newsPath, 'utf8')) as NewsFileShape;
    }

    it('writes a fresh file with stale false and the current time', async () => {
      const result = await mod().run({ fetchFn: respond(200, RSS_SAMPLE), dir, now: NOW });
      expect(result).toBe('fresh');
      const file = readNews();
      expect(file.v).toBe(1);
      expect(file.stale).toBe(false);
      expect(file.updated).toBe(NOW_ISO);
      expect(file.feeds[0]?.h).toEqual(['First headline', 'Second headline']);
    });

    it('writes minified JSON under the 2048 byte limit', async () => {
      await mod().run({ fetchFn: respond(200, RSS_SAMPLE), dir, now: NOW });
      const text = readFileSync(newsPath, 'utf8');
      expect(text).toBe(JSON.stringify(JSON.parse(text)));
      expect(new TextEncoder().encode(text).length).toBeLessThan(2048);
    });

    it('replaces an older file when the fetch succeeds', async () => {
      writeFileSync(newsPath, JSON.stringify(previousFile));
      const result = await mod().run({ fetchFn: respond(200, RSS_SAMPLE), dir, now: NOW });
      expect(result).toBe('fresh');
      expect(readNews().stale).toBe(false);
      expect(readNews().updated).toBe(NOW_ISO);
    });

    it('keeps the previous content, sets stale true and keeps updated when the network fails', async () => {
      writeFileSync(newsPath, JSON.stringify(previousFile));
      const result = await mod().run({ fetchFn: failNetwork(), dir, now: NOW });
      expect(result).toBe('stale');
      expect(readNews()).toEqual({ ...previousFile, stale: true });
    });

    it('goes stale on an HTTP error status', async () => {
      writeFileSync(newsPath, JSON.stringify(previousFile));
      const result = await mod().run({ fetchFn: respond(503, 'down'), dir, now: NOW });
      expect(result).toBe('stale');
      expect(readNews()).toEqual({ ...previousFile, stale: true });
    });

    it('does not grow the file when it goes stale', async () => {
      const before = JSON.stringify(previousFile);
      writeFileSync(newsPath, before);
      await mod().run({ fetchFn: failNetwork(), dir, now: NOW });
      const after = readFileSync(newsPath, 'utf8');
      expect(new TextEncoder().encode(after).length).toBeGreaterThan(0);
      expect(new TextEncoder().encode(after).length).toBeLessThanOrEqual(
        new TextEncoder().encode(before).length,
      );
    });

    it('goes stale when the response has no usable headlines', async () => {
      writeFileSync(newsPath, JSON.stringify(previousFile));
      const result = await mod().run({
        fetchFn: respond(200, '<rss><channel></channel></rss>'),
        dir,
        now: NOW,
      });
      expect(result).toBe('stale');
      expect(readNews()).toEqual({ ...previousFile, stale: true });
    });

    it('keeps an already stale previous file stale', async () => {
      writeFileSync(newsPath, JSON.stringify({ ...previousFile, stale: true }));
      const result = await mod().run({ fetchFn: failNetwork(), dir, now: NOW });
      expect(result).toBe('stale');
      expect(readNews()).toEqual({ ...previousFile, stale: true });
    });

    it('writes nothing when the fetch fails and there is no previous file', async () => {
      const result = await mod().run({ fetchFn: failNetwork(), dir, now: NOW });
      expect(result).toBe('missing');
      expect(existsSync(newsPath)).toBe(false);
      expect(readdirSync(dir)).toEqual([]);
    });

    it('treats an unparseable previous file as missing', async () => {
      writeFileSync(newsPath, '{"v":1,');
      const result = await mod().run({ fetchFn: failNetwork(), dir, now: NOW });
      expect(result).toBe('missing');
      expect(readFileSync(newsPath, 'utf8')).toBe('{"v":1,');
    });
  });
});
