/**
 * src/pages/p101_109.ts
 *
 * News pages 101-109 (US-04, US-13). One feed per page from `news.json`,
 * at most 4 headlines and 13 rows per subpage, headlines wrapped to 3 lines.
 *
 * Pure: no DOM access, no timers, no clock reads.
 */

import type { NewsFeed, NewsFile, PageEnv } from '../data/types.ts';
import { composePage } from '../renderer/layout.ts';
import type { FastextDescriptor, RowSpec, TeletextPage } from '../renderer/types.ts';
import { renderOffline } from './offline.ts';
import { assemble, bandRow, composeRow, textRow } from './rows.ts';
import { formatHm, isStale, sanitise, staleLine, wrapHeadline } from './text.ts';

const FIRST_PAGE = 101;
const LAST_PAGE = 109;
const MAX_HEADLINES = 4;
const MAX_ROWS = 13;
const FIRST_BODY_ROW = 6;

function feedFor(page: number, news: NewsFile | null): NewsFeed | undefined {
  return news?.feeds.find((f) => f.p === page);
}

/**
 * Splits headlines into subpages of wrapped lines. A subpage holds at most 4
 * headlines and at most 13 rows (lines plus one blank row between headlines).
 * Order is kept and no headline is dropped.
 */
export function paginateNews(headlines: readonly string[]): string[][][] {
  const pages: string[][][] = [];
  let current: string[][] = [];
  let rows = 0;
  for (const headline of headlines) {
    const lines = wrapHeadline(headline);
    const needed = current.length === 0 ? lines.length : rows + 1 + lines.length;
    if (current.length > 0 && (current.length >= MAX_HEADLINES || needed > MAX_ROWS)) {
      pages.push(current);
      current = [];
      rows = 0;
    }
    rows = current.length === 0 ? lines.length : rows + 1 + lines.length;
    current.push(lines);
  }
  if (current.length > 0) pages.push(current);
  return pages;
}

/** Number of subpages for `page`: at least 1, and 1 when the page has no feed. */
export function newsSubpageCount(page: number, news: NewsFile | null): number {
  const feed = feedFor(page, news);
  if (feed === undefined) return 1;
  return Math.max(1, paginateNews(feed.h).length);
}

/**
 * The next page above `page` (wrapping 109 to 101) that has a feed, or null
 * when no other page has one.
 */
export function nextNewsPage(page: number, news: NewsFile | null): number | null {
  const span = LAST_PAGE - FIRST_PAGE + 1;
  for (let step = 1; step < span; step++) {
    const candidate = FIRST_PAGE + ((page - FIRST_PAGE + step) % span + span) % span;
    if (candidate !== page && feedFor(candidate, news) !== undefined) return candidate;
  }
  return null;
}

function fastextFor(next: number | null): FastextDescriptor {
  const links: FastextDescriptor = {
    red: { page: 100, label: 'Index ' },
    yellow: { page: 400, label: 'Wthr  ' },
    cyan: { page: 500, label: 'Rates ' },
  };
  if (next !== null) links.green = { page: next, label: 'Next  ' };
  return links;
}

/**
 * News page `page`, subpage `subpage` (1-based; out of range gives 1). A page
 * without a feed, or `news === null`, renders the offline layout.
 */
export function renderNews(
  page: number,
  subpage: number,
  news: NewsFile | null,
  env: PageEnv,
): TeletextPage {
  const feed = feedFor(page, news);
  if (news === null || feed === undefined) {
    const offlineNext = page < LAST_PAGE ? page + 1 : FIRST_PAGE;
    return renderOffline({
      pageNumber: page,
      title: `NEWS  ${page}`,
      titleColour: 'Yellow',
      fastext: { ...fastextFor(offlineNext) },
    });
  }

  const pages = paginateNews(feed.h);
  const total = Math.max(1, pages.length);
  const current = Number.isInteger(subpage) && subpage >= 1 && subpage <= total ? subpage : 1;
  const next = nextNewsPage(page, news);

  const rows = new Map<number, RowSpec>([
    [
      1,
      composeRow(
        [
          { col: 0, text: `NEWS  ${page}`, fg: 'Yellow' },
          { col: 20, text: `${current}/${total}`, fg: 'Yellow' },
        ],
        true,
      ),
    ],
    [3, bandRow('Red')],
    [5, textRow(sanitise(feed.sec), 'Cyan')],
  ]);

  let row = FIRST_BODY_ROW;
  for (const lines of pages[current - 1] ?? []) {
    for (const line of lines) {
      rows.set(row, textRow(line, 'White'));
      row += 1;
    }
    row += 1;
  }

  if (isStale(news, env)) rows.set(19, staleLine(news, env));

  const updatedMs = Date.parse(news.updated);
  const hm = Number.isFinite(updatedMs) ? formatHm(updatedMs, env.tzOffsetMin) : '--:--';
  rows.set(
    20,
    textRow(`Source: ${sanitise(feed.src)}   Updated ${hm}`, 'Green'),
  );
  rows.set(
    21,
    textRow(next === null ? 'Index 100' : `More news on ${next}   Index 100`, 'Cyan'),
  );

  return composePage(
    { pageNumber: page, serviceName: 'PAGE 100' },
    assemble(rows),
    fastextFor(next),
  );
}
