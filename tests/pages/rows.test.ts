/**
 * tests/pages/rows.test.ts
 *
 * Shared row helpers (US-02), task 14 of .kiro/specs/content-pages/tasks.md.
 * The suite stays dormant until src/pages/rows.ts exists.
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { loadIfPresent } from '../helpers/when-present.ts';
import { composePage } from '../../src/renderer/layout.ts';
import { readCell } from '../../src/renderer/grid.ts';
import type { RowSpec, TeletextColour } from '../../src/renderer/types.ts';

// ---------------------------------------------------------------------------
// Local interface for the subject
// ---------------------------------------------------------------------------

interface Segment {
  readonly col: number;
  readonly text: string;
  readonly fg: TeletextColour;
}

interface RowsExports {
  readonly blank: () => RowSpec;
  readonly textRow: (text: string, fg: TeletextColour) => RowSpec;
  readonly titleRow: (text: string, fg: TeletextColour) => RowSpec;
  readonly composeRow: (segments: readonly Segment[], doubleHeight?: boolean) => RowSpec;
  readonly bandRow: (fg: TeletextColour) => RowSpec;
  readonly mosaicRow: (
    sixels: readonly number[],
    fg: TeletextColour,
    startCol?: number,
  ) => RowSpec;
  readonly concealedRow: (text: string) => RowSpec;
  readonly assemble: (rows: ReadonlyMap<number, RowSpec>) => RowSpec[];
}

const subject = await loadIfPresent<RowsExports>('/src/pages/rows.ts');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const COLOURS: readonly TeletextColour[] = [
  'Black', 'Red', 'Green', 'Yellow', 'Blue', 'Magenta', 'Cyan', 'White',
];

/** Character of cell `col`; a missing or mosaic cell counts as a space. */
function charAt(row: RowSpec, col: number): string {
  const cell = row.cells[col];
  if (cell === undefined || cell.kind === 'mosaic') {
    return ' ';
  }
  // Partial cells do not narrow on `kind`, so check for `char` directly.
  return 'char' in cell && cell.char !== undefined ? cell.char : ' ';
}

