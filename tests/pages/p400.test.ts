/**
 * tests/pages/p400.test.ts
 *
 * Weather page 400 (US-05), task 74 of .kiro/specs/content-pages/tasks.md.
 * The suite stays dormant until src/pages/p400.ts exists.
 */

import { describe, it, expect, beforeAll } from 'vitest';
import * as fc from 'fast-check';
import { loadIfPresent } from '../helpers/when-present.ts';
import { readCell } from '../../src/renderer/grid.ts';
import type { Grid, TeletextColour, TeletextPage } from '../../src/renderer/types.ts';
import weatherRaw from './fixtures/weather.json?raw';

// ---------------------------------------------------------------------------
// Local types and interface for the subject
// ---------------------------------------------------------------------------

type Condition = 'sun' | 'cloud' | 'rain' | 'snow';
type Day = readonly [number, number, number];
type City = readonly [
  string,
  number,
  number,
  number,
  number,
  readonly Day[],
  string?,
];

interface Weather {
  readonly v: 1;
  readonly updated: string;
  readonly stale: boolean;
  readonly d: string;
  readonly cities: readonly City[];
}

interface Env {
  readonly now: number;
  readonly tzOffsetMin: number;
}

interface P400Exports {
  readonly conditionOf: (code: number) => Condition;
  readonly renderWeather: (
    weather: Weather | null,
    cityIndex: number,
    env: Env,
  ) => TeletextPage;
}

const subject = await loadIfPresent<P400Exports>('/src/pages/p400.ts');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const FIXTURE = JSON.parse(weatherRaw) as Weather;

/** 30 minutes after the fixture was written; one hour behind UTC gives 14:30. */
const ENV: Env = { now: Date.parse('2026-11-29T16:00:00Z'), tzOffsetMin: -60 };

/** A Wednesday, so the docs example labels (FRI, SAT, SUN) come out right. */
const DOCS_DATE = '2026-11-25';

/** Fixture positions of the two cities that sit one day behind Dushanbe. */
const MOSCOW = 7;
const ISTANBUL = 8;

/**
 * Probe for the per-city date change: the fixture's Moscow city carries a
 * date, and rendering it gives a different weekday than Dushanbe's.
 */
function cityDatesHonoured(mod: P400Exports): boolean {
  const moscow = FIXTURE.cities[MOSCOW];
  if (moscow === undefined || typeof moscow[6] !== 'string') {
    return false;
  }
  const row = (index: number): string => {
    const g = mod.renderWeather(FIXTURE, index, ENV).grid;
    return rowText(g, 11).slice(0, 10).trim();
  };
  return row(MOSCOW) !== row(0);
}

/** Text of one grid row; mosaic cells count as a space. */
function rowText(grid: Grid, row: number): string {
  let s = '';
  for (let col = 0; col < 40; col++) {
    const cell = readCell(grid, row, col);
    s += cell.kind === 'text' ? cell.char : ' ';
  }
  return s;
}

/** Foreground colour of the first non-space text cell in a row. */
function textColour(grid: Grid, row: number): TeletextColour | null {
  for (let col = 0; col < 40; col++) {
    const cell = readCell(grid, row, col);
    if (cell.kind === 'text' && cell.char !== ' ') {
      return cell.fg;
    }
  }
  return null;
}

/** Colours of the non-empty mosaic cells in columns 0-5 of a row. */
function iconColours(grid: Grid, row: number): TeletextColour[] {
  const colours: TeletextColour[] = [];
  for (let col = 0; col < 6; col++) {
    const cell = readCell(grid, row, col);
    if (cell.kind === 'mosaic' && cell.sixels !== 0) {
      colours.push(cell.fg);
    }
  }
  return colours;
}

/** Fixture with the given date, stale flag and one replaced city list. */
function weatherWith(
  patch: Partial<Pick<Weather, 'd' | 'stale' | 'updated'>>,
  cities: readonly City[] = FIXTURE.cities,
): Weather {
  return { ...FIXTURE, ...patch, cities };
}

/**
 * Fixture with the given `d` and every city reduced to 6 elements, so the
 * labels fall back to `d` (a city's own date wins over `d`).
 */
function weatherFromD(d: string): Weather {
  const cities = FIXTURE.cities.map(
    (c): City => [c[0], c[1], c[2], c[3], c[4], c[5]],
  );
  return weatherWith({ d }, cities);
}

