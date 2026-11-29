/**
 * tests/pages/icons.test.ts
 *
 * Weather icon bitmaps to sixels (US-05), task 72 of
 * .kiro/specs/content-pages/tasks.md. The suite stays dormant until
 * src/pages/icons.ts exists.
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { loadIfPresent } from '../helpers/when-present.ts';

// ---------------------------------------------------------------------------
// Local interface for the subject
// ---------------------------------------------------------------------------

interface IconsExports {
  /** 9 strings of 12 characters, '#' = set pixel. Returns 3 rows of 6 sixel values. */
  readonly bitmapToSixels: (rows: readonly string[]) => number[][];
}

const subject = await loadIfPresent<IconsExports>('/src/pages/icons.ts');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const WIDTH = 12;
const HEIGHT = 9;

/** Builds a 12 x 9 bitmap with only the given (x, y) pixels set. */
function bitmapWith(pixels: readonly (readonly [number, number])[]): string[] {
  const rows: string[][] = [];
  for (let y = 0; y < HEIGHT; y++) {
    rows.push(new Array<string>(WIDTH).fill('.'));
  }
  for (const [x, y] of pixels) {
    const row = rows[y];
    if (row !== undefined) {
      row[x] = '#';
    }
  }
  return rows.map((r) => r.join(''));
}

/** Inverse of bitmapToSixels, using the bit layout in teletext.md. */
function sixelsToBitmap(sixels: readonly (readonly number[])[]): string[] {
  const rows: string[] = [];
  for (let y = 0; y < HEIGHT; y++) {
    let line = '';
    for (let x = 0; x < WIDTH; x++) {
      const value = sixels[Math.floor(y / 3)]?.[Math.floor(x / 2)] ?? 0;
      const bit = (y % 3) * 2 + (x % 2);
      line += (value >> bit) & 1 ? '#' : '.';
    }
    rows.push(line);
  }
  return rows;
}

const bitmapArb = fc
  .array(fc.array(fc.boolean(), { minLength: WIDTH, maxLength: WIDTH }), {
    minLength: HEIGHT,
    maxLength: HEIGHT,
  })
  .map((grid) => grid.map((row) => row.map((on) => (on ? '#' : '.')).join('')));

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe.runIf(subject !== null)('bitmapToSixels', () => {
  const fn = (rows: readonly string[]): number[][] => {
    if (subject === null) {
      throw new Error('subject missing');
    }
    return subject.bitmapToSixels(rows);
  };

  it('returns 3 rows of 6 values for a 12 x 9 bitmap', () => {
    const result = fn(bitmapWith([]));
    expect(result).toHaveLength(3);
    for (const row of result) {
      expect(row).toHaveLength(6);
    }
  });

  it('returns only integers in 0..63', () => {
    fc.assert(
      fc.property(bitmapArb, (bitmap) => {
        for (const row of fn(bitmap)) {
          for (const v of row) {
            expect(Number.isInteger(v)).toBe(true);
            expect(v).toBeGreaterThanOrEqual(0);
            expect(v).toBeLessThanOrEqual(63);
          }
        }
      }),
      { numRuns: 200 },
    );
  });

  it('gives 0 for an empty bitmap and 63 for a full one', () => {
    expect(fn(bitmapWith([])).flat().every((v) => v === 0)).toBe(true);
    const full = new Array<string>(HEIGHT).fill('#'.repeat(WIDTH));
    expect(fn(full).flat().every((v) => v === 63)).toBe(true);
  });

  it.each([
    ['top-left', [0, 0], 0],
    ['top-right', [1, 0], 1],
    ['middle-left', [0, 1], 2],
    ['middle-right', [1, 1], 3],
    ['bottom-left', [0, 2], 4],
    ['bottom-right', [1, 2], 5],
  ] as const)('sets bit %s (%i) of cell (0, 0) from the matching pixel', (_name, pixel, bit) => {
    const result = fn(bitmapWith([[pixel[0], pixel[1]]]));
    expect(result[0]?.[0]).toBe(1 << bit);
    // No other cell is touched.
    expect(result.flat().filter((v) => v !== 0)).toHaveLength(1);
  });

  it('maps pixels to the right cell: column x/2, row y/3', () => {
    // Pixel (11, 8) is the bottom-right sixel of the bottom-right cell.
    const result = fn(bitmapWith([[11, 8]]));
    expect(result[2]?.[5]).toBe(1 << 5);
    // Pixel (4, 3) is the top-left sixel of cell row 1, cell column 2.
    const second = fn(bitmapWith([[4, 3]]));
    expect(second[1]?.[2]).toBe(1);
  });

  it('property: converting back to pixels gives the same bitmap', () => {
    fc.assert(
      fc.property(bitmapArb, (bitmap) => {
        expect(sixelsToBitmap(fn(bitmap))).toEqual(bitmap);
      }),
      { numRuns: 200 },
    );
  });
});
