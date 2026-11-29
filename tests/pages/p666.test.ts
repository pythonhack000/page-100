/**
 * tests/pages/p666.test.ts
 *
 * Page 666 (US-01), tasks 1-4 of .kiro/specs/page-666/tasks.md.
 * Content source: docs/page-content.md, section "666".
 * Grid rows are numbered as in the mockups: row 1 is the first content row.
 */

import { describe, it, expect } from 'vitest';
import { p666 } from '../../src/pages/p666.ts';
import { readCell } from '../../src/renderer/grid.ts';
import type { Grid, TeletextColour, TeletextPage } from '../../src/renderer/types.ts';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Text of one grid row; mosaic cells count as a space. Trailing spaces trimmed. */
function rowText(grid: Grid, row: number): string {
  let s = '';
  for (let col = 0; col < 40; col++) {
    const cell = readCell(grid, row, col);
    s += cell.kind === 'text' ? cell.char : ' ';
  }
  return s.trimEnd();
}

/** Asserts every visible (non-space) text cell in `row` has colour `fg`, on Black. */
function expectRow(page: TeletextPage, row: number, text: string, fg: TeletextColour): void {
  expect(rowText(page.grid, row)).toBe(text);
  let visible = 0;
  for (let col = 0; col < 40; col++) {
    const cell = readCell(page.grid, row, col);
    if (cell.kind === 'text' && cell.char !== ' ') {
      visible++;
      expect(cell.fg, `row ${row} col ${col}`).toBe(fg);
      expect(cell.bg, `row ${row} col ${col}`).toBe('Black');
    }
  }
  expect(visible).toBeGreaterThan(0);
}

// ---------------------------------------------------------------------------
// Task 1: module shape and header
// ---------------------------------------------------------------------------

describe('p666 module', () => {
  it('has pageNumber 666', () => {
    expect(p666.pageNumber).toBe(666);
  });

  it('has subpageCount 3', () => {
    expect(p666.subpageCount).toBe(3);
  });

  it.each([1, 2, 3])('subpage %i row 0 columns 0-3 read P666', (n) => {
    const page = p666.load(n);
    let head = '';
    for (let col = 0; col < 4; col++) {
      const cell = readCell(page.grid, 0, col);
      head += cell.kind === 'text' ? cell.char : '?';
    }
    expect(head).toBe('P666');
  });
});

// ---------------------------------------------------------------------------
// Task 2: subpage 1, LAST TRANSMISSION
// ---------------------------------------------------------------------------