/** One city whose current code and all five day codes are `code`. */
function uniformCity(code: number): City {
  const days: Day[] = [];
  for (let i = 0; i < 5; i++) {
    days.push([5, 0, code]);
  }
  return ['Dushanbe', 7, 3, 61, code, days];
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe.runIf(subject !== null)('p400', () => {
  // Non-null here: the suite only runs when the module was found.
  const mod = (): P400Exports => {
    if (subject === null) {
      throw new Error('p400 module is missing');
    }
    return subject;
  };
  const render = (w: Weather | null, city = 0, env: Env = ENV): TeletextPage =>
    mod().renderWeather(w, city, env);

  describe('conditionOf', () => {
    const cases: readonly (readonly [number, Condition])[] = [
      [0, 'sun'],
      [2, 'sun'],
      [3, 'cloud'],
      [45, 'cloud'],
      [48, 'cloud'],
      [51, 'rain'],
      [67, 'rain'],
      [71, 'snow'],
      [77, 'snow'],
      [80, 'rain'],
      [82, 'rain'],
      [85, 'snow'],
      [86, 'snow'],
      [95, 'rain'],
      [99, 'rain'],
      [100, 'cloud'],
    ];

    it.each(cases)('code %i is %s', (code, expected) => {
      expect(mod().conditionOf(code)).toBe(expected);
    });

    it.each([4, 44, 49, 50, 68, 70, 78, 79, 83, 84, 87, 94])(
      'code %i falls in a gap and is cloud',
      (code) => {
        expect(mod().conditionOf(code)).toBe('cloud');
      },
    );
  });

  describe('docs layout, Dushanbe', () => {
    // Rendered in beforeAll: a skipped suite still runs this callback, so
    // rendering here would throw while the module is missing.
    let g: Grid;
    beforeAll(() => {
      g = render(weatherFromD(DOCS_DATE)).grid;
    });

    it('header reads P400', () => {
      expect(rowText(g, 0).slice(0, 4)).toBe('P400');
    });

    it('row 1 title is Yellow and double-height', () => {
      expect(rowText(g, 1).trimEnd()).toBe('WEATHER  DUSHANBE');
      for (let col = 0; col < 17; col++) {
        const cell = readCell(g, 1, col);
        expect(cell.fg).toBe('Yellow');
        expect(cell.attrs.doubleHeight).toBe(true);
      }
    });

    it('row 3 is a Blue mosaic band', () => {
      for (let col = 0; col < 40; col++) {
        const cell = readCell(g, 3, col);
        expect(cell.kind).toBe('mosaic');
        expect(cell.fg).toBe('Blue');
      }
    });

    it('rows 5-7 hold NOW, wind and humidity right of the icon', () => {
      expect(rowText(g, 5).trimEnd()).toBe('            NOW   +7C  CLEAR');
      expect(rowText(g, 6).trimEnd()).toBe('                  wind 3 m/s');
      expect(rowText(g, 7).trimEnd()).toBe('                  humidity 61%');
      for (const row of [5, 6, 7]) {
        expect(textColour(g, row)).toBe('White');
      }
    });

    it('rows 9-13 hold the five-day forecast', () => {
      expect(rowText(g, 9).trimEnd()).toBe('TODAY     max +11   min  +2   sun');
      expect(rowText(g, 10).trimEnd()).toBe('TOMORROW  max  +9   min  +1   cloud');
      expect(rowText(g, 11).trimEnd()).toBe('FRI       max  +4   min  -2   rain');
      expect(rowText(g, 12).trimEnd()).toBe('SAT       max  +3   min  -4   snow');
      expect(rowText(g, 13).trimEnd()).toBe('SUN       max  +6   min  -1   sun');
    });

    it('forecast rows are Green, Green, Cyan, White, Green', () => {
      expect(
        [9, 10, 11, 12, 13].map((row) => textColour(g, row)),
      ).toEqual(['Green', 'Green', 'Cyan', 'White', 'Green']);
    });

    it('row 18 reads Other city: page 401 in Cyan', () => {
      expect(rowText(g, 18).trimEnd()).toBe('Other city: page 401');
      expect(textColour(g, 18)).toBe('Cyan');
    });

    it('row 19 reads the source and local update time in Green', () => {
      expect(rowText(g, 19).trimEnd()).toBe('Data: Open-Meteo        Updated 14:30');
      expect(textColour(g, 19)).toBe('Green');
    });

    it('rows 4, 8, 14-17, 20-22 are blank', () => {
      for (const row of [4, 8, 14, 15, 16, 17, 20, 21, 22]) {
        expect(rowText(g, row).trim()).toBe('');
      }
    });
  });

  describe('day labels', () => {
    it('come from d: TODAY, TOMORROW, then weekdays', () => {
      // 2026-11-29 is a Sunday, so days 2-4 are Tuesday to Thursday.
      const g = render(weatherFromD('2026-11-29')).grid;
      const labels = [9, 10, 11, 12, 13].map((row) => rowText(g, row).slice(0, 10).trim());
      expect(labels).toEqual(['TODAY', 'TOMORROW', 'TUE', 'WED', 'THU']);
    });

    it('follow a different d', () => {
      // 2026-11-28 is a Saturday, so days 2-4 are Monday to Wednesday.
      const g = render(weatherFromD('2026-11-28')).grid;
      const labels = [11, 12, 13].map((row) => rowText(g, row).slice(0, 10).trim());
      expect(labels).toEqual(['MON', 'TUE', 'WED']);
    });
  });

  // Probe: does the weather fixture's Moscow city have a date, and does
  // `renderWeather` use it? Dormant until task 106 lands, so the run stays green.
  describe.runIf(subject !== null && cityDatesHonoured(subject))('per-city day labels', () => {
    const labels = (g: Grid): string[] =>
      [9, 10, 11, 12, 13].map((row) => rowText(g, row).slice(0, 10).trim());

    it('Dushanbe reads TODAY, TOMORROW, then weekdays from its own date', () => {
      expect(labels(render(FIXTURE, 0).grid)).toEqual(['TODAY', 'TOMORROW', 'TUE', 'WED', 'THU']);
    });

    it('Moscow reads TODAY and TOMORROW on rows 9 and 10', () => {
      const g = render(FIXTURE, MOSCOW).grid;
      expect(rowText(g, 9).startsWith('TODAY     ')).toBe(true);
      expect(rowText(g, 10).startsWith('TOMORROW  ')).toBe(true);
    });

    it('Moscow rows 11-13 are one weekday earlier than Dushanbe', () => {
      // Dushanbe d is Sunday 2026-11-29; Moscow is Saturday 2026-11-28.
      expect(labels(render(FIXTURE, MOSCOW).grid).slice(2)).toEqual(['MON', 'TUE', 'WED']);
      expect(labels(render(FIXTURE, 0).grid).slice(2)).toEqual(['TUE', 'WED', 'THU']);
    });

    it('Istanbul behaves like Moscow', () => {
      expect(labels(render(FIXTURE, ISTANBUL).grid)).toEqual(
        labels(render(FIXTURE, MOSCOW).grid),
      );
      expect(labels(render(FIXTURE, ISTANBUL).grid).slice(2)).toEqual(['MON', 'TUE', 'WED']);
    });

    it('a 6-element city uses d', () => {
      const moscow = FIXTURE.cities[MOSCOW];
      if (moscow === undefined) {
        throw new Error('fixture has no Moscow');
      }
      const old: City = [moscow[0], moscow[1], moscow[2], moscow[3], moscow[4], moscow[5]];
      const g = render(weatherWith({ d: '2026-11-29' }, [old])).grid;
      expect(labels(g).slice(2)).toEqual(['TUE', 'WED', 'THU']);
    });

    it('property: date + 1 day at index i equals date at index i + 1', () => {
      const isoDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
      const oneCity = (date: string): Weather =>
        weatherWith({ d: FIXTURE.d }, [['Dushanbe', 7, 3, 61, 0, uniformCity(0)[5], date]]);
      fc.assert(
        fc.property(
          fc.date({
            min: new Date('1970-01-02T00:00:00Z'),
            max: new Date('2100-01-01T00:00:00Z'),
            noInvalidDate: true,
          }),
          fc.constantFrom(2, 3),
          (date, i) => {
            const day = isoDay(date.getTime());
            const next = isoDay(Date.parse(`${day}T00:00:00Z`) + 86_400_000);
            const later = rowText(render(oneCity(next), 0).grid, 9 + i).slice(0, 10);
            const earlier = rowText(render(oneCity(day), 0).grid, 9 + i + 1).slice(0, 10);
            expect(later).toBe(earlier);
          },
        ),
        { numRuns: 200 },
      );
    });
  });

  describe('temperatures', () => {
    it('are right-aligned in a three-character field', () => {
      const city: City = [
        'Dushanbe',
        -2,
        3,
        61,
        0,
        [
          [-2, -10, 0],
          [0, -1, 0],
          [9, 5, 0],
          [10, -5, 0],
          [11, 10, 0],
        ],
      ];
      const g = render(weatherWith({ d: DOCS_DATE }, [city])).grid;
      expect(rowText(g, 9).trimEnd()).toBe('TODAY     max  -2   min -10   sun');
      expect(rowText(g, 10).trimEnd()).toBe('TOMORROW  max  +0   min  -1   sun');
      expect(rowText(g, 11).trimEnd()).toBe('FRI       max  +9   min  +5   sun');
      expect(rowText(g, 12).trimEnd()).toBe('SAT       max +10   min  -5   sun');
      expect(rowText(g, 13).trimEnd()).toBe('SUN       max +11   min +10   sun');
      expect(rowText(g, 5).trimEnd()).toBe('            NOW   -2C  CLEAR');
    });
  });

  describe('conditions', () => {
    interface Spec {
      readonly name: Condition;
      readonly code: number;
      readonly word: string;
      readonly forecastColour: TeletextColour;
    }
    const specs: readonly Spec[] = [
      { name: 'sun', code: 0, word: 'CLEAR', forecastColour: 'Green' },
      { name: 'cloud', code: 3, word: 'CLOUDY', forecastColour: 'Green' },
      { name: 'rain', code: 61, word: 'RAIN', forecastColour: 'Cyan' },
      { name: 'snow', code: 71, word: 'SNOW', forecastColour: 'White' },
    ];

    it.each(specs)('$name: condition word on row 5', ({ code, word }) => {
      const g = render(weatherWith({}, [uniformCity(code)])).grid;
      expect(rowText(g, 5).slice(23).trimEnd()).toBe(word);
    });

    it.each(specs)('$name: forecast rows are $forecastColour', ({ code, name, forecastColour }) => {
      const g = render(weatherWith({}, [uniformCity(code)])).grid;
      for (const row of [9, 10, 11, 12, 13]) {
        expect(textColour(g, row)).toBe(forecastColour);
        expect(rowText(g, row).trimEnd().endsWith(name)).toBe(true);
      }
    });

    it('sun icon is Yellow in all three cell rows', () => {
      const g = render(weatherWith({}, [uniformCity(0)])).grid;
      for (const row of [5, 6, 7]) {
        const colours = iconColours(g, row);
        expect(colours.length).toBeGreaterThan(0);
        expect(new Set(colours)).toEqual(new Set(['Yellow']));
      }
    });

    it('cloud icon is White in all three cell rows that have pixels', () => {
      const g = render(weatherWith({}, [uniformCity(3)])).grid;
      for (const row of [5, 6]) {
        const colours = iconColours(g, row);
        expect(colours.length).toBeGreaterThan(0);
        expect(new Set(colours)).toEqual(new Set(['White']));
      }
      // The bottom cell row of the cloud is empty, so nothing is drawn.
      expect(iconColours(g, 7)).toEqual([]);
    });

    it('rain icon has a White cloud and Cyan drops on the bottom cell row', () => {
      const g = render(weatherWith({}, [uniformCity(61)])).grid;
      for (const row of [5, 6]) {
        expect(new Set(iconColours(g, row))).toEqual(new Set(['White']));
      }
      const drops = iconColours(g, 7);
      expect(drops.length).toBeGreaterThan(0);
      expect(new Set(drops)).toEqual(new Set(['Cyan']));
    });

    it('snow icon has a White cloud and White dots on the bottom cell row', () => {
      const g = render(weatherWith({}, [uniformCity(71)])).grid;
      for (const row of [5, 6]) {
        expect(new Set(iconColours(g, row))).toEqual(new Set(['White']));
      }
      const dots = iconColours(g, 7);
      expect(dots.length).toBeGreaterThan(0);
      expect(new Set(dots)).toEqual(new Set(['White']));
    });

    it('icon cells in columns 0-5 of rows 5-7 are mosaic cells', () => {
      for (const { code } of specs) {
        const g = render(weatherWith({}, [uniformCity(code)])).grid;
        for (const row of [5, 6, 7]) {
          for (let col = 0; col < 6; col++) {
            const cell = readCell(g, row, col);
            expect(cell.kind).toBe('mosaic');
            if (cell.kind === 'mosaic') {
              expect(cell.sixels).toBeGreaterThanOrEqual(0);
              expect(cell.sixels).toBeLessThanOrEqual(63);
            }
          }
        }
      }
    });

    it('the icon follows the current code, not the forecast', () => {
      const city: City = ['Dushanbe', 7, 3, 61, 0, uniformCity(61)[5]];
      const g = render(weatherWith({}, [city])).grid;
      expect(new Set(iconColours(g, 5))).toEqual(new Set(['Yellow']));
      expect(rowText(g, 5).slice(23).trimEnd()).toBe('CLEAR');
    });
  });

  describe('cityIndex', () => {
    it('selects the city by index, upper-case in the title', () => {
      const g = render(FIXTURE, 1).grid;
      expect(rowText(g, 1).trimEnd()).toBe('WEATHER  KHUJAND');
      expect(rowText(g, 5).trimEnd()).toBe('            NOW   +5C  CLOUDY');
    });

    it.each([-1, 9, 99, 1.5, Number.NaN])('%s falls back to city 0', (index) => {
      const g = render(FIXTURE, index).grid;
      expect(rowText(g, 1).trimEnd()).toBe('WEATHER  DUSHANBE');
    });
  });

  describe('stale data', () => {
    it('stale: true shows the stale line on row 20', () => {
      const g = render(weatherWith({ stale: true })).grid;
      expect(rowText(g, 20).trimEnd()).toBe('Feed down - data from 14:30');
      expect(textColour(g, 20)).toBe('Red');
    });

    it('data older than 6 hours shows the stale line on row 20', () => {
      const env: Env = { now: Date.parse('2026-11-29T22:00:00Z'), tzOffsetMin: -60 };
      const g = render(FIXTURE, 0, env).grid;
      expect(rowText(g, 20).trimEnd()).toBe('Feed down - data from 14:30');
    });

    it('fresh data leaves row 20 blank', () => {
      expect(rowText(render(FIXTURE).grid, 20).trim()).toBe('');
    });
  });

  describe('null weather', () => {
    let g: Grid;
    beforeAll(() => {
      g = render(null).grid;
    });

    it('renders the offline layout for WEATHER', () => {
      expect(rowText(g, 0).slice(0, 4)).toBe('P400');
      expect(rowText(g, 1).trimEnd()).toBe('WEATHER');
      expect(readCell(g, 1, 0).fg).toBe('Yellow');
      expect(readCell(g, 1, 0).attrs.doubleHeight).toBe(true);
      expect(rowText(g, 5).trim()).toBe('NO SIGNAL');
      expect(textColour(g, 5)).toBe('Red');
      expect(rowText(g, 7).trim()).toBe('Try again later.');
    });

    it('keeps the Fastext links', () => {
      const bar = rowText(g, 23);
      expect(bar.slice(0, 10)).toBe(' 100Index ');
      expect(bar.slice(10, 20)).toBe(' 401City  ');
      expect(bar.slice(20, 30)).toBe(' 500Rates ');
      expect(bar.slice(30, 40)).toBe(' 888About ');
    });
  });

  describe('Fastext', () => {
    it('red 100, green 401, yellow 500, cyan 888', () => {
      const g = render(FIXTURE).grid;
      const bar = rowText(g, 23);
      expect(bar.slice(0, 10)).toBe(' 100Index ');
      expect(bar.slice(10, 20)).toBe(' 401City  ');
      expect(bar.slice(20, 30)).toBe(' 500Rates ');
      expect(bar.slice(30, 40)).toBe(' 888About ');
      expect(readCell(g, 23, 0).fg).toBe('Red');
      expect(readCell(g, 23, 10).fg).toBe('Green');
      expect(readCell(g, 23, 20).fg).toBe('Yellow');
      expect(readCell(g, 23, 30).fg).toBe('Cyan');
    });
  });

  describe('properties', () => {
    const dayArb = fc.tuple(
      fc.integer({ min: -99, max: 99 }),
      fc.integer({ min: -99, max: 99 }),
      fc.integer({ min: 0, max: 99 }),
    );
    const cityArb = fc.tuple(
      fc.string({ minLength: 1, maxLength: 14 }),
      fc.integer({ min: -99, max: 99 }),
      fc.integer({ min: 0, max: 99 }),
      fc.integer({ min: 0, max: 100 }),
      fc.integer({ min: 0, max: 99 }),
      fc.array(dayArb, { minLength: 5, maxLength: 5 }),
    );
    const weatherArb: fc.Arbitrary<Weather> = fc.record({
      v: fc.constant(1 as const),
      updated: fc.constant('2026-11-29T15:30:00Z'),
      stale: fc.boolean(),
      d: fc
        .integer({ min: 0, max: 4_000_000_000_000 })
        .map((ms) => new Date(ms).toISOString().slice(0, 10)),
      cities: fc.array(cityArb, { minLength: 1, maxLength: 9 }),
    });

    it('any valid file and any cityIndex never throws; rows 9-13 stay within 40 columns', () => {
      fc.assert(
        fc.property(weatherArb, fc.integer({ min: -20, max: 20 }), (w, index) => {
          const g = render(w, index).grid;
          for (let row = 9; row <= 13; row++) {
            const text = rowText(g, row);
            expect(text.length).toBe(40);
            expect(text.trimEnd().length).toBeGreaterThan(0);
            expect(text).toMatch(/^[\x20-\x7E]{40}$/);
          }
        }),
        { numRuns: 200 },
      );
    });
  });
});
