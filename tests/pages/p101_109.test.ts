/**
 * tests/pages/p101_109.test.ts
 *
 * News pages 101-109 (US-04, US-13), task 68 of
 * .kiro/specs/content-pages/tasks.md. The suite stays dormant until
 * src/pages/p101_109.ts exists.
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { loadIfPresent } from '../helpers/when-present.ts';
import { readCell } from '../../src/renderer/grid.ts';
import { wrapHeadline } from '../../src/pages/text.ts';
import type { Grid, TeletextColour, TeletextPage } from '../../src/renderer/types.ts';
import newsRaw from './fixtures/news.json?raw';

// ---------------------------------------------------------------------------
// Local interfaces for the subject
// ---------------------------------------------------------------------------

interface NewsFeed {
  readonly p: number;
  readonly sec: string;
  readonly src: string;
  readonly h: readonly string[];
}

interface NewsFile {
  readonly v: 1;
  readonly updated: string;
  readonly stale: boolean;
  readonly feeds: readonly NewsFeed[];
}

interface PageEnv {
  readonly now: number;
  readonly tzOffsetMin: number;
}

interface NewsExports {
  readonly paginateNews: (headlines: readonly string[]) => string[][][];
  readonly newsSubpageCount: (page: number, news: NewsFile | null) => number;
  readonly nextNewsPage: (page: number, news: NewsFile | null) => number | null;
  readonly renderNews: (
    page: number,
    subpage: number,
    news: NewsFile | null,
    env: PageEnv,
  ) => TeletextPage;
}

const subject = await loadIfPresent<NewsExports>('/src/pages/p101_109.ts');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const NEWS = JSON.parse(newsRaw) as NewsFile; // fixture file, shape fixed by task 5

// Fixture is 2026-11-29T15:30:00Z; "now" is half an hour later, so not stale.
const ENV: PageEnv = { now: Date.parse('2026-11-29T16:00:00Z'), tzOffsetMin: 0 };

/** Text of one grid row; mosaic cells count as a space. */
function rowText(grid: Grid, row: number): string {
  let s = '';
  for (let col = 0; col < 40; col++) {
    const cell = readCell(grid, row, col);
    s += cell.kind === 'text' ? cell.char : ' ';
  }
  return s;
}

function trimmed(grid: Grid, row: number): string {
  return rowText(grid, row).trimEnd();
}

/** Foreground colour of every non-space character in a grid row. */
function textColours(grid: Grid, row: number): Set<TeletextColour> {
  const colours = new Set<TeletextColour>();
  for (let col = 0; col < 40; col++) {
    const cell = readCell(grid, row, col);
    if (cell.kind === 'text' && cell.char !== ' ') {
      colours.add(cell.fg);
    }
  }
  return colours;
}

function feed(p: number, h: readonly string[] = ['One', 'Two']): NewsFeed {
  return { p, sec: `SEC${p}`, src: `Src ${p}`, h };
}

function newsWith(feeds: readonly NewsFeed[], overrides: Partial<NewsFile> = {}): NewsFile {
  return { ...NEWS, feeds, ...overrides };
}

