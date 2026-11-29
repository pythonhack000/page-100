/**
 * src/pages/not-found.ts
 *
 * Not-found page module (US-01), moved out of main.ts. Registered under
 * pageNumber 0, the router's sentinel. The header shows the page number the
 * viewer asked for, clamped to 0-999.
 *
 * Pure: no DOM access, no timers.
 */

import type { PageModule } from '../nav/router.ts';
import { composePage } from '../renderer/layout.ts';
import type { TeletextPage } from '../renderer/types.ts';

/** Header number for a requested page: truncated to an integer, clamped to 0-999. */
function headerNumber(requested: number): number {
  if (!Number.isFinite(requested)) return 0;
  return Math.min(999, Math.max(0, Math.trunc(requested)));
}

export const notFound: PageModule = {
  pageNumber: 0,
  subpageCount: 1,
  load(_subpage: number, requested: number = 0): TeletextPage {
    return composePage(
      { pageNumber: headerNumber(requested), serviceName: 'PAGE 100' },
      [
        { cells: [] },
        { cells: [] },
        {
          cells: Array.from({ length: 40 }, (_, i) => {
            const text = '        PAGE NOT FOUND          ';
            return { kind: 'text' as const, char: text[i] ?? ' ', fg: 'Yellow' as const, bg: 'Black' as const };
          }),
        },
        { cells: [] },
        {
          cells: Array.from({ length: 40 }, (_, i) => {
            const text = '    That page does not exist.   ';
            return { kind: 'text' as const, char: text[i] ?? ' ', fg: 'White' as const, bg: 'Black' as const };
          }),
        },
      ],
      {},
    );
  },
};
