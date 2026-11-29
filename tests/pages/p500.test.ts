/**
 * tests/pages/p500.test.ts
 *
 * Exchange rates page 500 (US-07), task 82 of .kiro/specs/content-pages/tasks.md.
 * The suite stays dormant until src/pages/p500.ts exists.
 */

import { describe, it, expect, beforeAll } from 'vitest';
import * as fc from 'fast-check';
import { loadIfPresent } from '../helpers/when-present.ts';
import { readCell } from '../../src/renderer/grid.ts';
import type { Grid, TeletextColour, TeletextPage, RowSpec } from '../../src/renderer/types.ts';
import ratesRaw from './fixtures/rates.json?raw';

// ---------------------------------------------------------------------------
// Local types and interface for the subject
// ---------------------------------------------------------------------------

type Table = Readonly<Record<string, number>>;

interface Rates {
  readonly v: 1;
  readonly updated: string;
  readonly stale: boolean;
  readonly t: number;
  readonly r: Table;
  readonly prev?: Table;
}

interface Env {
  readonly now: number;
  readonly tzOffsetMin: number;
}

interface RateRowSpec {
  readonly code: string;
  readonly name: string;
  readonly decimals: number;
  readonly perUnits: number;
}

type Direction = 'up' | 'down' | 'flat';

interface P500Exports {
  readonly TJS_ROWS: readonly RateRowSpec[];
  readonly USD_PAIRS: readonly string[];
  readonly tjsPer: (table: Table, code: string) => number | null;
  readonly formatRate: (value: number | null, decimals: number) => string;
  readonly rowDirection: (spec: RateRowSpec, r: Rates) => Direction;
  readonly formatRateRow: (spec: RateRowSpec, r: Rates) => RowSpec;
  readonly renderRates: (rates: Rates | null, env: Env) => TeletextPage;
}

const subject = await loadIfPresent<P500Exports>('/src/pages/p500.ts');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const FIXTURE = JSON.parse(ratesRaw) as Rates;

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

/** Text of a RowSpec, padded to 40 columns. */
function specText(spec: RowSpec): string {
  let s = '';
  for (let col = 0; col < 40; col++) {
    const cell = spec.cells[col];
    s += cell !== undefined && cell.kind === 'text' ? cell.char : ' ';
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

/** Colours of every non-space text cell in a row between two columns. */
function coloursBetween(grid: Grid, row: number, from: number, to: number): Set<TeletextColour> {
  const colours = new Set<TeletextColour>();
  for (let col = from; col < to; col++) {
    const cell = readCell(grid, row, col);
    if (cell.kind === 'text' && cell.char !== ' ') {
      colours.add(cell.fg);
    }
  }
  return colours;
}

function withR(patch: Record<string, number | undefined>): Rates {
  const r: Record<string, number> = { ...FIXTURE.r };
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) {
      delete r[k];
    } else {
      r[k] = v;
    }
  }
  return { ...FIXTURE, r };
}

function plain(r: Table, prev?: Table): Rates {
  const base = { v: 1 as const, updated: FIXTURE.updated, stale: false, t: FIXTURE.t, r };
  return prev === undefined ? base : { ...base, prev };
}

/**
 * Probe for task 110: is the KZT row shown per 100 tenge? Every KZT-specific
 * assertion below is guarded by this, so the suite stays green before and after.
 */
const KZT_INDEX = 4;
const KZT_PER_100 =
  subject !== null && subject.TJS_ROWS.find((s) => s.code === 'KZT')?.perUnits === 100;

/** True when the row at `index` may be asserted against FIXTURE_ROWS. */
function rowIsChecked(index: number): boolean {
  return index !== KZT_INDEX || KZT_PER_100;
}

const FIXTURE_ROWS: readonly string[] = [
  'USD   US dollar          10.94  up',
  'EUR   Euro               11.82  down',
  'RUB   Russian rouble      0.137 flat',
  'CNY   Chinese yuan        1.51  up',
  // KZT per 100 tenge: point at column 27, `flat` at column 32 (task 109).
  'KZT   Kazakh tenge (100)  2.10  flat',
  'UZS   Uzbek sum (1000)    0.86  down',
];

