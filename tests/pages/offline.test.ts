/**
 * tests/pages/offline.test.ts
 *
 * Offline page layout (US-02), task 18 of .kiro/specs/content-pages/tasks.md.
 * The suite stays dormant until src/pages/offline.ts exists.
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { loadIfPresent } from '../helpers/when-present.ts';
import { readCell } from '../../src/renderer/grid.ts';
import type {
  FastextDescriptor,
  Grid,
  TeletextColour,
  TeletextPage,
} from '../../src/renderer/types.ts';

// ---------------------------------------------------------------------------
// Local interface for the subject
// ---------------------------------------------------------------------------

interface OfflineSpec {
  readonly pageNumber: number;
  readonly title: string;
  readonly titleColour: TeletextColour;
  readonly fastext: FastextDescriptor;
}

interface OfflineExports {
  readonly renderOffline: (spec: OfflineSpec) => TeletextPage;
}

const subject = await loadIfPresent<OfflineExports>('/src/pages/offline.ts');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const FASTEXT: FastextDescriptor = {
  red: { page: 100, label: 'Index ' },
  green: { page: 102, label: 'Next  ' },
  yellow: { page: 400, label: 'Wthr  ' },
  cyan: { page: 500, label: 'Rates ' },
};

const SPEC: OfflineSpec = {
  pageNumber: 101,
  title: 'NEWS  101',
  titleColour: 'Yellow',
  fastext: FASTEXT,
};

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

describe.runIf(subject !== null)('renderOffline', () => {
  // Non-null here: the suite only runs when the module was found.
  const render = (spec: OfflineSpec): TeletextPage => {
    if (subject === null) {
      throw new Error('offline module is missing');
    }
    return subject.renderOffline(spec);
  };

  it('header reads P<n>', () => {
    expect(headerNumber(render(SPEC))).toBe('P101');
  });

  it('row 1 holds the title in its colour, double-height', () => {
    const page = render(SPEC);
    expect(rowText(page.grid, 1).slice(0, 9)).toBe('NEWS  101');
    for (let col = 0; col < 9; col++) {
      const cell = readCell(page.grid, 1, col);
      expect(cell.fg).toBe('Yellow');
      expect(cell.attrs.doubleHeight).toBe(true);
    }
  });

  it('uses the title colour it is given', () => {
    const page = render({ ...SPEC, title: 'WEATHER', titleColour: 'Cyan' });
    expect(readCell(page.grid, 1, 0).fg).toBe('Cyan');
  });

  it('row 5 reads NO SIGNAL in Red', () => {
    const page = render(SPEC);
    expect(rowText(page.grid, 5).trim()).toBe('NO SIGNAL');
    const start = rowText(page.grid, 5).indexOf('N');
    for (let col = start; col < start + 9; col++) {
      expect(readCell(page.grid, 5, col).fg).toBe('Red');
    }
  });

  it('row 7 reads Try again later. in White', () => {
    const page = render(SPEC);
    expect(rowText(page.grid, 7).trim()).toBe('Try again later.');
    const start = rowText(page.grid, 7).indexOf('T');
    for (let col = start; col < start + 16; col++) {
      expect(readCell(page.grid, 7, col).fg).toBe('White');
    }
  });

  it('row 23 carries the given Fastext links', () => {
    const page = render(SPEC);
    const bar = rowText(page.grid, 23);
    expect(bar.slice(0, 10)).toBe(' 100Index ');
    expect(bar.slice(10, 20)).toBe(' 102Next  ');
    expect(bar.slice(20, 30)).toBe(' 400Wthr  ');
    expect(bar.slice(30, 40)).toBe(' 500Rates ');
    expect(readCell(page.grid, 23, 0).fg).toBe('Red');
    expect(readCell(page.grid, 23, 10).fg).toBe('Green');
    expect(readCell(page.grid, 23, 20).fg).toBe('Yellow');
    expect(readCell(page.grid, 23, 30).fg).toBe('Cyan');
  });

  it('leaves a slot empty when the descriptor omits it', () => {
    const page = render({ ...SPEC, fastext: { red: FASTEXT.red } });
    const bar = rowText(page.grid, 23);
    expect(bar.slice(0, 10)).toBe(' 100Index ');
    expect(bar.slice(10).trim()).toBe('');
  });

  it('header matches /^P\\d{3}$/ for any page number 100-899', () => {
    fc.assert(
      fc.property(fc.integer({ min: 100, max: 899 }), (n) => {
        const page = render({ ...SPEC, pageNumber: n });
        expect(headerNumber(page)).toMatch(/^P\d{3}$/);
      }),
      { numRuns: 200 },
    );
  });
});