describe('p666 subpage 1: LAST TRANSMISSION', () => {
  const page = p666.load(1);

  it('row 1 is the double-height title in Red', () => {
    expectRow(page, 1, 'LAST TRANSMISSION', 'Red');
    expect(readCell(page.grid, 1, 0).attrs.doubleHeight).toBe(true);
    expect(readCell(page.grid, 2, 0).attrs.doubleHeightBottom).toBe(true);
  });

  it('row 3 is a Red mosaic band', () => {
    let mosaics = 0;
    for (let col = 0; col < 40; col++) {
      const cell = readCell(page.grid, 3, col);
      if (cell.kind === 'mosaic') {
        mosaics++;
        expect(cell.fg).toBe('Red');
      }
    }
    expect(mosaics).toBeGreaterThan(0);
  });

  it.each<[number, string, TeletextColour]>([
    [5, 'THIS SERVICE CLOSED AT 03:00', 'White'],
    [6, 'ON THE NIGHT THE SIGNAL WENT DIGITAL.', 'White'],
    [8, 'THE PAGES WERE NEVER SWITCHED OFF.', 'White'],
    [9, 'THEY ARE STILL BEING TRANSMITTED', 'White'],
    [10, 'TO SETS THAT NO LONGER EXIST.', 'White'],
    [12, 'IF YOU CAN READ THIS,', 'Yellow'],
    [13, 'YOUR SET IS ONE OF THEM.', 'Yellow'],
    [16, '  NOBODY IS WATCHING  NOBODY IS WATC', 'Magenta'],
  ])('row %i reads %j in %s', (row, text, fg) => {
    expectRow(page, row, text, fg);
  });

  it.each([4, 7, 11, 14, 15, 17, 19, 20, 21, 22])('row %i is blank', (row) => {
    expect(rowText(page.grid, row)).toBe('');
  });

  it('row 18 holds PRESS REVEAL as concealed cells (fg equals bg)', () => {
    let hidden = '';
    for (let col = 0; col < 40; col++) {
      const cell = readCell(page.grid, 18, col);
      if (cell.attrs.concealed) {
        hidden += cell.kind === 'text' ? cell.char : '';
        expect(cell.fg).toBe(cell.bg);
      }
    }
    expect(hidden.trim()).toBe('PRESS REVEAL');
  });

  it('no cell outside row 18 is concealed', () => {
    for (let row = 0; row < 24; row++) {
      if (row === 18) continue;
      for (let col = 0; col < 40; col++) {
        expect(readCell(page.grid, row, col).attrs.concealed).toBe(false);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// Task 3: subpage 2, WEATHER NOWHERE
// ---------------------------------------------------------------------------

describe('p666 subpage 2: WEATHER NOWHERE', () => {
  const page = p666.load(2);

  it('row 1 is the double-height title in Yellow', () => {
    expectRow(page, 1, 'WEATHER  NOWHERE', 'Yellow');
    expect(readCell(page.grid, 1, 0).attrs.doubleHeight).toBe(true);
    expect(readCell(page.grid, 2, 0).attrs.doubleHeightBottom).toBe(true);
  });

  it('row 3 is a Blue mosaic band', () => {
    let mosaics = 0;
    for (let col = 0; col < 40; col++) {
      const cell = readCell(page.grid, 3, col);
      if (cell.kind === 'mosaic') {
        mosaics++;
        expect(cell.fg).toBe('Blue');
      }
    }
    expect(mosaics).toBeGreaterThan(0);
  });

  it.each<[number, string, TeletextColour]>([
    [5, 'NOW   -273C   STATIC', 'White'],
    [7, 'TONIGHT    snow on every channel', 'Cyan'],
    [8, 'TOMORROW   there is no tomorrow', 'Cyan'],
    [10, 'NEWS', 'Cyan'],
    [11, 'Viewers asked to stay tuned', 'White'],
    [12, 'Transmitter left running, staff gone', 'White'],
    [13, "Page 999 'not for broadcast'", 'White'],
    [19, 'Updated 03:00   Updated 03:00   Upd', 'Green'],
  ])('row %i reads %j in %s', (row, text, fg) => {
    expectRow(page, row, text, fg);
  });

  it.each([4, 6, 9, 14, 15, 16, 17, 18, 20, 21, 22])('row %i is blank', (row) => {
    expect(rowText(page.grid, row)).toBe('');
  });
});

// ---------------------------------------------------------------------------
// Task 4: subpage 3, ghost face
// ---------------------------------------------------------------------------

describe('p666 subpage 3: ghost face', () => {
  const page = p666.load(3);
  const FACE_ROWS = [5, 6, 7, 8, 9, 10, 11, 12, 13, 14];

  it.each(FACE_ROWS)('face row %i contains mosaic cells', (row) => {
    let mosaics = 0;
    for (let col = 0; col < 40; col++) {
      if (readCell(page.grid, row, col).kind === 'mosaic') mosaics++;
    }
    expect(mosaics).toBeGreaterThan(0);
  });

  it('face mosaic cells are White on Black', () => {
    for (const row of FACE_ROWS) {
      for (let col = 0; col < 40; col++) {
        const cell = readCell(page.grid, row, col);
        if (cell.kind === 'mosaic') {
          expect(cell.fg).toBe('White');
          expect(cell.bg).toBe('Black');
        }
      }
    }
  });

  it('rows 5-14 hold nothing outside columns 12-27', () => {
    for (const row of FACE_ROWS) {
      for (let col = 0; col < 40; col++) {
        if (col >= 12 && col <= 27) continue;
        const cell = readCell(page.grid, row, col);
        if (cell.kind === 'mosaic') {
          expect(cell.sixels, `row ${row} col ${col}`).toBe(0);
        } else {
          expect(cell.char, `row ${row} col ${col}`).toBe(' ');
        }
      }
    }
  });

  it('no mosaic cells above row 5 or below row 14', () => {
    for (let row = 1; row < 23; row++) {
      if (row >= 5 && row <= 14) continue;
      for (let col = 0; col < 40; col++) {
        expect(readCell(page.grid, row, col).kind, `row ${row} col ${col}`).toBe('text');
      }
    }
  });
});