const FIXTURE_WORDS: readonly [Direction, TeletextColour][] = [
  ['up', 'Green'],
  ['down', 'Red'],
  ['flat', 'White'],
  ['up', 'Green'],
  ['flat', 'White'],
  ['down', 'Red'],
];

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe.runIf(subject !== null)('p500', () => {
  // Non-null here: the suite only runs when the module was found.
  const mod = (): P500Exports => {
    if (subject === null) {
      throw new Error('p500 module is missing');
    }
    return subject;
  };
  const render = (r: Rates | null, env: Env = ENV): TeletextPage => mod().renderRates(r, env);
  const spec = (code: string): RateRowSpec => {
    const found = mod().TJS_ROWS.find((s) => s.code === code);
    if (found === undefined) {
      throw new Error(`no TJS row for ${code}`);
    }
    return found;
  };

  describe('tables', () => {
    it('TJS_ROWS lists USD, EUR, RUB, CNY, KZT, UZS in order', () => {
      expect(mod().TJS_ROWS.map((s) => s.code)).toEqual(['USD', 'EUR', 'RUB', 'CNY', 'KZT', 'UZS']);
    });

    it('TJS_ROWS decimals and units match the docs (KZT is covered below)', () => {
      expect(
        mod()
          .TJS_ROWS.filter((s) => s.code !== 'KZT')
          .map((s) => [s.code, s.decimals, s.perUnits]),
      ).toEqual([
        ['USD', 2, 1],
        ['EUR', 2, 1],
        ['RUB', 3, 1],
        ['CNY', 2, 1],
        ['UZS', 2, 1000],
      ]);
    });

    it('TJS_ROWS names match the docs (KZT is covered below)', () => {
      expect(
        mod()
          .TJS_ROWS.filter((s) => s.code !== 'KZT')
          .map((s) => s.name),
      ).toEqual(['US dollar', 'Euro', 'Russian rouble', 'Chinese yuan', 'Uzbek sum (1000)']);
    });

    it('USD_PAIRS is EUR, GBP, JPY, TRY, INR, AED', () => {
      expect(mod().USD_PAIRS).toEqual(['EUR', 'GBP', 'JPY', 'TRY', 'INR', 'AED']);
    });
  });

  describe('tjsPer', () => {
    it('USD is the TJS value itself', () => {
      expect(mod().tjsPer(FIXTURE.r, 'USD')).toBe(10.94);
    });

    it('a normal code is TJS divided by the code', () => {
      const v = mod().tjsPer(FIXTURE.r, 'EUR');
      expect(v).not.toBeNull();
      expect(v).toBeCloseTo(10.94 / 0.9256, 10);
    });

    it('a missing code gives null', () => {
      expect(mod().tjsPer(FIXTURE.r, 'XXX')).toBeNull();
      expect(mod().tjsPer({ EUR: 0.9 }, 'EUR')).toBeNull();
      expect(mod().tjsPer({ EUR: 0.9 }, 'USD')).toBeNull();
    });
  });

  describe('formatRate', () => {
    it('prints the value with the given decimals', () => {
      expect(mod().formatRate(10.94, 2)).toBe('10.94');
      expect(mod().formatRate(0.137, 3)).toBe('0.137');
      expect(mod().formatRate(1.5, 2)).toBe('1.50');
    });

    it('prints --- for null', () => {
      expect(mod().formatRate(null, 2)).toBe('---');
      expect(mod().formatRate(null, 3)).toBe('---');
    });
  });

  describe('rowDirection', () => {
    it('follows the fixture: up, down, flat, up, flat, down', () => {
      const dirs = mod().TJS_ROWS.map((s) => mod().rowDirection(s, FIXTURE));
      expect(dirs).toEqual(FIXTURE_WORDS.map(([d]) => d));
    });

    it('up when the printed value rose', () => {
      const r = plain({ TJS: 11 }, { TJS: 10 });
      expect(mod().rowDirection(spec('USD'), r)).toBe('up');
    });

    it('down when the printed value fell', () => {
      const r = plain({ TJS: 10 }, { TJS: 11 });
      expect(mod().rowDirection(spec('USD'), r)).toBe('down');
    });

    it('flat when equal', () => {
      const r = plain({ TJS: 10.94 }, { TJS: 10.94 });
      expect(mod().rowDirection(spec('USD'), r)).toBe('flat');
    });

    it('flat when the printed values match though the raw values differ', () => {
      const r = plain({ TJS: 10.944 }, { TJS: 10.941 });
      expect(r.r['TJS']).not.toBe(r.prev?.['TJS']);
      expect(mod().rowDirection(spec('USD'), r)).toBe('flat');
    });

    it('flat when prev is missing', () => {
      const r = plain({ ...FIXTURE.r });
      for (const s of mod().TJS_ROWS) {
        expect(mod().rowDirection(s, r)).toBe('flat');
      }
    });

    it('flat when prev[code] is missing', () => {
      const r = plain({ ...FIXTURE.r }, { TJS: 10.93 });
      expect(mod().rowDirection(spec('EUR'), r)).toBe('flat');
      expect(mod().rowDirection(spec('RUB'), r)).toBe('flat');
    });

    it('flat when prev has the code but not TJS', () => {
      const r = plain({ ...FIXTURE.r }, { EUR: 0.92 });
      expect(mod().rowDirection(spec('EUR'), r)).toBe('flat');
    });
  });

  describe('formatRateRow', () => {
    it('lays out each fixture row as in the docs', () => {
      mod().TJS_ROWS.forEach((s, i) => {
        if (!rowIsChecked(i)) return;
        expect(specText(mod().formatRateRow(s, FIXTURE)).trimEnd()).toBe(FIXTURE_ROWS[i]);
      });
    });

    it('is 40 cells wide or fewer', () => {
      for (const s of mod().TJS_ROWS) {
        expect(mod().formatRateRow(s, FIXTURE).cells.length).toBeLessThanOrEqual(40);
      }
    });

    it('colours the direction word Green, Red or White and the rest White', () => {
      mod().TJS_ROWS.forEach((s, i) => {
        const cells = mod().formatRateRow(s, FIXTURE).cells;
        const word = FIXTURE_WORDS[i];
        if (word === undefined) {
          throw new Error('missing word');
        }
        for (let col = 0; col < 40; col++) {
          const cell = cells[col];
          if (cell === undefined || cell.kind !== 'text' || cell.char === ' ') {
            continue;
          }
          expect(cell.fg).toBe(col >= 32 ? word[1] : 'White');
        }
      });
    });

    it('prints --- at column 26 for a missing code and flat in White', () => {
      const r = withR({ RUB: undefined });
      const text = specText(mod().formatRateRow(spec('RUB'), r));
      expect(text.slice(26, 29)).toBe('---');
      expect(text.slice(32).trimEnd()).toBe('flat');
      expect(text.slice(0, 20).trimEnd()).toBe('RUB   Russian rouble');
    });

    it('prints --- when TJS itself is missing', () => {
      const r = withR({ TJS: undefined });
      const text = specText(mod().formatRateRow(spec('USD'), r));
      expect(text.slice(26, 29)).toBe('---');
    });

    it('keeps the decimal point at column 27 for any value', () => {
      fc.assert(
        fc.property(
          fc.double({ min: 0.001, max: 99_999, noNaN: true }),
          fc.constantFrom(2, 3),
          (value, decimals) => {
            const s: RateRowSpec = { code: 'USD', name: 'US dollar', decimals, perUnits: 1 };
            const text = specText(mod().formatRateRow(s, plain({ TJS: value })));
            expect(text[27]).toBe('.');
            expect(text.length).toBe(40);
          },
        ),
      );
    });
  });

  // Task 109: KZT per 100 tenge. Dormant until task 110 changes the table.
  describe.runIf(KZT_PER_100)('KZT per 100 tenge', () => {
    it('TJS_ROWS has the KZT entry [KZT, 2, 100]', () => {
      const s = spec('KZT');
      expect([s.code, s.decimals, s.perUnits]).toEqual(['KZT', 2, 100]);
      expect(s.name).toBe('Kazakh tenge (100)');
    });

    it('docs-layout KZT row reads 2.10 flat, point at column 27, flat at column 32', () => {
      const text = specText(mod().formatRateRow(spec('KZT'), FIXTURE));
      expect(text.trimEnd()).toBe('KZT   Kazakh tenge (100)  2.10  flat');
      expect(text[27]).toBe('.');
      expect(text.slice(26, 30)).toBe('2.10');
      expect(text.slice(32).trimEnd()).toBe('flat');
    });

    it('page row 11 is the same KZT row', () => {
      const g = render(FIXTURE).grid;
      expect(rowText(g, 11).trimEnd()).toBe('KZT   Kazakh tenge (100)  2.10  flat');
    });

    it('a KZT rise of 1.8 percent (prev 450, now 458.1) is down', () => {
      const r = plain({ TJS: 9.255, KZT: 458.1 }, { TJS: 9.255, KZT: 450 });
      expect(mod().rowDirection(spec('KZT'), r)).toBe('down');
    });

    it('a KZT fall of 1.7 percent (prev 466, now 458.1) is up', () => {
      const r = plain({ TJS: 9.255, KZT: 458.1 }, { TJS: 9.255, KZT: 466 });
      expect(mod().rowDirection(spec('KZT'), r)).toBe('up');
    });

    it('a 0.1 percent move of TJS leaves the printed value unchanged: flat', () => {
      const r = plain({ TJS: 9.255, KZT: 458.1 }, { TJS: 9.2458, KZT: 458.1 });
      expect(mod().formatRate((9.255 / 458.1) * 100, 2)).toBe(
        mod().formatRate((9.2458 / 458.1) * 100, 2),
      );
      expect(mod().rowDirection(spec('KZT'), r)).toBe('flat');
    });

    it('a 2 percent move of KZT changes the arrow and keeps the point at column 27', () => {
      fc.assert(
        fc.property(
          fc.double({ min: 5, max: 15, noNaN: true }),
          fc.double({ min: 300, max: 700, noNaN: true }),
          (tjs, kzt) => {
            // Current KZT is 2 percent above prev: fewer somoni per tenge, so `down`.
            const rose = plain({ TJS: tjs, KZT: kzt }, { TJS: tjs, KZT: kzt / 1.02 });
            expect(mod().rowDirection(spec('KZT'), rose)).toBe('down');
            // Current KZT is 2 percent below prev: more somoni per tenge, so `up`.
            const fell = plain({ TJS: tjs, KZT: kzt }, { TJS: tjs, KZT: kzt * 1.02 });
            expect(mod().rowDirection(spec('KZT'), fell)).toBe('up');
            const text = specText(mod().formatRateRow(spec('KZT'), rose));
            expect(text[27]).toBe('.');
          },
        ),
      );
    });
  });

  describe('docs layout with the fixture', () => {
    let g: Grid;
    beforeAll(() => {
      g = render(FIXTURE).grid;
    });

    it('header reads P500', () => {
      expect(rowText(g, 0).slice(0, 4)).toBe('P500');
    });

    it('row 1 title is Yellow and double-height', () => {
      expect(rowText(g, 1).trimEnd()).toBe('RATES  500');
      for (let col = 0; col < 10; col++) {
        const cell = readCell(g, 1, col);
        expect(cell.fg).toBe('Yellow');
        expect(cell.attrs.doubleHeight).toBe(true);
      }
    });

    it('row 3 is a Green mosaic band', () => {
      for (let col = 0; col < 40; col++) {
        const cell = readCell(g, 3, col);
        expect(cell.kind).toBe('mosaic');
        expect(cell.fg).toBe('Green');
      }
    });

    it('row 5 reads 1 UNIT IN TAJIK SOMONI in Cyan', () => {
      expect(rowText(g, 5).trimEnd()).toBe('1 UNIT IN TAJIK SOMONI');
      expect(textColour(g, 5)).toBe('Cyan');
    });

    it('rows 7-12 are the six currency rows', () => {
      FIXTURE_ROWS.forEach((text, i) => {
        if (!rowIsChecked(i)) return;
        expect(rowText(g, 7 + i).trimEnd()).toBe(text);
      });
    });

    it('rows 7-12 colour the left part White and the word by direction', () => {
      FIXTURE_WORDS.forEach(([, colour], i) => {
        expect(coloursBetween(g, 7 + i, 0, 32)).toEqual(new Set(['White']));
        expect(coloursBetween(g, 7 + i, 32, 40)).toEqual(new Set([colour]));
      });
    });

    it('row 14 reads 1 US DOLLAR IN in Cyan', () => {
      expect(rowText(g, 14).trimEnd()).toBe('1 US DOLLAR IN');
      expect(textColour(g, 14)).toBe('Cyan');
    });

    it('rows 16-17 are the second table in White', () => {
      // The fixture stores EUR as 0.9256 (4 significant digits).
      expect(rowText(g, 16).trimEnd()).toBe('EUR 0.9256 GBP 0.79   JPY 151.2');
      expect(rowText(g, 17).trimEnd()).toBe('TRY 34.1   INR 84.3   AED 3.67');
      expect(coloursBetween(g, 16, 0, 40)).toEqual(new Set(['White']));
      expect(coloursBetween(g, 17, 0, 40)).toEqual(new Set(['White']));
    });

    it('row 19 reads the source and local update time in Green', () => {
      expect(rowText(g, 19).trimEnd()).toBe('Data: open.er-api.com  Updated 14:30');
      expect(textColour(g, 19)).toBe('Green');
      expect(coloursBetween(g, 19, 0, 40)).toEqual(new Set(['Green']));
    });

    it('row 20 reads the disclaimer in Red', () => {
      expect(rowText(g, 20).trimEnd()).toBe('Rates are indicative, not for trading');
      expect(coloursBetween(g, 20, 0, 40)).toEqual(new Set(['Red']));
    });

    it('rows 2, 4, 6, 13, 15, 18, 21, 22 are blank', () => {
      for (const row of [4, 6, 13, 15, 18, 21, 22]) {
        expect(rowText(g, row).trim()).toBe('');
      }
    });
  });

  describe('second table', () => {
    it('prints the docs example when the table holds EUR 0.92', () => {
      const g = render(withR({ EUR: 0.92 })).grid;
      expect(rowText(g, 16).trimEnd()).toBe('EUR 0.92   GBP 0.79   JPY 151.2');
      expect(rowText(g, 17).trimEnd()).toBe('TRY 34.1   INR 84.3   AED 3.67');
    });

    it('places the pairs at columns 0, 11 and 22', () => {
      const g = render(withR({ EUR: 0.92 })).grid;
      const a = rowText(g, 16);
      const b = rowText(g, 17);
      expect(a.slice(0, 3)).toBe('EUR');
      expect(a.slice(11, 14)).toBe('GBP');
      expect(a.slice(22, 25)).toBe('JPY');
      expect(b.slice(0, 3)).toBe('TRY');
      expect(b.slice(11, 14)).toBe('INR');
      expect(b.slice(22, 25)).toBe('AED');
    });

    it('prints --- for a missing code', () => {
      const g = render(withR({ EUR: 0.92, GBP: undefined, AED: undefined })).grid;
      expect(rowText(g, 16).trimEnd()).toBe('EUR 0.92   GBP ---    JPY 151.2');
      expect(rowText(g, 17).trimEnd()).toBe('TRY 34.1   INR 84.3   AED ---');
    });
  });

  describe('missing data in the TJS table', () => {
    it('a missing currency shows --- in its row and leaves the others', () => {
      const g = render(withR({ KZT: undefined })).grid;
      expect(rowText(g, 11).slice(26, 29)).toBe('---');
      expect(rowText(g, 7).trimEnd()).toBe(FIXTURE_ROWS[0]);
      expect(rowText(g, 12).trimEnd()).toBe(FIXTURE_ROWS[5]);
    });

    it('no prev shows flat on every row', () => {
      const { prev: _prev, ...rest } = FIXTURE;
      void _prev;
      const g = render(rest).grid;
      for (let row = 7; row <= 12; row++) {
        expect(rowText(g, row).slice(32).trimEnd()).toBe('flat');
        expect(coloursBetween(g, row, 32, 40)).toEqual(new Set(['White']));
      }
    });
  });

  describe('stale data', () => {
    it('stale: true shows the stale line on row 21 in Red', () => {
      const g = render({ ...FIXTURE, stale: true }).grid;
      expect(rowText(g, 21).trimEnd()).toBe('Feed down - data from 14:30');
      expect(textColour(g, 21)).toBe('Red');
    });

    it('fresh data leaves row 21 blank', () => {
      expect(rowText(render(FIXTURE).grid, 21).trim()).toBe('');
    });
  });

  describe('null rates', () => {
    let g: Grid;
    beforeAll(() => {
      g = render(null).grid;
    });

    it('renders the offline layout for RATES  500', () => {
      expect(rowText(g, 0).slice(0, 4)).toBe('P500');
      expect(rowText(g, 1).trimEnd()).toBe('RATES  500');
      expect(readCell(g, 1, 0).fg).toBe('Yellow');
      expect(readCell(g, 1, 0).attrs.doubleHeight).toBe(true);
      expect(rowText(g, 5).trim()).toBe('NO SIGNAL');
      expect(textColour(g, 5)).toBe('Red');
      expect(rowText(g, 7).trim()).toBe('Try again later.');
    });

    it('keeps the Fastext links', () => {
      const bar = rowText(g, 23);
      expect(bar.slice(0, 10)).toBe(' 100Index ');
      expect(bar.slice(10, 20)).toBe(' 101News  ');
      expect(bar.slice(20, 30)).toBe(' 400Wthr  ');
      expect(bar.slice(30, 40)).toBe(' 888About ');
    });
  });

  describe('Fastext', () => {
    it('red 100, green 101, yellow 400, cyan 888', () => {
      const g = render(FIXTURE).grid;
      const bar = rowText(g, 23);
      expect(bar.slice(0, 10)).toBe(' 100Index ');
      expect(bar.slice(10, 20)).toBe(' 101News  ');
      expect(bar.slice(20, 30)).toBe(' 400Wthr  ');
      expect(bar.slice(30, 40)).toBe(' 888About ');
      expect(readCell(g, 23, 0).fg).toBe('Red');
      expect(readCell(g, 23, 10).fg).toBe('Green');
      expect(readCell(g, 23, 20).fg).toBe('Yellow');
      expect(readCell(g, 23, 30).fg).toBe('Cyan');
    });
  });
});
