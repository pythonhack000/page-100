/**
 * src/pages/p666.ts
 *
 * Haunted page — page 666, three subpages. Content source: docs/page-content.md,
 * section "666". Row numbers below are grid rows (row 0 is the header).
 *
 * Subpage 1 "LAST TRANSMISSION"
 *   Row 1-2  Red double-height title
 *   Row 3    Red mosaic band with gaps
 *   Rows 5-13, 16  White / Yellow / Magenta text
 *   Row 18   "PRESS REVEAL", concealed (Black on Black)
 *
 * Subpage 2 "WEATHER NOWHERE"
 *   Row 1-2  Yellow double-height title
 *   Row 3    Blue mosaic band
 *   Rows 5-13, 19  frozen weather and news
 *
 * Subpage 3 ghost face
 *   Rows 5-14  White mosaic face, columns 12-27
 *   Row 16   "I KEPT YOUR PAGE"
 *   Row 18   "999", concealed
 *
 * Header is the normal composePage header, so row 0 columns 0-3 read "P666",
 * which is what src/fx/crt.ts looks for. Subpage cycling is done by the router.
 */

import { composePage } from '../renderer/layout.ts';
import type { PageModule } from '../nav/router.ts';
import type {
  RowSpec,
  TeletextPage,
  FastextDescriptor,
  TeletextColour,
  CellAttributes,
} from '../renderer/types.ts';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const CONCEALED_ATTRS: CellAttributes = {
  doubleHeight: false,
  doubleHeightBottom: false,
  mosaic: false,
  concealed: true,
};

/** Full-width text row, one colour on Black. */
function textRow(text: string, fg: TeletextColour): RowSpec {
  const cells: RowSpec['cells'] = [];
  for (let i = 0; i < 40; i++) {
    cells.push({ kind: 'text', char: text[i] ?? ' ', fg, bg: 'Black' });
  }
  return { cells };
}

/** Double-height title row, left-aligned. */
function titleRow(text: string, fg: TeletextColour): RowSpec {
  return { ...textRow(text, fg), doubleHeight: true };
}

/** Concealed text row: fg equals bg (Black on Black), `concealed` set on the text cells. */
function concealedRow(text: string): RowSpec {
  const cells: RowSpec['cells'] = [];
  for (let i = 0; i < text.length; i++) {
    cells.push({
      kind: 'text',
      char: text[i] ?? ' ',
      fg: 'Black',
      bg: 'Black',
      attrs: CONCEALED_ATTRS,
    });
  }
  return { cells };
}

/** Mosaic band: 40 full cells in `fg`; columns listed in `gaps` are empty or half-filled. */
function bandRow(fg: TeletextColour, gaps: ReadonlyMap<number, number> = new Map()): RowSpec {
  const cells: RowSpec['cells'] = [];
  for (let i = 0; i < 40; i++) {
    cells.push({ kind: 'mosaic', sixels: gaps.get(i) ?? 63, fg, bg: 'Black' });
  }
  return { cells };
}

/** Broken band for subpage 1: fixed gaps (0 = empty, 3 = top half, 60 = bottom half). */
const BROKEN_GAPS: ReadonlyMap<number, number> = new Map([
  [3, 0], [4, 60], [9, 0], [10, 0], [11, 3], [17, 60], [23, 0], [24, 3],
  [25, 0], [31, 60], [32, 0], [37, 3],
]);

/**
 * Assembles the 22 content slots from a map of grid row -> RowSpec.
 * Rows without an entry are blank. A double-height row also covers the next
 * grid row, so that row is skipped.
 */
