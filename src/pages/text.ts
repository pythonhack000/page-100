/**
 * src/pages/text.ts
 *
 * Text helpers for the content pages (US-13): sanitise, formatHm, pad3,
 * isStale, staleLine.
 *
 * Pure: no DOM access, no timers, no clock reads. The current time and time
 * zone arrive through `PageEnv`.
 */

import type { FileMeta, PageEnv } from '../data/types.ts';
import type { RowSpec } from '../renderer/types.ts';
import { textRow } from './rows.ts';

const MINUTE_MS = 60_000;
const STALE_AFTER_MS = 6 * 3_600_000;

const TYPOGRAPHIC: Readonly<Record<string, string>> = {
  '\u2018': "'",
  '\u2019': "'",
  '\u201A': "'",
  '\u201B': "'",
  '\u201C': '"',
  '\u201D': '"',
  '\u201E': '"',
  '\u2013': '-',
  '\u2014': '-',
  '\u2012': '-',
  '\u2015': '-',
  '\u2212': '-',
  '\u2026': '...',
  '\u00A0': ' ',
};

/**
 * Reduces text to printable ASCII (0x20-0x7E). Typographic quotes and dashes
 * map to ASCII, other non-ASCII and control characters are dropped, runs of
 * whitespace collapse to one space, and the result is trimmed.
 */
export function sanitise(s: string): string {
  const mapped = s.replace(/[\u2018-\u201E\u2012-\u2015\u2212\u2026\u00A0]/g, (c) => TYPOGRAPHIC[c] ?? '');
  const spaced = mapped.replace(/[\t\n\r\f\v]/g, ' ');
  const ascii = spaced.replace(/[^\x20-\x7E]/g, '');
  return ascii.replace(/ {2,}/g, ' ').trim();
}

/** 'HH:MM' of `epochMs` shifted by `tzOffsetMin` minutes east of UTC. */
export function formatHm(epochMs: number, tzOffsetMin: number): string {
  const d = new Date(epochMs + tzOffsetMin * MINUTE_MS);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

/** Three-digit page number, clamped to 0..999. */
export function pad3(n: number): string {
  const clamped = Math.min(999, Math.max(0, Math.trunc(n)));
  return String(clamped).padStart(3, '0');
}

/** True when the file is flagged stale or was written more than 6 hours ago. */
export function isStale(meta: FileMeta, env: PageEnv): boolean {
  if (meta.stale) return true;
  const updatedMs = Date.parse(meta.updated);
  if (!Number.isFinite(updatedMs)) return true;
  return env.now - updatedMs > STALE_AFTER_MS;
}

/** Red row `Feed down - data from HH:MM`, time in the viewer's zone. */
export function staleLine(meta: FileMeta, env: PageEnv): RowSpec {
  const updatedMs = Date.parse(meta.updated);
  const hm = Number.isFinite(updatedMs) ? formatHm(updatedMs, env.tzOffsetMin) : '--:--';
  return textRow(`Feed down - data from ${hm}`, 'Red');
}
