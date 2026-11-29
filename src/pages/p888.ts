/**
 * src/pages/p888.ts
 *
 * About page 888 and the page weight counter (US-08).
 *
 * Rows 11-14 list the first four entries of `weights.files`, Green below
 * 2048 bytes and Red at 2048 or more. Row 15 is the service total. Row 21 is
 * concealed text that REVEAL shows.
 *
 * Pure: no DOM access, no timers.
 */

import type { WeightsFile } from '../data/types.ts';
import { composePage } from '../renderer/layout.ts';
import type { FastextDescriptor, RowSpec, TeletextPage } from '../renderer/types.ts';
import { assemble, bandRow, composeRow, concealedRow, textRow, titleRow } from './rows.ts';

const SIZE_LIMIT = 2048;
const DOTS_END_COL = 22;
const TOTAL_DOTS_END_COL = 24;

/**
 * One weight row: `<page>  <name> ....` with the last dot at column 22, then
 * the byte count right-aligned in 6 characters and ` bytes`. Green below
 * 2048 bytes, Red at 2048 or more.
 */
export function sizeLine(page: string, name: string, bytes: number): RowSpec {
  const head = `${page}  ${name} `;
  const dots = '.'.repeat(Math.max(0, DOTS_END_COL + 1 - head.length));
  const text = `${head}${dots}${String(bytes).padStart(6)} bytes`;
  return composeRow([{ col: 0, text, fg: bytes < SIZE_LIMIT ? 'Green' : 'Red' }]);
}

/** `Whole service today` + dots to column 24 + KB (one decimal, 5 wide) + ` KB`. White. */
export function totalLine(totalBytes: number): RowSpec {
  const head = 'Whole service today ';
  const dots = '.'.repeat(TOTAL_DOTS_END_COL + 1 - head.length);
  const kb = (totalBytes / 1024).toFixed(1).padStart(5);
  return composeRow([{ col: 0, text: `${head}${dots}${kb} KB`, fg: 'White' }]);
}

const fastext: FastextDescriptor = {
  red: { page: 100, label: 'Index ' },
  green: { page: 101, label: 'News  ' },
  yellow: { page: 666, label: '???   ' },
  cyan: { page: 500, label: 'Rates ' },
};

/** Page 888. `weights === null` shows `no signal` in Red on rows 11-15. */
export function renderAbout(weights: WeightsFile | null): TeletextPage {
  const rows = new Map<number, RowSpec>([
    [1, titleRow('ABOUT  888', 'Yellow')],
    [3, bandRow('Cyan')],
    [5, textRow('Teletext, back from the dead.', 'White')],
    [6, textRow('News, weather and rates in about 1 KB', 'White')],
    [7, textRow('a page. Made for 2G, for metered', 'White')],
    [8, textRow('data, for a phone on its last megabyte.', 'White')],
    [10, textRow('PAGE WEIGHT', 'Cyan')],
    [17, textRow('No server. No trackers. No ads.', 'White')],
    [18, textRow('Open source, MIT licence.', 'White')],
    [19, textRow('Built with Kiro.', 'Magenta')],
    [21, concealedRow('CALL THE STATION: 777')],
  ]);

  if (weights === null) {
    for (let row = 11; row <= 15; row++) {
      rows.set(row, textRow('no signal', 'Red'));
    }
  } else {
    weights.files.slice(0, 4).forEach(([page, name, bytes], i) => {
      rows.set(11 + i, sizeLine(page, name, bytes));
    });
    rows.set(15, totalLine(weights.total));
  }

  return composePage(
    { pageNumber: 888, serviceName: 'PAGE 100' },
    assemble(rows),
    fastext,
  );
}
