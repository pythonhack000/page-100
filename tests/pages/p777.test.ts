/**
 * tests/pages/p777.test.ts
 *
 * Call the station, page 777 (US-09), task 26 of
 * .kiro/specs/content-pages/tasks.md. The suite stays dormant until
 * src/pages/p777.ts exists.
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { loadIfPresent } from '../helpers/when-present.ts';
import { readCell } from '../../src/renderer/grid.ts';
import type { Grid, TeletextColour, TeletextPage } from '../../src/renderer/types.ts';

// ---------------------------------------------------------------------------
// Local interface for the subject
// ---------------------------------------------------------------------------

interface CallExports {
  readonly STATION_LINE_URL: string;
  readonly stationLineHref: () => string;
  readonly DIAL_STEPS: number;
  readonly renderCall: (step: number, blocked: boolean) => TeletextPage;
}

const subject = await loadIfPresent<CallExports>('/src/pages/p777.ts');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Text of one grid row; mosaic cells count as a space. */
function rowText(grid: Grid, row: number): string {
  let s = '';
  for (let col = 0; col < 40; col++) {
    const cell = readCell(grid, row, col);
    s += cell.kind === 'text' ? cell.char : ' ';
  }
  return s;
}

/** Foreground colours of every non-space character in a grid row. */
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

/** Index of the first row in 1..22 whose trimmed text equals `text`, or -1. */
function findRow(grid: Grid, text: string): number {
  for (let row = 1; row <= 22; row++) {
    if (rowText(grid, row).trim() === text) {
      return row;
    }
  }
  return -1;
}

const BLOCKED_LABEL = 'Tab blocked. Open this address:';

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe.runIf(subject !== null)('p777', () => {
  // Non-null here: the suite only runs when the module was found.
  const mod = (): CallExports => {
    if (subject === null) {
      throw new Error('p777 module is missing');
    }
    return subject;
  };

  describe('constants', () => {
    it('STATION_LINE_URL is the answering machine address', () => {
      expect(mod().STATION_LINE_URL).toBe('https://answering-machine.pythonhack000.workers.dev/');
    });

    it('stationLineHref ends with ?from=page100', () => {
      expect(mod().stationLineHref().endsWith('?from=page100')).toBe(true);
      expect(mod().stationLineHref()).toBe(`${mod().STATION_LINE_URL}?from=page100`);
    });

    it('DIAL_STEPS is 3', () => {
      expect(mod().DIAL_STEPS).toBe(3);
    });
  });

  describe('renderCall layout', () => {
    it('header reads P777', () => {
      expect(rowText(mod().renderCall(0, false).grid, 0).slice(0, 4)).toBe('P777');
    });

    it('row 1 is the double-height title CALL THE STATION', () => {
      const page = mod().renderCall(0, false);
      expect(rowText(page.grid, 1).trim()).toBe('CALL THE STATION');
      for (let col = 0; col < 16; col++) {
        expect(readCell(page.grid, 1, col).attrs.doubleHeight, `col ${col}`).toBe(true);
      }
    });

    it('every row is 40 columns', () => {
      for (const blocked of [false, true]) {
        const page = mod().renderCall(2, blocked);
        for (let row = 0; row < 24; row++) {
          expect(rowText(page.grid, row)).toHaveLength(40);
        }
      }
    });
  });

  describe('dialling line on row 6', () => {
    it('shows DIALLING THE STATION plus 0-3 dots for steps 0-3', () => {
      for (let step = 0; step <= 3; step++) {
        const text = rowText(mod().renderCall(step, false).grid, 6).trim();
        expect(text, `step ${step}`).toBe(`DIALLING THE STATION${'.'.repeat(step)}`);
      }
    });

    it('clamps steps below 0 to no dots', () => {
      expect(rowText(mod().renderCall(-1, false).grid, 6).trim()).toBe('DIALLING THE STATION');
      expect(rowText(mod().renderCall(-50, false).grid, 6).trim()).toBe('DIALLING THE STATION');
    });

    it('clamps steps above 3 to three dots', () => {
      expect(rowText(mod().renderCall(4, false).grid, 6).trim()).toBe('DIALLING THE STATION...');
      expect(rowText(mod().renderCall(99, false).grid, 6).trim()).toBe('DIALLING THE STATION...');
    });

    it('is White', () => {
      expect([...textColours(mod().renderCall(2, false).grid, 6)]).toEqual(['White']);
    });

    it('property: dots equal clamp(step, 0, 3) for any integer step', () => {
      fc.assert(
        fc.property(fc.integer({ min: -1000, max: 1000 }), (step) => {
          const dots = Math.min(Math.max(step, 0), 3);
          const text = rowText(mod().renderCall(step, false).grid, 6).trim();
          expect(text).toBe(`DIALLING THE STATION${'.'.repeat(dots)}`);
        }),
        { numRuns: 100 },
      );
    });
  });

  describe('blocked: false', () => {
    it('shows no blocked message and no address', () => {
      const page = mod().renderCall(3, false);
      expect(findRow(page.grid, BLOCKED_LABEL)).toBe(-1);
      for (let row = 0; row < 24; row++) {
        expect(rowText(page.grid, row)).not.toContain('https:');
      }
    });
  });

  describe('blocked: true', () => {
    it('shows the blocked message in Red', () => {
      const page = mod().renderCall(3, true);
      const row = findRow(page.grid, BLOCKED_LABEL);
      expect(row).toBeGreaterThan(0);
      expect([...textColours(page.grid, row)]).toEqual(['Red']);
    });

    it('shows the address in lines of at most 40 characters that join back to the href', () => {
      const page = mod().renderCall(3, true);
      const labelRow = findRow(page.grid, BLOCKED_LABEL);
      expect(labelRow).toBeGreaterThan(0);

      let joined = '';
      let pieces = 0;
      for (let row = labelRow + 1; row <= 22; row++) {
        const text = rowText(page.grid, row);
        if (text.trim() === '') {
          break;
        }
        // Pieces start at column 0 and are cut at 40 columns, so no trimming of inner spaces.
        expect(text.trimEnd().length, `row ${row}`).toBeLessThanOrEqual(40);
        expect([...textColours(page.grid, row)], `row ${row}`).toEqual(['White']);
        joined += text.trimEnd();
        pieces++;
      }
      expect(pieces).toBeGreaterThanOrEqual(2);
      expect(joined).toBe(mod().stationLineHref());
    });
  });

  describe('Fastext', () => {
    it('has only red 100 Index', () => {
      for (const blocked of [false, true]) {
        const page = mod().renderCall(1, blocked);
        const bar = rowText(page.grid, 23);
        expect(bar.slice(0, 10)).toBe(' 100Index ');
        expect(bar.slice(10).trim()).toBe('');
        expect(readCell(page.grid, 23, 0).fg).toBe('Red');
      }
    });
  });
});
