/**
 * REVEAL colour resolution.
 * Pure function: no DOM access, no side effects.
 */

import type { Cell, TeletextColour } from './types.ts';

/**
 * Returns the colours a cell is painted with.
 *
 * A concealed cell is painted White on Black while `reveal` is on. In every
 * other case the stored foreground and background are returned. The cell is
 * never mutated; a concealed cell keeps fg = bg in the grid.
 * Task 33 (US-11).
 */
export function paintColours(
  cell: Cell,
  reveal: boolean,
): { fg: TeletextColour; bg: TeletextColour } {
  if (reveal && cell.attrs.concealed) {
    return { fg: 'White', bg: 'Black' };
  }
  return { fg: cell.fg, bg: cell.bg };
}
