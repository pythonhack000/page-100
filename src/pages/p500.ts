/**
 * src/pages/p500.ts
 *
 * Exchange rates page 500 (US-07, US-13). Somoni value of six currencies with
 * a change word per row, plus six USD pairs.
 *
 * Pure: no DOM access, no timers, no clock reads.
 */

import type { PageEnv, RatesFile } from '../data/types.ts';
import { composePage } from '../renderer/layout.ts';
import type {
  FastextDescriptor,
  RowSpec,
  TeletextColour,
  TeletextPage,
} from '../renderer/types.ts';
import { renderOffline } from './offline.ts';
import { assemble, bandRow, composeRow, textRow, titleRow } from './rows.ts';
import { formatHm, isStale, staleLine } from './text.ts';

type Table = Readonly<Record<string, number>>;
type Direction = 'up' | 'down' | 'flat';

/** One row of the TJS table. */
export interface RateRowSpec {
  readonly code: string;
  readonly name: string;
  readonly decimals: number;
  readonly perUnits: number;
}

export const TJS_ROWS: readonly RateRowSpec[] = [
  { code: 'USD', name: 'US dollar', decimals: 2, perUnits: 1 },
  { code: 'EUR', name: 'Euro', decimals: 2, perUnits: 1 },
  { code: 'RUB', name: 'Russian rouble', decimals: 3, perUnits: 1 },
  { code: 'CNY', name: 'Chinese yuan', decimals: 2, perUnits: 1 },
  { code: 'KZT', name: 'Kazakh tenge (100)', decimals: 2, perUnits: 100 },
  { code: 'UZS', name: 'Uzbek sum (1000)', decimals: 2, perUnits: 1000 },
];

export const USD_PAIRS: readonly string[] = ['EUR', 'GBP', 'JPY', 'TRY', 'INR', 'AED'];

const NAME_COL = 6;
const POINT_COL = 27;
const WORD_COL = 32;
const MISSING = '---';
const PAIR_COLS: readonly number[] = [0, 11, 22];

const DIRECTION_COLOURS: Readonly<Record<Direction, TeletextColour>> = {
  up: 'Green',
  down: 'Red',
  flat: 'White',
};

const FASTEXT: FastextDescriptor = {
  red: { page: 100, label: 'Index ' },
  green: { page: 101, label: 'News  ' },
  yellow: { page: 400, label: 'Wthr  ' },
  cyan: { page: 888, label: 'About ' },
};

/** Units of TJS for one unit of `code`; null when a needed value is missing. */
export function tjsPer(table: Table, code: string): number | null {
  const tjs = table['TJS'];
  if (tjs === undefined || !Number.isFinite(tjs)) return null;
  if (code === 'USD') return tjs;
  const other = table[code];
  if (other === undefined || !Number.isFinite(other) || other === 0) return null;
  return tjs / other;
}

/** Fixed-decimals text, or `---` when there is no value. */
export function formatRate(value: number | null, decimals: number): string {
  if (value === null || !Number.isFinite(value)) return MISSING;
  return value.toFixed(decimals);
}

function printed(spec: RateRowSpec, table: Table): string {
  const per = tjsPer(table, spec.code);
  return formatRate(per === null ? null : per * spec.perUnits, spec.decimals);
}

/** Change since the previous build, judged on the printed values. */
export function rowDirection(spec: RateRowSpec, r: RatesFile): Direction {
  if (r.prev === undefined) return 'flat';
  const now = printed(spec, r.r);
  const before = printed(spec, r.prev);
  if (now === MISSING || before === MISSING) return 'flat';
  const a = Number(now);
  const b = Number(before);
  if (a > b) return 'up';
  if (a < b) return 'down';
  return 'flat';
}

/** Code, name, value with the decimal point at column 27, direction word at 32. */
export function formatRateRow(spec: RateRowSpec, r: RatesFile): RowSpec {
  const value = printed(spec, r.r);
  const direction = rowDirection(spec, r);
  const point = value.indexOf('.');
  const whole = point < 0 ? value : value.slice(0, point);
  const fraction = point < 0 ? '' : value.slice(point);
  const wholeCol = value === MISSING ? POINT_COL - 1 : POINT_COL - whole.length;
  return composeRow([
    { col: 0, text: spec.code, fg: 'White' },
    { col: NAME_COL, text: spec.name, fg: 'White' },
    { col: wholeCol, text: whole, fg: 'White' },
    { col: POINT_COL, text: fraction, fg: 'White' },
    { col: WORD_COL, text: direction, fg: DIRECTION_COLOURS[direction] },
  ]);
}

function pairValue(table: Table, code: string): string {
  const v = table[code];
  if (v === undefined || !Number.isFinite(v)) return MISSING;
  return String(Number(v.toPrecision(4)));
}

function pairRow(table: Table, codes: readonly string[]): RowSpec {
  return composeRow(
    codes.map((code, i) => ({
      col: PAIR_COLS[i] ?? 0,
      text: `${code} ${pairValue(table, code)}`,
      fg: 'White' as const,
    })),
  );
}

/** Rates page. `null` renders the offline layout. */
export function renderRates(rates: RatesFile | null, env: PageEnv): TeletextPage {
  if (rates === null) {
    return renderOffline({
      pageNumber: 500,
      title: 'RATES  500',
      titleColour: 'Yellow',
      fastext: { ...FASTEXT },
    });
  }

  const rows = new Map<number, RowSpec>([
    [1, titleRow('RATES  500', 'Yellow')],
    [3, bandRow('Green')],
    [5, textRow('1 UNIT IN TAJIK SOMONI', 'Cyan')],
    [14, textRow('1 US DOLLAR IN', 'Cyan')],
    [16, pairRow(rates.r, USD_PAIRS.slice(0, 3))],
    [17, pairRow(rates.r, USD_PAIRS.slice(3, 6))],
  ]);

  TJS_ROWS.forEach((spec, i) => {
    rows.set(7 + i, formatRateRow(spec, rates));
  });

  const updatedMs = Date.parse(rates.updated);
  const hm = Number.isFinite(updatedMs) ? formatHm(updatedMs, env.tzOffsetMin) : '--:--';
  rows.set(19, textRow(`Data: open.er-api.com  Updated ${hm}`, 'Green'));
  rows.set(20, textRow('Rates are indicative, not for trading', 'Red'));
  if (isStale(rates, env)) rows.set(21, staleLine(rates, env));

  return composePage(
    { pageNumber: 500, serviceName: 'PAGE 100' },
    assemble(rows),
    { ...FASTEXT },
  );
}