function assemble(rows: ReadonlyMap<number, RowSpec>): RowSpec[] {
  const out: RowSpec[] = [];
  for (let r = 1; r <= 22; r++) {
    const spec = rows.get(r) ?? { cells: [] };
    out.push(spec);
    if (spec.doubleHeight === true) r++;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Subpage 1: LAST TRANSMISSION
// ---------------------------------------------------------------------------

const subpage1: RowSpec[] = assemble(
  new Map<number, RowSpec>([
    [1, titleRow('LAST TRANSMISSION', 'Red')],
    [3, bandRow('Red', BROKEN_GAPS)],
    [5, textRow('THIS SERVICE CLOSED AT 03:00', 'White')],
    [6, textRow('ON THE NIGHT THE SIGNAL WENT DIGITAL.', 'White')],
    [8, textRow('THE PAGES WERE NEVER SWITCHED OFF.', 'White')],
    [9, textRow('THEY ARE STILL BEING TRANSMITTED', 'White')],
    [10, textRow('TO SETS THAT NO LONGER EXIST.', 'White')],
    [12, textRow('IF YOU CAN READ THIS,', 'Yellow')],
    [13, textRow('YOUR SET IS ONE OF THEM.', 'Yellow')],
    [16, textRow('  NOBODY IS WATCHING  NOBODY IS WATC', 'Magenta')],
    [18, concealedRow('PRESS REVEAL')],
  ]),
);

// ---------------------------------------------------------------------------
// Subpage 2: WEATHER NOWHERE
// ---------------------------------------------------------------------------

const subpage2: RowSpec[] = assemble(
  new Map<number, RowSpec>([
    [1, titleRow('WEATHER  NOWHERE', 'Yellow')],
    [3, bandRow('Blue')],
    [5, textRow('NOW   -273C   STATIC', 'White')],
    [7, textRow('TONIGHT    snow on every channel', 'Cyan')],
    [8, textRow('TOMORROW   there is no tomorrow', 'Cyan')],
    [10, textRow('NEWS', 'Cyan')],
    [11, textRow('Viewers asked to stay tuned', 'White')],
    [12, textRow('Transmitter left running, staff gone', 'White')],
    [13, textRow("Page 999 'not for broadcast'", 'White')],
    [19, textRow('Updated 03:00   Updated 03:00   Upd', 'Green')],
  ]),
);

// ---------------------------------------------------------------------------
// Subpage 3: ghost face
// ---------------------------------------------------------------------------

/** Sixel values for the face legend. Bit layout: 1 TL, 2 TR, 4 ML, 8 MR, 16 BL, 32 BR. */
const FACE_SIXELS: Readonly<Record<string, number>> = {
  ' ': 0,
  '#': 63,
  v: 60, // middle and bottom rows (head top edge)
};

/** 16 columns x 10 rows, placed in grid columns 12-27, rows 5-14. */
const FACE: readonly string[] = [
  '    vvvvvvvv    ',
  '  vv########vv  ',
  '################',
  '###   ####   ###',
  '###   ####   ###',
  '################',
  '################',
  '#####      #####',
  '######    ######',
  '  ############  ',
];

function faceRow(pattern: string): RowSpec {
  const cells: RowSpec['cells'] = [];
  for (let i = 0; i < 12; i++) {
    cells.push({ kind: 'text', char: ' ', fg: 'White', bg: 'Black' });
  }
  for (const ch of pattern) {
    cells.push({ kind: 'mosaic', sixels: FACE_SIXELS[ch] ?? 0, fg: 'White', bg: 'Black' });
  }
  return { cells };
}

const subpage3Rows = new Map<number, RowSpec>();
FACE.forEach((pattern, i) => subpage3Rows.set(5 + i, faceRow(pattern)));
subpage3Rows.set(16, textRow('          I KEPT YOUR PAGE', 'White'));
subpage3Rows.set(18, concealedRow('999'));

const subpage3: RowSpec[] = assemble(subpage3Rows);

// ---------------------------------------------------------------------------
// Fastext descriptors
// ---------------------------------------------------------------------------

const fastext: FastextDescriptor = {
  red:    { page: 100, label: 'Index ' },
  green:  { page: 666, label: '...   ' },
  yellow: { page: 666, label: '...   ' },
  cyan:   { page: 666, label: '...   ' },
};

/** Subpage 3 links back to the index only. */
const fastextGhost: FastextDescriptor = {
  red: { page: 100, label: 'Index ' },
};

// ---------------------------------------------------------------------------
// PageModule
// ---------------------------------------------------------------------------

/** Loads subpage `subpage` (1-3); out-of-range values fall back to subpage 1. */
function load(subpage: number): TeletextPage {
  const rows = subpage === 2 ? subpage2 : subpage === 3 ? subpage3 : subpage1;
  return composePage(
    { pageNumber: 666, serviceName: 'PAGE 100' },
    rows,
    subpage === 3 ? fastextGhost : fastext,
  );
}

export const p666: PageModule = {
  pageNumber: 666,
  subpageCount: 3,
  load,
};
