/**
 * src/pages/p777.ts
 *
 * Call the station, page 777 (US-09). A one-screen card that main.ts follows
 * with a dialling timer and `window.open`. This module only returns the card
 * layout for a given dialling step.
 *
 * Pure: no DOM access, no timers.
 */

import { composePage } from '../renderer/layout.ts';
import type { FastextDescriptor, RowSpec, TeletextPage } from '../renderer/types.ts';
import { assemble, textRow, titleRow } from './rows.ts';

/** Address of the answering machine call page. The only place it is written. */
export const STATION_LINE_URL = 'https://answering-machine.pythonhack000.workers.dev/';

/** Address opened from page 100, with the `from` marker appended. */
export function stationLineHref(): string {
  return `${STATION_LINE_URL}?from=page100`;
}

/** Number of dialling steps (one per second) before the tab opens. */
export const DIAL_STEPS = 3;

const WIDTH = 40;

const fastext: FastextDescriptor = {
  red: { page: 100, label: 'Index ' },
};

/**
 * Page 777. `step` is clamped to 0..DIAL_STEPS and sets the number of dots on
 * row 6. When `blocked` is true, rows 8-10 show the address as plain text.
 */
export function renderCall(step: number, blocked: boolean): TeletextPage {
  const dots = Math.min(Math.max(Math.trunc(step) || 0, 0), DIAL_STEPS);

  const rows = new Map<number, RowSpec>([
    [1, titleRow('CALL THE STATION', 'Magenta')],
    [6, textRow(`DIALLING THE STATION${'.'.repeat(dots)}`, 'White')],
  ]);

  if (blocked) {
    rows.set(8, textRow('Tab blocked. Open this address:', 'Red'));
    const href = stationLineHref();
    let row = 9;
    for (let i = 0; i < href.length; i += WIDTH) {
      rows.set(row, textRow(href.slice(i, i + WIDTH), 'White'));
      row++;
    }
  } else {
    rows.set(8, textRow('Opens in a new tab.', 'Cyan'));
  }

  return composePage(
    { pageNumber: 777, serviceName: 'PAGE 100' },
    assemble(rows),
    fastext,
  );
}
