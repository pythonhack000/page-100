/**
 * tests/pages/not-found.test.ts
 *
 * Not-found page (US-01), task 10 of .kiro/specs/content-pages/tasks.md.
 * The suite stays dormant until src/pages/not-found.ts exists.
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { loadIfPresent } from '../helpers/when-present.ts';
import { readCell } from '../../src/renderer/grid.ts';
import type { Grid, TeletextPage } from '../../src/renderer/types.ts';

// ---------------------------------------------------------------------------
// Local interface for the subject
// ---------------------------------------------------------------------------

interface NotFoundModule {
  readonly pageNumber: number;
  readonly subpageCount: number;
  readonly load: (subpage: number, requested?: number) => TeletextPage;
}

interface NotFoundExports {
  readonly notFound: NotFoundModule;
}

const subject = await loadIfPresent<NotFoundExports>('/src/pages/not-found.ts');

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

/** Header page number field: row 0, columns 0-3. */
function headerNumber(page: TeletextPage): string {
  return rowText(page.grid, 0).slice(0, 4);
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe.runIf(subject !== null)('notFound page module', () => {
  // Non-null here: the suite only runs when the module was found.
  const notFound = (): NotFoundModule => {
    if (subject === null) {
      throw new Error('not-found module is missing');
    }
    return subject.notFound;
  };

  it('has pageNumber 0', () => {
    expect(notFound().pageNumber).toBe(0);
  });

  it.each([
    [123, 'P123'],
    [99, 'P099'],
    [900, 'P900'],
    [999, 'P999'],
  ])('load(1, %i) header reads %s', (requested, expected) => {
    expect(headerNumber(notFound().load(1, requested))).toBe(expected);
  });

  it('load(1) without a requested number header reads P000', () => {
    expect(headerNumber(notFound().load(1))).toBe('P000');
  });

  it('row 3 reads PAGE NOT FOUND', () => {
    const page = notFound().load(1, 123);
    expect(rowText(page.grid, 3).trim()).toBe('PAGE NOT FOUND');
  });

  it('header matches /^P\\d{3}$/ for any integer', () => {
    fc.assert(
      fc.property(fc.integer(), (n) => {
        expect(headerNumber(notFound().load(1, n))).toMatch(/^P\d{3}$/);
      }),
      { numRuns: 200 },
    );
  });
});
