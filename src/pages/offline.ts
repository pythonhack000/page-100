/**
 * src/pages/offline.ts
 *
 * Shared `NO SIGNAL` layout for data pages whose feed is missing or invalid
 * (US-02).
 *
 * Pure: no DOM access, no timers.
 */

import { composePage } from '../renderer/layout.ts';
import type {
  FastextDescriptor,
  TeletextColour,
  TeletextPage,
} from '../renderer/types.ts';
import { assemble, textRow, titleRow } from './rows.ts';

/** What differs between offline pages. */
export interface OfflineSpec {
  readonly pageNumber: number;
  /** e.g. 'NEWS  101' */
  readonly title: string;
  readonly titleColour: TeletextColour;
  readonly fastext: FastextDescriptor;
}

/**
 * Header `P<pageNumber>`, row 1 title (double-height), row 5 `NO SIGNAL` Red,
 * row 7 `Try again later.` White, then the given Fastext links.
 */
export function renderOffline(spec: OfflineSpec): TeletextPage {
  const rows = new Map([
    [1, titleRow(spec.title, spec.titleColour)],
    [5, textRow('NO SIGNAL', 'Red')],
    [7, textRow('Try again later.', 'White')],
  ]);
  return composePage(
    { pageNumber: spec.pageNumber, serviceName: 'PAGE 100' },
    assemble(rows),
    spec.fastext,
  );
}
