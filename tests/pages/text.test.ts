/**
 * tests/pages/text.test.ts
 *
 * Text helpers for the content pages (part 1), task 16 of
 * .kiro/specs/content-pages/tasks.md: sanitise, formatHm, pad3, isStale,
 * staleLine. The suite stays dormant until src/pages/text.ts exists.
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { loadIfPresent } from '../helpers/when-present.ts';
import type { RowSpec } from '../../src/renderer/types.ts';
import type { FileMeta, PageEnv } from '../../src/data/types.ts';

// ---------------------------------------------------------------------------
// Local interface for the subject
// ---------------------------------------------------------------------------

interface TextExports {
  readonly sanitise: (s: string) => string;
  readonly formatHm: (epochMs: number, tzOffsetMin: number) => string;
  readonly pad3: (n: number) => string;
  readonly isStale: (meta: FileMeta, env: PageEnv) => boolean;
  readonly staleLine: (meta: FileMeta, env: PageEnv) => RowSpec;
}

const subject = await loadIfPresent<TextExports>('/src/pages/text.ts');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const HOUR_MS = 3_600_000;
const NOW = Date.parse('2026-11-29T20:00:00Z');

function meta(updated: string, stale: boolean): FileMeta {
  return { v: 1, updated, stale };
}

function env(now: number, tzOffsetMin = 0): PageEnv {
  return { now, tzOffsetMin };
}

/** ISO string (second precision, UTC) for `hours` before `NOW`. */
function hoursBefore(hours: number): string {
  return new Date(NOW - hours * HOUR_MS).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

/** All characters of a row, one per cell. */
function rowText(row: RowSpec): string {
  let s = '';
  for (const cell of row.cells) {
    s += cell.kind !== 'mosaic' && 'char' in cell && cell.char !== undefined ? cell.char : ' ';
  }
  return s;
}

function t(): TextExports {
  if (subject === null) {
    throw new Error('src/pages/text.ts is not present');
  }
  return subject;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe.runIf(subject !== null)('sanitise', () => {
  it('leaves plain printable ASCII unchanged', () => {
    expect(t().sanitise('Talks resume on water deal')).toBe('Talks resume on water deal');
  });

  it('maps typographic single and double quotes to ASCII', () => {
    expect(t().sanitise('\u2018a\u2019 \u201Cb\u201D')).toBe('\'a\' "b"');
  });

  it('maps en and em dashes to a hyphen', () => {
    expect(t().sanitise('a\u2013b\u2014c')).toBe('a-b-c');
  });

  it('drops other non-ASCII and control characters', () => {
    expect(t().sanitise('caf\u00E9\u0007 \u{1F600}ok')).toBe('caf ok');
  });

  it('collapses whitespace and trims', () => {
    expect(t().sanitise('  a \t\n  b  ')).toBe('a b');
  });

  it('keeps only characters in 0x20-0x7E with no double spaces (property)', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'binary' }), (s) => {
        const out = t().sanitise(s);
        expect(out).toMatch(/^[\x20-\x7E]*$/);
        expect(out).not.toMatch(/ {2}/);
        expect(out).toBe(out.trim());
      }),
      { numRuns: 200 },
    );
  });

  it('is idempotent (property over full Unicode)', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'grapheme' }), (s) => {
        const once = t().sanitise(s);
        expect(t().sanitise(once)).toBe(once);
      }),
      { numRuns: 200 },
    );
  });
});

describe.runIf(subject !== null)('formatHm', () => {
  it('formats UTC time with a zero offset', () => {
    expect(t().formatHm(Date.parse('2026-11-29T15:30:00Z'), 0)).toBe('15:30');
  });

  it('applies a positive offset (Dushanbe, +300)', () => {
    expect(t().formatHm(Date.parse('2026-11-29T15:30:00Z'), 300)).toBe('20:30');
  });

  it('applies a negative offset', () => {
    expect(t().formatHm(Date.parse('2026-11-29T15:30:00Z'), -330)).toBe('10:00');
  });

  it('wraps past midnight in both directions', () => {
    expect(t().formatHm(Date.parse('2026-11-29T23:30:00Z'), 60)).toBe('00:30');
    expect(t().formatHm(Date.parse('2026-11-29T00:15:00Z'), -30)).toBe('23:45');
  });

  it('zero-pads hours and minutes', () => {
    expect(t().formatHm(Date.parse('2026-11-29T05:07:00Z'), 0)).toBe('05:07');
  });
});

describe.runIf(subject !== null)('pad3', () => {
  it('pads to three digits', () => {
    expect(t().pad3(7)).toBe('007');
    expect(t().pad3(42)).toBe('042');
    expect(t().pad3(123)).toBe('123');
    expect(t().pad3(0)).toBe('000');
  });

  it('clamps to 0..999', () => {
    expect(t().pad3(-5)).toBe('000');
    expect(t().pad3(1000)).toBe('999');
    expect(t().pad3(54321)).toBe('999');
  });
});

describe.runIf(subject !== null)('isStale', () => {
  it('is true when the stale flag is set, even for fresh data', () => {
    expect(t().isStale(meta(hoursBefore(0), true), env(NOW))).toBe(true);
  });

  it('is true when updated is 7 hours old', () => {
    expect(t().isStale(meta(hoursBefore(7), false), env(NOW))).toBe(true);
  });

  it('is false when updated is 5 hours old and the flag is clear', () => {
    expect(t().isStale(meta(hoursBefore(5), false), env(NOW))).toBe(false);
  });

  it('is false for data written just now', () => {
    expect(t().isStale(meta(hoursBefore(0), false), env(NOW))).toBe(false);
  });
});

describe.runIf(subject !== null)('staleLine', () => {
  const m = meta('2026-11-29T15:30:00Z', true);
  const e = env(Date.parse('2026-11-29T16:00:00Z'), 300);

  it('reads "Feed down - data from HH:MM" in the viewer time zone', () => {
    expect(rowText(t().staleLine(m, e)).trimEnd()).toBe('Feed down - data from 20:30');
  });

  it('draws every text character in Red', () => {
    const row = t().staleLine(m, e);
    const text = row.cells.filter((c) => c.kind !== 'mosaic' && 'char' in c && c.char !== ' ');
    expect(text.length).toBeGreaterThan(0);
    for (const cell of text) {
      expect(cell.fg).toBe('Red');
    }
  });

  it('is at most 40 columns wide', () => {
    expect(t().staleLine(m, e).cells.length).toBeLessThanOrEqual(40);
  });
});