/** The first `n` characters of a row as a string. */
function textOf(row: RowSpec, n: number): string {
  let s = '';
  for (let i = 0; i < n; i++) {
    s += charAt(row, i);
  }
  return s;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe.runIf(subject !== null)('page row helpers', () => {
  // Non-null here: the suite only runs when the module was found.
  const rows = (): RowsExports => {
    if (subject === null) {
      throw new Error('rows module is missing');
    }
    return subject;
  };

  describe('textRow', () => {
    it('writes the text in the given colour on Black', () => {
      const row = rows().textRow('HELLO', 'Cyan');
      expect(textOf(row, 5)).toBe('HELLO');
      for (let i = 0; i < 5; i++) {
        const cell = row.cells[i];
        expect(cell?.kind).toBe('text');
        expect(cell?.fg).toBe('Cyan');
        expect(cell?.bg ?? 'Black').toBe('Black');
      }
    });

    it('clips text longer than 40 characters to 40', () => {
      const long = 'abcdefghij'.repeat(5);
      const row = rows().textRow(long, 'White');
      expect(row.cells.length).toBeLessThanOrEqual(40);
      expect(textOf(row, 40)).toBe(long.slice(0, 40));
      expect(row.cells.length).toBe(40);
    });

    it('does not set doubleHeight', () => {
      expect(rows().textRow('x', 'White').doubleHeight).not.toBe(true);
    });
  });

  describe('titleRow', () => {
    it('sets doubleHeight and keeps the text and colour', () => {
      const row = rows().titleRow('NEWS  101', 'Yellow');
      expect(row.doubleHeight).toBe(true);
      expect(textOf(row, 9)).toBe('NEWS  101');
      expect(row.cells[0]?.fg).toBe('Yellow');
    });
  });

  describe('composeRow', () => {
    it('places segments at their columns', () => {
      const row = rows().composeRow([
        { col: 0, text: 'AB', fg: 'Red' },
        { col: 10, text: 'CD', fg: 'Green' },
      ]);
      expect(charAt(row, 0)).toBe('A');
      expect(charAt(row, 1)).toBe('B');
      expect(charAt(row, 2)).toBe(' ');
      expect(charAt(row, 10)).toBe('C');
      expect(charAt(row, 11)).toBe('D');
      expect(row.cells[0]?.fg).toBe('Red');
      expect(row.cells[10]?.fg).toBe('Green');
    });

    it('lets a later segment overwrite an earlier one', () => {
      const row = rows().composeRow([
        { col: 0, text: 'AAAAAA', fg: 'Red' },
        { col: 2, text: 'bb', fg: 'Cyan' },
      ]);
      expect(textOf(row, 6)).toBe('AAbbAA');
      expect(row.cells[1]?.fg).toBe('Red');
      expect(row.cells[2]?.fg).toBe('Cyan');
      expect(row.cells[3]?.fg).toBe('Cyan');
      expect(row.cells[4]?.fg).toBe('Red');
    });

    it('clips text that runs past column 39', () => {
      const row = rows().composeRow([{ col: 36, text: 'ABCDEFGH', fg: 'White' }]);
      expect(row.cells.length).toBeLessThanOrEqual(40);
      expect(textOf(row, 40).slice(36)).toBe('ABCD');
    });

    it('sets doubleHeight only when asked', () => {
      const seg: Segment[] = [{ col: 0, text: 'x', fg: 'White' }];
      expect(rows().composeRow(seg).doubleHeight).not.toBe(true);
      expect(rows().composeRow(seg, true).doubleHeight).toBe(true);
    });
  });

  describe('bandRow', () => {
    it('is 40 mosaic cells with sixels 63 in the given colour', () => {
      const row = rows().bandRow('Red');
      expect(row.cells.length).toBe(40);
      for (const cell of row.cells) {
        expect(cell.kind).toBe('mosaic');
        expect(cell.kind === 'mosaic' ? cell.sixels : -1).toBe(63);
        expect(cell.fg).toBe('Red');
      }
    });
  });

  describe('mosaicRow', () => {
    it('starts at column 0 by default', () => {
      const row = rows().mosaicRow([1, 2, 3], 'Yellow');
      for (let i = 0; i < 3; i++) {
        const cell = row.cells[i];
        expect(cell?.kind).toBe('mosaic');
        expect(cell?.kind === 'mosaic' ? cell.sixels : -1).toBe(i + 1);
        expect(cell?.fg).toBe('Yellow');
      }
    });

    it('respects startCol', () => {
      const row = rows().mosaicRow([7, 9], 'Cyan', 5);
      expect(row.cells[4]?.kind).not.toBe('mosaic');
      expect(row.cells[5]?.kind).toBe('mosaic');
      expect(row.cells[5]?.kind === 'mosaic' ? row.cells[5].sixels : -1).toBe(7);
      expect(row.cells[6]?.kind === 'mosaic' ? row.cells[6].sixels : -1).toBe(9);
      expect(row.cells[7]?.kind).not.toBe('mosaic');
    });

    it('clips cells that would run past column 39', () => {
      const row = rows().mosaicRow(new Array<number>(10).fill(63), 'White', 35);
      expect(row.cells.length).toBeLessThanOrEqual(40);
    });
  });

  describe('concealedRow', () => {
    it('is Black on Black with attrs.concealed on the text cells', () => {
      const text = 'SECRET';
      const row = rows().concealedRow(text);
      expect(textOf(row, text.length)).toBe(text);
      for (let i = 0; i < text.length; i++) {
        const cell = row.cells[i];
        expect(cell?.fg).toBe('Black');
        expect(cell?.bg).toBe('Black');
        expect(cell?.attrs?.concealed).toBe(true);
      }
    });
  });

  describe('assemble', () => {
    it('yields 22 slots when no row is double-height', () => {
      const slots = rows().assemble(new Map<number, RowSpec>([[5, rows().textRow('x', 'White')]]));
      expect(slots.length).toBe(22);
    });

    it('puts each row in the slot for its grid row', () => {
      const slots = rows().assemble(
        new Map<number, RowSpec>([
          [1, rows().textRow('ONE', 'White')],
          [22, rows().textRow('LAST', 'White')],
        ]),
      );
      expect(textOf(slots[0] ?? { cells: [] }, 3)).toBe('ONE');
      expect(textOf(slots[21] ?? { cells: [] }, 4)).toBe('LAST');
    });

    it('skips the row after a double-height row', () => {
      const out = rows().assemble(
        new Map<number, RowSpec>([
          [1, rows().titleRow('TITLE', 'Yellow')],
          [2, rows().textRow('IGNORED', 'Red')],
          [3, rows().bandRow('Red')],
        ]),
      );
      // The title covers grid rows 1-2, so its slot is followed by grid row 3.
      expect(out.length).toBe(21);
      expect(out[0]?.doubleHeight).toBe(true);
      expect(out[1]?.cells[0]?.kind).toBe('mosaic');
      expect(out.some((r) => textOf(r, 7) === 'IGNORED')).toBe(false);
    });

    it('composes into a page with the band on grid row 3', () => {
      const slots = rows().assemble(
        new Map<number, RowSpec>([
          [1, rows().titleRow('TITLE', 'Yellow')],
          [3, rows().bandRow('Red')],
          [5, rows().textRow('BODY', 'White')],
        ]),
      );
      const page = composePage({ pageNumber: 101, serviceName: 'PAGE 100' }, slots, {});
      expect(readCell(page.grid, 1, 0).kind).toBe('text');
      expect(readCell(page.grid, 3, 0).kind).toBe('mosaic');
      expect(readCell(page.grid, 5, 0).kind === 'text' ? 'ok' : 'no').toBe('ok');
      expect(page.plainText[5]).toBe('BODY');
    });
  });

  describe('property: no helper returns more than 40 cells', () => {
    const colour = fc.constantFrom(...COLOURS);

    it('textRow, titleRow and concealedRow', () => {
      fc.assert(
        fc.property(fc.string({ maxLength: 120 }), colour, (text, fg) => {
          expect(rows().textRow(text, fg).cells.length).toBeLessThanOrEqual(40);
          expect(rows().titleRow(text, fg).cells.length).toBeLessThanOrEqual(40);
          expect(rows().concealedRow(text).cells.length).toBeLessThanOrEqual(40);
        }),
        { numRuns: 200 },
      );
    });

    it('composeRow', () => {
      const segment = fc.record({
        col: fc.integer({ min: 0, max: 80 }),
        text: fc.string({ maxLength: 80 }),
        fg: colour,
      });
      fc.assert(
        fc.property(fc.array(segment, { maxLength: 8 }), fc.boolean(), (segments, dh) => {
          expect(rows().composeRow(segments, dh).cells.length).toBeLessThanOrEqual(40);
        }),
        { numRuns: 200 },
      );
    });

    it('bandRow and mosaicRow', () => {
      fc.assert(
        fc.property(
          fc.array(fc.integer({ min: 0, max: 63 }), { maxLength: 80 }),
          colour,
          fc.integer({ min: 0, max: 60 }),
          (sixels, fg, startCol) => {
            expect(rows().bandRow(fg).cells.length).toBeLessThanOrEqual(40);
            expect(rows().mosaicRow(sixels, fg, startCol).cells.length).toBeLessThanOrEqual(40);
          },
        ),
        { numRuns: 200 },
      );
    });
  });
});
