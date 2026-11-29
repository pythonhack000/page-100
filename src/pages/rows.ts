/**
 * src/pages/rows.ts
 *
 * Row helpers shared by the content pages (US-02). Same behaviour as the
 * private helpers in p666.ts, which stays untouched.
 *
 * Pure: no DOM access, no timers. No helper returns more than 40 cells.
 */

import type { CellAttributes, RowSpec, TeletextColour } from '../renderer/types.ts';

const WIDTH = 40;
const CONTENT_ROWS = 22;

const CONCEALED_ATTRS: CellAttributes = {
  doubleHeight: false,
  doubleHeightBottom: false,
  mosaic: false,
  concealed: true,
};

/** A run of text placed at a column. */
export interface Segment {
  readonly col: number;
  readonly text: string;
  readonly fg: TeletextColour;
}

/** Blank row: default cells. */
export function blank(): RowSpec {
  return { cells: [] };
}

/** Full-width text row, one colour on Black; text is clipped to 40 columns. */
export function textRow(text: string, fg: TeletextColour): RowSpec {
  const cells: RowSpec['cells'] = [];
  for (let i = 0; i < WIDTH; i++) {
    cells.push({ kind: 'text', char: text[i] ?? ' ', fg, bg: 'Black' });
  }
  return { cells };
}

/** Double-height title row, left-aligned. */
export function titleRow(text: string, fg: TeletextColour): RowSpec {
  return { ...textRow(text, fg), doubleHeight: true };
}

/**
 * Row built from coloured segments. Later segments overwrite earlier ones;
 * text before column 0 or past column 39 is clipped.
 */
export function composeRow(segments: readonly Segment[], doubleHeight = false): RowSpec {
  const cells: RowSpec['cells'] = [];
  for (let i = 0; i < WIDTH; i++) {
    cells.push({ kind: 'text', char: ' ', fg: 'White', bg: 'Black' });
  }
  for (const seg of segments) {
    for (let i = 0; i < seg.text.length; i++) {
      const col = seg.col + i;
      if (col < 0 || col >= WIDTH) continue;
      cells[col] = { kind: 'text', char: seg.text[i] ?? ' ', fg: seg.fg, bg: 'Black' };
    }
  }
  return doubleHeight ? { cells, doubleHeight: true } : { cells };
}

/** Mosaic band: 40 full cells (sixels 63) in `fg`. */
export function bandRow(fg: TeletextColour): RowSpec {
  const cells: RowSpec['cells'] = [];
  for (let i = 0; i < WIDTH; i++) {
    cells.push({ kind: 'mosaic', sixels: 63, fg, bg: 'Black' });
  }
  return { cells };
}

/** Mosaic cells starting at `startCol`; cells past column 39 are clipped. */
export function mosaicRow(
  sixels: readonly number[],
  fg: TeletextColour,
  startCol = 0,
): RowSpec {
  const cells: RowSpec['cells'] = [];
  const start = Math.max(0, startCol);
  for (let i = 0; i < Math.min(start, WIDTH); i++) {
    cells.push({ kind: 'text', char: ' ', fg: 'White', bg: 'Black' });
  }
  for (let i = 0; i < sixels.length; i++) {
    if (start + i >= WIDTH) break;
    cells.push({ kind: 'mosaic', sixels: sixels[i] ?? 0, fg, bg: 'Black' });
  }
  return { cells };
}

/** Concealed text row: Black on Black, `concealed` set on the text cells. */
export function concealedRow(text: string): RowSpec {
  const cells: RowSpec['cells'] = [];
  for (let i = 0; i < Math.min(text.length, WIDTH); i++) {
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

/**
 * Maps grid rows 1-22 to the content slots `composePage` expects. A missing
 * row becomes blank. A double-height row covers the next grid row, so that
 * row is skipped and produces no slot.
 */
export function assemble(rows: ReadonlyMap<number, RowSpec>): RowSpec[] {
  const slots: RowSpec[] = [];
  let row = 1;
  while (row <= CONTENT_ROWS) {
    const spec = rows.get(row) ?? blank();
    slots.push(spec);
    row += spec.doubleHeight === true ? 2 : 1;
  }
  return slots;
}