function shortHeadlines(n: number): string[] {
  return Array.from({ length: n }, (_, i) => `Headline ${i + 1}`);
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe.runIf(subject !== null)('p101_109', () => {
  // Non-null here: the suite only runs when the module was found.
  const mod = (): NewsExports => {
    if (subject === null) {
      throw new Error('p101_109 module is missing');
    }
    return subject;
  };
  const render = (
    page: number,
    subpage: number,
    news: NewsFile | null = NEWS,
    env: PageEnv = ENV,
  ): TeletextPage => mod().renderNews(page, subpage, news, env);

  describe('renderNews with the news fixture, page 101 subpage 1', () => {
    it('header reads P101', () => {
      expect(rowText(render(101, 1).grid, 0).slice(0, 4)).toBe('P101');
    });

    it('row 1 holds the title and n/N at columns 20-22', () => {
      const page = render(101, 1);
      const text = rowText(page.grid, 1);
      expect(text.slice(0, 9)).toBe('NEWS  101');
      expect(text.slice(20, 23)).toBe('1/2');
      expect(text.slice(9, 20).trim()).toBe('');
      expect(text.slice(23).trim()).toBe('');
    });

    it('row 1 is Yellow and double-height', () => {
      const page = render(101, 1);
      expect([...textColours(page.grid, 1)]).toEqual(['Yellow']);
      for (const col of [0, 8, 20, 21, 22]) {
        expect(readCell(page.grid, 1, col).attrs.doubleHeight, `col ${col}`).toBe(true);
      }
    });

    it('row 3 is a Red mosaic band of 40 full cells', () => {
      const page = render(101, 1);
      for (let col = 0; col < 40; col++) {
        const cell = readCell(page.grid, 3, col);
        expect(cell.kind).toBe('mosaic');
        expect(cell.kind === 'mosaic' ? cell.sixels : -1).toBe(63);
        expect(cell.fg).toBe('Red');
      }
    });

    it('row 5 is the section name in Cyan', () => {
      const page = render(101, 1);
      expect(trimmed(page.grid, 5)).toBe('WORLD');
      expect([...textColours(page.grid, 5)]).toEqual(['Cyan']);
    });

    it('rows 6-15 carry the first four headlines, wrapped, one blank row between', () => {
      const page = render(101, 1);
      const expected: ReadonlyMap<number, string> = new Map([
        [6, 'Talks resume on regional water deal'],
        [7, 'after two days of delay'],
        [8, ''],
        [9, 'Markets steady as fuel prices ease'],
        [10, ''],
        [11, 'New rail link to open next spring,'],
        [12, 'ministry says'],
        [13, ''],
        [14, 'Storm warning for mountain passes'],
        [15, 'tonight'],
      ]);
      for (const [row, text] of expected) {
        expect(trimmed(page.grid, row), `row ${row}`).toBe(text);
      }
    });

    it('headline rows are White', () => {
      const page = render(101, 1);
      for (const row of [6, 7, 9, 11, 12, 14, 15]) {
        expect([...textColours(page.grid, row)], `row ${row}`).toEqual(['White']);
      }
    });

    it('rows 4 and 16-19 are blank', () => {
      const page = render(101, 1);
      for (const row of [4, 16, 17, 18, 19]) {
        expect(trimmed(page.grid, row), `row ${row}`).toBe('');
      }
    });

    it('row 20 reads Source: <src>   Updated HH:MM in Green', () => {
      const page = render(101, 1);
      expect(trimmed(page.grid, 20)).toBe('Source: World feed   Updated 15:30');
      expect([...textColours(page.grid, 20)]).toEqual(['Green']);
    });

    it('row 20 shows the time in the viewer time zone', () => {
      const page = render(101, 1, NEWS, { ...ENV, tzOffsetMin: 300 });
      expect(trimmed(page.grid, 20)).toBe('Source: World feed   Updated 20:30');
    });

    it('row 21 is Index 100 alone when there is no other news page', () => {
      const page = render(101, 1);
      expect(trimmed(page.grid, 21)).toBe('Index 100');
      expect([...textColours(page.grid, 21)]).toEqual(['Cyan']);
    });

    it('row 21 names the next news page when there is one', () => {
      const page = render(101, 1, newsWith([feed(101), feed(102)]));
      expect(trimmed(page.grid, 21)).toBe('More news on 102   Index 100');
      expect([...textColours(page.grid, 21)]).toEqual(['Cyan']);
    });

    it('every row is 40 columns', () => {
      const page = render(101, 1);
      for (let row = 0; row < 24; row++) {
        expect(rowText(page.grid, row)).toHaveLength(40);
      }
    });
  });

  describe('subpages', () => {
    it('subpage 2 shows the remaining headlines and 2/2', () => {
      const page = render(101, 2);
      expect(rowText(page.grid, 1).slice(20, 23)).toBe('2/2');
      expect(trimmed(page.grid, 6)).toBe('Schools reopen after the winter break');
      expect(trimmed(page.grid, 8)).toBe('River levels fall as the cold spell');
      expect(trimmed(page.grid, 9)).toBe('continues');
    });

    it('subpage 2 does not repeat subpage 1 headlines', () => {
      const page = render(101, 2);
      for (let row = 6; row <= 18; row++) {
        expect(trimmed(page.grid, row)).not.toContain('Talks resume');
      }
    });

    it('a subpage outside 1..N renders subpage 1', () => {
      const first = render(101, 1);
      for (const sub of [0, -1, 3, 99]) {
        const page = render(101, sub);
        for (let row = 1; row < 24; row++) {
          expect(rowText(page.grid, row), `subpage ${sub} row ${row}`).toBe(
            rowText(first.grid, row),
          );
        }
      }
    });
  });

  describe('paginateNews', () => {
    it('gives the subpage counts for 0, 1, 4, 5 and 9 short headlines', () => {
      const counts = new Map<number, number>([
        [0, 1],
        [1, 1],
        [4, 1],
        [5, 2],
        [9, 3],
      ]);
      for (const [n, expected] of counts) {
        expect(Math.max(1, mod().paginateNews(shortHeadlines(n)).length), `${n} headlines`).toBe(
          expected,
        );
      }
    });

    it('newsSubpageCount gives 1, 1, 1, 2, 3 for 0, 1, 4, 5 and 9 short headlines', () => {
      const counts = new Map<number, number>([
        [0, 1],
        [1, 1],
        [4, 1],
        [5, 2],
        [9, 3],
      ]);
      for (const [n, expected] of counts) {
        const news = newsWith([feed(101, shortHeadlines(n))]);
        expect(mod().newsSubpageCount(101, news), `${n} headlines`).toBe(expected);
      }
    });

    it('newsSubpageCount is 2 for the fixture and 1 without a feed', () => {
      expect(mod().newsSubpageCount(101, NEWS)).toBe(2);
      expect(mod().newsSubpageCount(105, NEWS)).toBe(1);
      expect(mod().newsSubpageCount(101, null)).toBe(1);
    });

    it('wraps each headline with wrapHeadline', () => {
      const pages = mod().paginateNews(['Markets steady as fuel prices ease']);
      expect(pages).toEqual([[['Markets steady as fuel prices ease']]]);
    });

    it('starts a new subpage when 4 long headlines would exceed 13 rows', () => {
      // Each headline wraps to 3 lines: three take 3 + 1 + 3 + 1 + 3 = 11
      // rows, a fourth would need 15.
      const long =
        'alpha bravo charlie delta echo foxtrot golf hotel india juliet kilo lima mike november oscar papa quebec';
      expect(wrapHeadline(long)).toHaveLength(3);
      const pages = mod().paginateNews([long, long, long, long]);
      expect(pages).toHaveLength(2);
      expect(pages[0]).toHaveLength(3);
      expect(pages[1]).toHaveLength(1);
    });

    it('keeps at most 4 headlines and 13 rows per subpage, in order, dropping none', () => {
      fc.assert(
        fc.property(fc.array(fc.string(), { maxLength: 40 }), (headlines) => {
          const pages = mod().paginateNews(headlines);
          for (const sub of pages) {
            expect(sub.length).toBeLessThanOrEqual(4);
            const lines = sub.reduce((sum, h) => sum + h.length, 0);
            const rows = lines + Math.max(0, sub.length - 1);
            expect(rows).toBeLessThanOrEqual(13);
          }
          const flat = pages.flat();
          expect(flat).toEqual(headlines.map((h) => wrapHeadline(h)));
        }),
        { numRuns: 200 },
      );
    });
  });

  describe('nextNewsPage', () => {
    const three = newsWith([feed(101), feed(103), feed(109)]);

    it('goes to the next page that has a feed', () => {
      expect(mod().nextNewsPage(101, three)).toBe(103);
      expect(mod().nextNewsPage(103, three)).toBe(109);
    });

    it('skips pages without a feed', () => {
      expect(mod().nextNewsPage(105, three)).toBe(109);
    });

    it('wraps 109 to 101', () => {
      expect(mod().nextNewsPage(109, three)).toBe(101);
    });

    it('is null when no other page has a feed', () => {
      expect(mod().nextNewsPage(101, NEWS)).toBeNull();
    });

    it('is null when news is null', () => {
      expect(mod().nextNewsPage(101, null)).toBeNull();
    });
  });

  describe('stale data', () => {
    it('shows the stale line in Red on row 19', () => {
      const page = render(101, 1, newsWith(NEWS.feeds, { stale: true }));
      expect(trimmed(page.grid, 19)).toBe('Feed down - data from 15:30');
      expect([...textColours(page.grid, 19)]).toEqual(['Red']);
    });

    it('shows the stale line when the file is older than 6 hours', () => {
      const late: PageEnv = { now: Date.parse('2026-11-29T22:00:00Z'), tzOffsetMin: 0 };
      const page = render(101, 1, NEWS, late);
      expect(trimmed(page.grid, 19)).toBe('Feed down - data from 15:30');
    });

    it('leaves row 19 blank for fresh data', () => {
      expect(trimmed(render(101, 1).grid, 19)).toBe('');
    });
  });

  describe('offline layout', () => {
    it('a page without a feed renders NO SIGNAL with header P<n>', () => {
      const page = render(102, 1);
      expect(rowText(page.grid, 0).slice(0, 4)).toBe('P102');
      expect(rowText(page.grid, 1).slice(0, 9)).toBe('NEWS  102');
      expect(trimmed(page.grid, 5)).toBe('NO SIGNAL');
      expect([...textColours(page.grid, 5)]).toEqual(['Red']);
    });

    it('news === null renders NO SIGNAL with header P<n>', () => {
      const page = render(101, 1, null);
      expect(rowText(page.grid, 0).slice(0, 4)).toBe('P101');
      expect(trimmed(page.grid, 5)).toBe('NO SIGNAL');
    });

    it('offline green link points at page + 1, and 109 at 101', () => {
      expect(rowText(render(102, 1).grid, 23).slice(10, 20)).toBe(' 103Next  ');
      expect(rowText(render(109, 1, null).grid, 23).slice(10, 20)).toBe(' 101Next  ');
    });
  });

  describe('Fastext', () => {
    it('red 100, yellow 400, cyan 500, and no green when there is no next page', () => {
      const page = render(101, 1);
      const bar = rowText(page.grid, 23);
      expect(bar.slice(0, 10)).toBe(' 100Index ');
      expect(bar.slice(10, 20).trim()).toBe('');
      expect(bar.slice(20, 30)).toBe(' 400Wthr  ');
      expect(bar.slice(30, 40)).toBe(' 500Rates ');
      expect(readCell(page.grid, 23, 0).fg).toBe('Red');
      expect(readCell(page.grid, 23, 20).fg).toBe('Yellow');
      expect(readCell(page.grid, 23, 30).fg).toBe('Cyan');
    });

    it('green points at the next news page', () => {
      const page = render(101, 1, newsWith([feed(101), feed(102)]));
      expect(rowText(page.grid, 23).slice(10, 20)).toBe(' 102Next  ');
      expect(readCell(page.grid, 23, 10).fg).toBe('Green');
    });
  });

  describe('properties', () => {
    const feedArb = fc.record({
      p: fc.integer({ min: 101, max: 109 }),
      sec: fc.string({ maxLength: 20 }),
      src: fc.string({ maxLength: 20 }),
      h: fc.array(fc.string({ maxLength: 120 }), { maxLength: 20 }),
    });
    const newsArb = fc.record({
      v: fc.constant(1 as const),
      updated: fc.constant('2026-11-29T15:30:00Z'),
      stale: fc.boolean(),
      feeds: fc.array(feedArb, { maxLength: 4 }),
    });

    it('renderNews never throws and prints only printable ASCII', () => {
      fc.assert(
        fc.property(
          newsArb,
          fc.integer({ min: 101, max: 109 }),
          fc.integer({ min: -1, max: 6 }),
          (news, page, sub) => {
            const out = render(page, sub, news);
            for (let row = 1; row < 24; row++) {
              const text = rowText(out.grid, row);
              expect(text).toHaveLength(40);
              expect(text).toMatch(/^[\x20-\x7E]*$/);
            }
          },
        ),
        { numRuns: 200 },
      );
    });
  });
});
