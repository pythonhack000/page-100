/**
 * tests/renderer/reveal.test.ts
 *
 * `paintColours` for concealed and normal cells, reveal on and off (US-11),
 * task 32 of .kiro/specs/content-pages/tasks.md. The suite stays dormant until
 * src/renderer/reveal.ts exists.
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { loadIfPresent } from '../helpers/when-present.ts';

// ---------------------------------------------------------------------------
// Local interfaces for the subjects
// ---------------------------------------------------------------------------

type Colour = 'Black' | 'Red' | 'Green' | 'Yellow' | 'Blue' | 'Magenta' | 'Cyan' | 'White';

interface CellLike {
  kind: 'text' | 'mosaic';
  fg: Colour;
  bg: Colour;
  attrs: {
    doubleHeight: boolean;
    doubleHeightBottom: boolean;
    mosaic: boolean;
    concealed: boolean;
  };
  char?: string;
  sixels?: number;
}

interface RevealExports {
  readonly paintColours: (cell: CellLike, reveal: boolean) => { fg: Colour; bg: Colour };
}

interface AboutExports {
  readonly renderAbout: (weights: null) => { grid: CellLike[] };
}

const subject = await loadIfPresent<RevealExports>('/src/renderer/reveal.ts');
const about = await loadIfPresent<AboutExports>('/src/pages/p888.ts');

const COLOURS: readonly Colour[] = [
  'Black',
  'Red',
  'Green',
  'Yellow',
  'Blue',
  'Magenta',
  'Cyan',
  'White',
];

const colourArb = fc.constantFrom(...COLOURS);

function makeCell(
  kind: 'text' | 'mosaic',
  fg: Colour,
  bg: Colour,
  concealed: boolean,
): CellLike {
  const attrs = {
    doubleHeight: false,
    doubleHeightBottom: false,
    mosaic: kind === 'mosaic',
    concealed,
  };
  return kind === 'text'
    ? { kind, char: 'A', fg, bg, attrs }
    : { kind, sixels: 21, fg, bg, attrs };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe.runIf(subject !== null)('paintColours', () => {
  const paint = (cell: CellLike, reveal: boolean): { fg: Colour; bg: Colour } => {
    if (subject === null) throw new Error('subject missing');
    return subject.paintColours(cell, reveal);
  };

  it('returns White on Black for a concealed cell when reveal is on', () => {
    expect(paint(makeCell('text', 'Black', 'Black', true), true)).toEqual({
      fg: 'White',
      bg: 'Black',
    });
  });

  it('returns the stored colours for a concealed cell when reveal is off', () => {
    expect(paint(makeCell('text', 'Black', 'Black', true), false)).toEqual({
      fg: 'Black',
      bg: 'Black',
    });
  });

  it('returns the stored colours for a non-concealed cell, reveal on or off', () => {
    const cell = makeCell('text', 'Yellow', 'Blue', false);
    expect(paint(cell, true)).toEqual({ fg: 'Yellow', bg: 'Blue' });
    expect(paint(cell, false)).toEqual({ fg: 'Yellow', bg: 'Blue' });
  });

  it('property: non-concealed cells keep their colours for any reveal value', () => {
    fc.assert(
      fc.property(
        fc.constantFrom<'text' | 'mosaic'>('text', 'mosaic'),
        colourArb,
        colourArb,
        fc.boolean(),
        (kind, fg, bg, reveal) => {
          expect(paint(makeCell(kind, fg, bg, false), reveal)).toEqual({ fg, bg });
        },
      ),
    );
  });

  it('property: concealed cells show White on Black only when reveal is on', () => {
    fc.assert(
      fc.property(colourArb, (c) => {
        const cell = makeCell('text', c, c, true);
        expect(paint(cell, true)).toEqual({ fg: 'White', bg: 'Black' });
        expect(paint(cell, false)).toEqual({ fg: c, bg: c });
      }),
    );
  });

  it('does not mutate the cell', () => {
    const cell = makeCell('text', 'Black', 'Black', true);
    paint(cell, true);
    expect(cell.fg).toBe('Black');
    expect(cell.bg).toBe('Black');
  });
});

describe.runIf(about !== null)('concealed cells built by p888', () => {
  it('still store fg = bg = Black', () => {
    if (about === null) throw new Error('subject missing');
    const { grid } = about.renderAbout(null);
    const concealed = grid.filter((cell) => cell.attrs.concealed);
    expect(concealed.length).toBeGreaterThan(0);
    for (const cell of concealed) {
      expect(cell.fg).toBe('Black');
      expect(cell.bg).toBe('Black');
    }
  });
});
