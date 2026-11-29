/**
 * tests/pages/p401.test.ts
 *
 * City picker page 401 (US-06), task 76 of .kiro/specs/content-pages/tasks.md.
 * The suite stays dormant until src/pages/p401.ts exists.
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { loadIfPresent } from '../helpers/when-present.ts';
import { readCell } from '../../src/renderer/grid.ts';
import type { Grid, TeletextColour, TeletextPage } from '../../src/renderer/types.ts';
import weatherRaw from './fixtures/weather.json?raw';

// ---------------------------------------------------------------------------
// Local types and interface for the subject
// ---------------------------------------------------------------------------

type Day = readonly [number, number, number];
type City = readonly [string, number, number, number, number, readonly Day[]];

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

interface P401Exports {
  readonly CITY_COUNT: number;
  readonly renderCityPicker: (
    weather: Weather | null,
    selected: number,
    env: Env,
  ) => TeletextPage;
}

const subject = await loadIfPresent<P401Exports>('/src/pages/p401.ts');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const FIXTURE = JSON.parse(weatherRaw) as Weather;

/** 30 minutes after the fixture was written; one hour behind UTC gives 14:30. */
const ENV: Env = { now: Date.parse('2026-11-29T16:00:00Z'), tzOffsetMin: -60 };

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

/** Colours of every non-space text cell in a row. */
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

const CITY_ROWS: readonly string[] = [
  '* 1  Dushanbe',
  '  2  Khujand',
  '  3  Bokhtar',
  '  4  Kulob',
  '  5  Khorog',
  '  6  Tashkent',
  '  7  Almaty',
  '  8  Moscow',
  '  9  Istanbul',
];

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe.runIf(subject !== null)('p401', () => {
  // Non-null here: the suite only runs when the module was found.
  const mod = (): P401Exports => {
    if (subject === null) {
      throw new Error('p401 module is missing');
    }
    return subject;
  };
  const render = (w: Weather | null, selected = 0, env: Env = ENV): TeletextPage =>
    mod().renderCityPicker(w, selected, env);

  it('CITY_COUNT is 9', () => {
    expect(mod().CITY_COUNT).toBe(9);
  });

  describe('docs layout, Dushanbe selected', () => {
    // Rendered in beforeAll: a skipped suite still runs this callback, so
    // rendering here would throw while the module is missing.
    let g: Grid;
    beforeAll(() => {
      g = render(FIXTURE, 0).grid;
    });

    it('header reads P401', () => {
      expect(rowText(g, 0).slice(0, 4)).toBe('P401');
    });

    it('row 1 title is Yellow and double-height', () => {
      expect(rowText(g, 1).trimEnd()).toBe('CITY  401');
      for (let col = 0; col < 9; col++) {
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

    it('row 5 reads CHOOSE A CITY in Cyan', () => {
      expect(rowText(g, 5).trimEnd()).toBe('CHOOSE A CITY');
      expect(textColour(g, 5)).toBe('Cyan');
    });

    it('rows 7-15 list the nine cities', () => {
      CITY_ROWS.forEach((text, i) => {
        expect(rowText(g, 7 + i).trimEnd()).toBe(text);
      });
    });

    it('row 17 reads Press 1-9 to choose in Cyan', () => {
      expect(rowText(g, 17).trimEnd()).toBe('Press 1-9 to choose');
      expect(textColour(g, 17)).toBe('Cyan');
    });

    it('row 19 reads the source and local update time in Green', () => {
      expect(rowText(g, 19).trimEnd()).toBe('Data: Open-Meteo        Updated 14:30');
      expect(textColour(g, 19)).toBe('Green');
    });

    it('rows 2, 4, 6, 16, 18, 20-22 are blank', () => {
      for (const row of [4, 6, 16, 18, 20, 21, 22]) {
        expect(rowText(g, row).trim()).toBe('');
      }
    });
  });

  describe('selection', () => {
    it('marks the selected city with * and Yellow, others White', () => {
      for (let selected = 0; selected < 9; selected++) {
        const g = render(FIXTURE, selected).grid;
        for (let i = 0; i < 9; i++) {
          const row = 7 + i;
          const text = rowText(g, row);
          if (i === selected) {
            expect(text[0]).toBe('*');
            expect(textColours(g, row)).toEqual(new Set(['Yellow']));
          } else {
            expect(text[0]).toBe(' ');
            expect(textColours(g, row)).toEqual(new Set(['White']));
          }
        }
      }
    });

    it('moves the marker when a different city is selected', () => {
      const g = render(FIXTURE, 2).grid;
      expect(rowText(g, 7).trimEnd()).toBe('  1  Dushanbe');
      expect(rowText(g, 9).trimEnd()).toBe('* 3  Bokhtar');
    });
  });

  describe('city list', () => {
    it('lists only the cities present in the file', () => {
      const three: Weather = { ...FIXTURE, cities: FIXTURE.cities.slice(0, 3) };
      const g = render(three, 0).grid;
      expect(rowText(g, 7).trimEnd()).toBe('* 1  Dushanbe');
      expect(rowText(g, 8).trimEnd()).toBe('  2  Khujand');
      expect(rowText(g, 9).trimEnd()).toBe('  3  Bokhtar');
      for (let row = 10; row <= 15; row++) {
        expect(rowText(g, row).trim()).toBe('');
      }
    });

    it('prints city names as in the file', () => {
      const one: Weather = { ...FIXTURE, cities: FIXTURE.cities.slice(0, 1) };
      expect(rowText(render(one, 0).grid, 7).trimEnd()).toBe('* 1  Dushanbe');
    });
  });

  describe('stale data', () => {
    it('stale: true shows the stale line on row 20 in Red', () => {
      const g = render({ ...FIXTURE, stale: true }).grid;
      expect(rowText(g, 20).trimEnd()).toBe('Feed down - data from 14:30');
      expect(textColour(g, 20)).toBe('Red');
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

    it('renders the offline layout for CITY  401', () => {
      expect(rowText(g, 0).slice(0, 4)).toBe('P401');
      expect(rowText(g, 1).trimEnd()).toBe('CITY  401');
      expect(readCell(g, 1, 0).fg).toBe('Yellow');
      expect(readCell(g, 1, 0).attrs.doubleHeight).toBe(true);
      expect(rowText(g, 5).trim()).toBe('NO SIGNAL');
      expect(textColour(g, 5)).toBe('Red');
      expect(rowText(g, 7).trim()).toBe('Try again later.');
    });

    it('keeps the Fastext links', () => {
      const bar = rowText(g, 23);
      expect(bar.slice(0, 10)).toBe(' 100Index ');
      expect(bar.slice(10, 20)).toBe(' 400Wthr  ');
      expect(bar.slice(20, 30)).toBe(' 500Rates ');
      expect(bar.slice(30, 40)).toBe(' 888About ');
    });
  });

  describe('Fastext', () => {
    it('red 100, green 400, yellow 500, cyan 888', () => {
      const g = render(FIXTURE).grid;
      const bar = rowText(g, 23);
      expect(bar.slice(0, 10)).toBe(' 100Index ');
      expect(bar.slice(10, 20)).toBe(' 400Wthr  ');
      expect(bar.slice(20, 30)).toBe(' 500Rates ');
      expect(bar.slice(30, 40)).toBe(' 888About ');
      expect(readCell(g, 23, 0).fg).toBe('Red');
      expect(readCell(g, 23, 10).fg).toBe('Green');
      expect(readCell(g, 23, 20).fg).toBe('Yellow');
      expect(readCell(g, 23, 30).fg).toBe('Cyan');
    });
  });
});
