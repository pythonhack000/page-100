/**
 * src/pages/p999.ts
 *
 * Not for broadcast, hidden page 999 (US-10). Shows the viewer's first visit
 * time and the number of pages viewed, then a fake closedown card. The screen
 * collapse is handled by main.ts.
 *
 * Pure: no DOM access, no timers.
 */

import { composePage } from '../renderer/layout.ts';
import type { FastextDescriptor, RowSpec, TeletextPage } from '../renderer/types.ts';
import { assemble, composeRow, textRow, titleRow } from './rows.ts';

const fastext: FastextDescriptor = {
  red: { page: 100, label: 'Index ' },
};

/**
 * Page 999. `firstVisit` is an `HH:MM` string. `pagesViewed` is truncated to
 * an integer and printed as at least 1.
 */
export function renderNotForBroadcast(firstVisit: string, pagesViewed: number): TeletextPage {
  const count = Math.max(1, Math.trunc(pagesViewed) || 1);
  const noun = count === 1 ? 'PAGE' : 'PAGES';

  const rows = new Map<number, RowSpec>([
    [1, titleRow('NOT FOR BROADCAST', 'Red')],
    [5, textRow(`YOU FIRST TUNED IN AT ${firstVisit}.`, 'White')],
    [6, textRow(`YOU HAVE TURNED ${count} ${noun} TONIGHT.`, 'White')],
    [8, textRow('WE KNEW YOU WOULD COME BACK.', 'Yellow')],
    [9, textRow('EVERYONE COMES BACK TO PAGE 100.', 'Yellow')],
    [13, composeRow([{ col: 4, text: 'THANK YOU FOR WATCHING', fg: 'Cyan' }])],
    [14, composeRow([{ col: 4, text: 'TRANSMISSION ENDS', fg: 'Cyan' }])],
  ]);

  return composePage(
    { pageNumber: 999, serviceName: 'PAGE 100' },
    assemble(rows),
    fastext,
  );
}
