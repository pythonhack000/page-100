/**
 * tests/pages/registry.test.ts
 *
 * Page registry (US-02, US-01), task 38 of
 * .kiro/specs/content-pages/tasks.md. The suite stays dormant until
 * src/pages/registry.ts exists.
 */

import { describe, it, expect } from 'vitest';
import { loadIfPresent } from '../helpers/when-present.ts';
import { readCell } from '../../src/renderer/grid.ts';
import type { Grid, TeletextPage } from '../../src/renderer/types.ts';
import weightsRaw from './fixtures/weights.json?raw';
import newsRaw from './fixtures/news.json?raw';
import weatherRaw from './fixtures/weather.json?raw';
import ratesRaw from './fixtures/rates.json?raw';

// ---------------------------------------------------------------------------
// Local interfaces for the subject
// ---------------------------------------------------------------------------

interface WeatherFileShape {
  readonly v: 1;
  readonly updated: string;
  readonly stale: boolean;
  readonly d: string;
  readonly cities: readonly (readonly [
    string,
    number,
    number,
    number,
    number,
    readonly (readonly [number, number, number])[],
  ])[];
}

interface WeightsFile {
  readonly v: 1;
  readonly updated: string;
  readonly stale: boolean;
  readonly files: readonly (readonly [string, string, number])[];
  readonly total: number;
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

interface RatesFileShape {
  readonly v: 1;
  readonly updated: string;
  readonly stale: boolean;
  readonly t: number;
  readonly r: Readonly<Record<string, number>>;
  readonly prev?: Readonly<Record<string, number>>;
}

interface SiteData {
  readonly news: NewsFileShape | null;
  readonly weather: WeatherFileShape | null;
  readonly rates: RatesFileShape | null;
  readonly weights: WeightsFile | null;
}

interface PageEnv {
  readonly now: number;
  readonly tzOffsetMin: number;
}

interface SiteContext {
  readonly data: () => SiteData;
  readonly city: () => number;
  readonly env: () => PageEnv;
  readonly session: () => { firstVisit: string; pagesViewed: number };
  readonly dial: () => { step: number; blocked: boolean };
}

interface PageModuleShape {
  readonly pageNumber: number;
  readonly subpageCount: number;
  readonly load: (subpage: number, requested?: number) => TeletextPage;
}

interface RegistryExports {
  readonly buildModules: (ctx: SiteContext) => PageModuleShape[];
}

const subject = await loadIfPresent<RegistryExports>('/src/pages/registry.ts');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const WEIGHTS = JSON.parse(weightsRaw) as WeightsFile; // fixture file, shape fixed by task 4

const NEWS = JSON.parse(newsRaw) as NewsFileShape; // fixture file, shape fixed by task 5

const WEATHER = JSON.parse(weatherRaw) as WeatherFileShape; // fixture file, shape fixed by task 6

const RATES = JSON.parse(ratesRaw) as RatesFileShape; // fixture file, shape fixed by the rates fixture task

const NULL_DATA: SiteData = { news: null, weather: null, rates: null, weights: null };

/** Text of one grid row; mosaic cells count as a space. */
function rowText(grid: Grid, row: number): string {
  let s = '';
  for (let col = 0; col < 40; col++) {
    const cell = readCell(grid, row, col);
    s += cell.kind === 'text' ? cell.char : ' ';
  }
  return s;
}

interface FakeCtx {
  readonly ctx: SiteContext;
  readonly set: (data: SiteData) => void;
  readonly setCity: (index: number) => void;
  readonly setSession: (firstVisit: string, pagesViewed: number) => void;
  readonly setDial: (step: number, blocked: boolean) => void;
}

/** A context whose getters read mutable values, like the real one in main.ts. */
function makeCtx(): FakeCtx {
  let data: SiteData = NULL_DATA;
  let city = 0;
  let session = { firstVisit: '14:02', pagesViewed: 1 };
  let dial = { step: 0, blocked: false };
  return {
    ctx: {
      data: () => data,
      city: () => city,
      env: () => ({ now: Date.UTC(2026, 10, 29, 12, 0, 0), tzOffsetMin: 300 }),
      session: () => session,
      dial: () => dial,
    },
    set: (d) => {
      data = d;
    },
    setCity: (index) => {
      city = index;
    },
    setSession: (firstVisit, pagesViewed) => {
      session = { firstVisit, pagesViewed };
    },
    setDial: (step, blocked) => {
      dial = { step, blocked };
    },
  };
}

/** Expected Fastext bar (row 23 slots) with all four slots given as 10-char strings. */
function slots(bar: string): [string, string, string, string] {
  return [bar.slice(0, 10), bar.slice(10, 20), bar.slice(20, 30), bar.slice(30, 40)];
}

const NEWS_PAGES = [101, 102, 103, 104, 105, 106, 107, 108, 109];
const OFFLINE_PAGES = [...NEWS_PAGES, 400, 401, 500];

const FIRST_HEADLINE = 'Talks resume on regional water deal';

/**
 * Probe: does 101 already render a headline from the news fixture? The news
 * tests below stay dormant until task 71 wires renderNews into the registry.
 */
const newsWired = ((): boolean => {
  if (subject === null) {
    return false;
  }
  const fake = makeCtx();
  fake.set({ ...NULL_DATA, news: NEWS });
  const mod = subject.buildModules(fake.ctx).find((m) => m.pageNumber === 101);
  return mod !== undefined && rowText(mod.load(1).grid, 6).includes(FIRST_HEADLINE);
})();

/**
 * Probe: does 400 already render the `NOW` row from the weather fixture? The
 * weather tests below stay dormant until task 81 swaps in the real modules.
 */
const weatherWired = ((): boolean => {
  if (subject === null) {
    return false;
  }
  const fake = makeCtx();
  fake.set({ ...NULL_DATA, weather: WEATHER });
  const mod = subject.buildModules(fake.ctx).find((m) => m.pageNumber === 400);
  return mod !== undefined && rowText(mod.load(1).grid, 5).includes('NOW');
})();

/**
 * Probe: does 500 already render the USD row from the rates fixture? The
 * rates test below stays dormant until task 85 swaps in renderRates.
 */
const ratesWired = ((): boolean => {
  if (subject === null) {
    return false;
  }
  const fake = makeCtx();
  fake.set({ ...NULL_DATA, rates: RATES });
  const mod = subject.buildModules(fake.ctx).find((m) => m.pageNumber === 500);
  return mod !== undefined && rowText(mod.load(1).grid, 7).includes('10.94');
})();

/**
 * Probe: does buildModules already register page 100? The index tests below
 * stay dormant until task 89 adds the 100 module.
 */
const indexWired = ((): boolean => {
  if (subject === null) {
    return false;
  }
  return subject.buildModules(makeCtx().ctx).some((m) => m.pageNumber === 100);
})();

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe.runIf(subject !== null)('buildModules', () => {
  const build = (ctx: SiteContext): PageModuleShape[] => {
    if (subject === null) {
      throw new Error('registry module is missing');
    }
    return subject.buildModules(ctx);
  };

  const find = (modules: readonly PageModuleShape[], n: number): PageModuleShape => {
    const found = modules.find((m) => m.pageNumber === n);
    if (found === undefined) {
      throw new Error(`page ${n} is not registered`);
    }
    return found;
  };

  it('registers 101-109, 400, 401, 500, 777, 888 and 999', () => {
    const numbers = build(makeCtx().ctx).map((m) => m.pageNumber);
    for (const n of [...OFFLINE_PAGES, 777, 888, 999]) {
      expect(numbers).toContain(n);
    }
  });

  it('does not register the not-found sentinel', () => {
    const numbers = build(makeCtx().ctx).map((m) => m.pageNumber);
    expect(numbers).not.toContain(0);
  });

  it('registers each page number once', () => {
    const numbers = build(makeCtx().ctx).map((m) => m.pageNumber);
    expect(new Set(numbers).size).toBe(numbers.length);
  });

  it('every module has a subpage count of at least 1', () => {
    for (const m of build(makeCtx().ctx)) {
      expect(m.subpageCount).toBeGreaterThanOrEqual(1);
    }
  });

  describe('with all data null', () => {
    for (const n of OFFLINE_PAGES) {
      it(`${n} renders NO SIGNAL on row 5 with header P${n}`, () => {
        const page = find(build(makeCtx().ctx), n).load(1);
        expect(rowText(page.grid, 0).slice(0, 4)).toBe(`P${n}`);
        expect(rowText(page.grid, 5).trim()).toBe('NO SIGNAL');
        expect(readCell(page.grid, 5, 0).fg).toBe('Red');
      });
    }

    for (const n of NEWS_PAGES) {
      it(`${n} links red 100, green next page, yellow 400, cyan 500`, () => {
        const next = n < 109 ? n + 1 : 101;
        const page = find(build(makeCtx().ctx), n).load(1);
        expect(slots(rowText(page.grid, 23))).toEqual([
          ' 100Index ',
          ` ${next}Next  `,
          ' 400Wthr  ',
          ' 500Rates ',
        ]);
      });
    }

    it('400 links red 100, green 401, yellow 500, cyan 888', () => {
      const page = find(build(makeCtx().ctx), 400).load(1);
      expect(slots(rowText(page.grid, 23))).toEqual([
        ' 100Index ',
        ' 401City  ',
        ' 500Rates ',
        ' 888About ',
      ]);
    });

    it('401 links red 100, green 400, yellow 500, cyan 888', () => {
      const page = find(build(makeCtx().ctx), 401).load(1);
      expect(slots(rowText(page.grid, 23))).toEqual([
        ' 100Index ',
        ' 400Wthr  ',
        ' 500Rates ',
        ' 888About ',
      ]);
    });

    it('500 links red 100, green 101, yellow 400, cyan 888', () => {
      const page = find(build(makeCtx().ctx), 500).load(1);
      expect(slots(rowText(page.grid, 23))).toEqual([
        ' 100Index ',
        ' 101News  ',
        ' 400Wthr  ',
        ' 888About ',
      ]);
    });

    it('888 shows no signal on rows 11-15', () => {
      const page = find(build(makeCtx().ctx), 888).load(1);
      for (let row = 11; row <= 15; row++) {
        expect(rowText(page.grid, row).trim()).toBe('no signal');
      }
    });
  });

  describe('getters are read on every load call', () => {
    it('888 changes when ctx.data() changes', () => {
      const fake = makeCtx();
      const mod = find(build(fake.ctx), 888);
      const before = rowText(mod.load(1).grid, 11);
      expect(before.trim()).toBe('no signal');

      fake.set({ ...NULL_DATA, weights: WEIGHTS });
      const after = rowText(mod.load(1).grid, 11);
      expect(after).not.toBe(before);
      expect(after.startsWith('100  index')).toBe(true);
    });

    it('888 goes back to no signal when the data goes back to null', () => {
      const fake = makeCtx();
      const mod = find(build(fake.ctx), 888);
      fake.set({ ...NULL_DATA, weights: WEIGHTS });
      fake.set(NULL_DATA);
      expect(rowText(mod.load(1).grid, 11).trim()).toBe('no signal');
    });

    it('777 changes when ctx.dial() changes', () => {
      const fake = makeCtx();
      const mod = find(build(fake.ctx), 777);
      expect(rowText(mod.load(1).grid, 6).trimEnd()).toBe('DIALLING THE STATION');

      fake.setDial(2, false);
      expect(rowText(mod.load(1).grid, 6).trimEnd()).toBe('DIALLING THE STATION..');

      fake.setDial(3, true);
      expect(rowText(mod.load(1).grid, 8).trimEnd()).toBe('Tab blocked. Open this address:');
    });

    it('999 changes when ctx.session() changes', () => {
      const fake = makeCtx();
      const mod = find(build(fake.ctx), 999);
      expect(rowText(mod.load(1).grid, 5).trimEnd()).toBe('YOU FIRST TUNED IN AT 14:02.');
      expect(rowText(mod.load(1).grid, 6).trimEnd()).toBe('YOU HAVE TURNED 1 PAGE TONIGHT.');

      fake.setSession('09:15', 23);
      expect(rowText(mod.load(1).grid, 5).trimEnd()).toBe('YOU FIRST TUNED IN AT 09:15.');
      expect(rowText(mod.load(1).grid, 6).trimEnd()).toBe('YOU HAVE TURNED 23 PAGES TONIGHT.');
    });
  });

  describe.runIf(newsWired)('news pages with data (US-04)', () => {
    const news101 = (data: SiteData): PageModuleShape => {
      const fake = makeCtx();
      fake.set(data);
      return find(build(fake.ctx), 101);
    };

    it('101 shows NEWS  101 and the first fixture headline', () => {
      const page = news101({ ...NULL_DATA, news: NEWS }).load(1);
      expect(rowText(page.grid, 0).slice(0, 4)).toBe('P101');
      expect(rowText(page.grid, 1)).toContain('NEWS  101');
      expect(rowText(page.grid, 6)).toContain(FIRST_HEADLINE);
    });

    it('subpageCount follows the data', () => {
      const fake = makeCtx();
      const mod = find(build(fake.ctx), 101);
      expect(mod.subpageCount).toBe(1);

      fake.set({ ...NULL_DATA, news: NEWS });
      expect(mod.subpageCount).toBe(2);

      const [feed] = NEWS.feeds;
      if (feed === undefined) {
        throw new Error('news fixture has no feed');
      }
      fake.set({
        ...NULL_DATA,
        news: { ...NEWS, feeds: [{ ...feed, h: feed.h.slice(0, 2) }] },
      });
      expect(mod.subpageCount).toBe(1);

      fake.set(NULL_DATA);
      expect(mod.subpageCount).toBe(1);
    });

    it('subpage 2 shows a headline that is not on subpage 1', () => {
      const mod = news101({ ...NULL_DATA, news: NEWS });
      const second = mod.load(2);
      expect(rowText(second.grid, 1)).toContain('2/2');
      expect(rowText(second.grid, 6)).not.toContain(FIRST_HEADLINE);
      expect(rowText(second.grid, 6)).toContain('Schools reopen after the winter break');
    });
  });

  describe.runIf(weatherWired)('weather and city pages with data (US-05, US-06)', () => {
    const withWeather = (): FakeCtx => {
      const fake = makeCtx();
      fake.set({ ...NULL_DATA, weather: WEATHER });
      return fake;
    };

    it('400 shows NOW and the temperature of city 0', () => {
      const page = find(build(withWeather().ctx), 400).load(1);
      expect(rowText(page.grid, 0).slice(0, 4)).toBe('P400');
      expect(rowText(page.grid, 5)).toContain('NOW');
      expect(rowText(page.grid, 5)).toContain('+7C');
    });

    it('400 shows the temperature of ctx.city()', () => {
      const fake = withWeather();
      fake.setCity(4); // Khorog, -2
      const page = find(build(fake.ctx), 400).load(1);
      expect(rowText(page.grid, 1)).toContain('KHOROG');
      expect(rowText(page.grid, 5)).toContain('NOW');
      expect(rowText(page.grid, 5)).toContain('-2C');
    });

    it('401 lists the cities from the fixture', () => {
      const page = find(build(withWeather().ctx), 401).load(1);
      expect(rowText(page.grid, 1)).toContain('CITY  401');
      expect(rowText(page.grid, 7)).toContain('Dushanbe');
      expect(rowText(page.grid, 8)).toContain('Khujand');
      expect(rowText(page.grid, 15)).toContain('Istanbul');
    });

    it('401 marks the city from ctx.city()', () => {
      const fake = withWeather();
      fake.setCity(2);
      const page = find(build(fake.ctx), 401).load(1);
      expect(rowText(page.grid, 9)).toContain('* 3  Bokhtar');
      expect(rowText(page.grid, 7).startsWith('*')).toBe(false);
    });

    it('changing ctx.city() changes 400 on the next load', () => {
      const fake = withWeather();
      const mod = find(build(fake.ctx), 400);
      const before = mod.load(1);
      expect(rowText(before.grid, 1)).toContain('DUSHANBE');
      expect(rowText(before.grid, 5)).toContain('+7C');

      fake.setCity(2); // Bokhtar, +10
      const after = mod.load(1);
      expect(rowText(after.grid, 1)).toContain('BOKHTAR');
      expect(rowText(after.grid, 5)).toContain('+10C');
      expect(rowText(after.grid, 5)).not.toBe(rowText(before.grid, 5));
    });

    it('400 and 401 go back to NO SIGNAL when the data goes back to null', () => {
      const fake = withWeather();
      const modules = build(fake.ctx);
      fake.set(NULL_DATA);
      expect(rowText(find(modules, 400).load(1).grid, 5).trim()).toBe('NO SIGNAL');
      expect(rowText(find(modules, 401).load(1).grid, 5).trim()).toBe('NO SIGNAL');
    });
  });

  describe.runIf(ratesWired)('rates page with data (US-07)', () => {
    it('500 shows the USD row with 10.94', () => {
      const fake = makeCtx();
      fake.set({ ...NULL_DATA, rates: RATES });
      const page = find(build(fake.ctx), 500).load(1);
      expect(rowText(page.grid, 0).slice(0, 4)).toBe('P500');
      expect(rowText(page.grid, 1)).toContain('RATES  500');
      expect(rowText(page.grid, 7)).toContain('USD');
      expect(rowText(page.grid, 7)).toContain('10.94');
    });
  });

  describe.runIf(indexWired)('index page 100 (US-03)', () => {
    it('registers 100 once', () => {
      const numbers = build(makeCtx().ctx).map((m) => m.pageNumber);
      expect(numbers.filter((n) => n === 100)).toHaveLength(1);
    });

    it('100 renders with header P100 and one subpage', () => {
      const mod = find(build(makeCtx().ctx), 100);
      expect(mod.subpageCount).toBe(1);
      expect(rowText(mod.load(1).grid, 0).slice(0, 4)).toBe('P100');
    });

    it('row 5 changes when ctx.data().weather changes', () => {
      const fake = makeCtx();
      const mod = find(build(fake.ctx), 100);
      const before = rowText(mod.load(1).grid, 5);
      expect(before).toContain('TODAY');
      expect(before).toContain('no signal');

      fake.set({ ...NULL_DATA, weather: WEATHER });
      const after = rowText(mod.load(1).grid, 5);
      expect(after).not.toBe(before);
      expect(after).toContain('+7C');
      expect(after).not.toContain('no signal');

      fake.set(NULL_DATA);
      expect(rowText(mod.load(1).grid, 5)).toBe(before);
    });
  });

  describe('777 and 999 stay out of the Fastext bar', () => {
    it('no registered page links to 777 or 999', () => {
      const fake = makeCtx();
      fake.set({ ...NULL_DATA, weights: WEIGHTS });
      for (const m of build(fake.ctx)) {
        const bar = slots(rowText(m.load(1).grid, 23));
        for (const slot of bar) {
          expect(slot.slice(0, 4)).not.toBe(' 777');
          expect(slot.slice(0, 4)).not.toBe(' 999');
        }
      }
    });
  });
});
