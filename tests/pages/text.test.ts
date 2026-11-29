/**
 * tests/pages/text.test.ts
 *
 * Text helpers for the content pages, tasks 16 and 66 of
 * .kiro/specs/content-pages/tasks.md.
 * Part 1: sanitise, formatHm, pad3, isStale, staleLine.
 * Part 2: wrapWords, wrapHeadline, formatTemp.
 * Each suite stays dormant until its function exists in src/pages/text.ts.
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
  readonly wrapWords: (text: string, width: number) => string[];
  readonly wrapHeadline: (text: string) => string[];
  readonly formatTemp: (n: number) => string;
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

// ---------------------------------------------------------------------------
// Part 2: wrapWords, wrapHeadline, formatTemp (task 66)
// Probes keep these suites dormant until task 67 adds the functions.
// ---------------------------------------------------------------------------

const hasWrapWords = subject !== null && typeof subject.wrapWords === 'function';
const hasWrapHeadline = subject !== null && typeof subject.wrapHeadline === 'function';
const hasFormatTemp = subject !== null && typeof subject.formatTemp === 'function';

describe.runIf(hasWrapWords)('wrapWords', () => {
  it('keeps short text on one line', () => {
    expect(t().wrapWords('one two three', 40)).toEqual(['one two three']);
  });

  it('breaks at spaces, filling lines greedily', () => {
    expect(t().wrapWords('one two three', 7)).toEqual(['one two', 'three']);
  });

  it('allows a line of exactly the given width', () => {
    expect(t().wrapWords('abc def', 7)).toEqual(['abc def']);
    expect(t().wrapWords('abc def', 6)).toEqual(['abc', 'def']);
  });

  it('never cuts a word that fits the width, and keeps word order (property)', () => {
    const word = fc.string({ unit: fc.constantFrom('a', 'b', 'c', 'd', 'e', 'f'), minLength: 1, maxLength: 10 });
    fc.assert(
      fc.property(fc.array(word, { minLength: 1, maxLength: 30 }), fc.integer({ min: 10, max: 40 }), (words, width) => {
        const lines = t().wrapWords(words.join(' '), width);
        for (const line of lines) {
          expect(line.length).toBeLessThanOrEqual(width);
          expect(line).toBe(line.trim());
        }
        expect(lines.join(' ')).toBe(words.join(' '));
      }),
      { numRuns: 200 },
    );
  });
});

describe.runIf(hasWrapHeadline)('wrapHeadline', () => {
  it('keeps a short headline on one line', () => {
    expect(t().wrapHeadline('Talks resume on water deal')).toEqual(['Talks resume on water deal']);
  });

  it('wraps at 40 columns without cutting a word', () => {
    // Six 5-letter words fill 35 columns; a seventh would need 41.
    const text = Array.from({ length: 12 }, () => 'alpha').join(' ');
    const lines = t().wrapHeadline(text);
    expect(lines).toEqual([Array(6).fill('alpha').join(' '), Array(6).fill('alpha').join(' ')]);
  });

  it('gives at most 3 lines of at most 40 characters', () => {
    const text = Array.from({ length: 60 }, (_, i) => `word${i}`).join(' ');
    const lines = t().wrapHeadline(text);
    expect(lines.length).toBeLessThanOrEqual(3);
    for (const line of lines) {
      expect(line.length).toBeLessThanOrEqual(40);
    }
  });

  it('ends the third line at a whole word plus "..."', () => {
    const text = Array.from({ length: 20 }, () => 'alpha').join(' ');
    const lines = t().wrapHeadline(text);
    expect(lines).toHaveLength(3);
    const third = lines[2] ?? '';
    expect(third.endsWith('...')).toBe(true);
    const body = third.slice(0, -3);
    expect(body.length).toBeLessThanOrEqual(37);
    expect(body.length).toBeGreaterThan(0);
    for (const w of body.split(' ')) {
      expect(w).toBe('alpha');
    }
  });

  it('does not add "..." when the text fits in 3 lines', () => {
    const text = Array.from({ length: 18 }, () => 'alpha').join(' ');
    const lines = t().wrapHeadline(text);
    expect(lines).toHaveLength(3);
    expect(lines.join(' ')).toBe(text);
  });

  it('cuts a word over 40 characters at 37 plus "..."', () => {
    expect(t().wrapHeadline('x'.repeat(50))).toEqual(['x'.repeat(37) + '...']);
  });

  it('puts a long word on its own line after earlier words', () => {
    expect(t().wrapHeadline(`hi ${'y'.repeat(45)}`)).toEqual(['hi', 'y'.repeat(37) + '...']);
  });

  it('sanitises its input first', () => {
    expect(t().wrapHeadline('  caf\u00E9   \u201Cok\u201D  ')).toEqual(['caf "ok"']);
  });

  const checkInvariants = (s: string): void => {
    const lines = t().wrapHeadline(s);
    expect(lines.length).toBeLessThanOrEqual(3);
    for (const line of lines) {
      expect(line.length).toBeLessThanOrEqual(40);
      expect(line.startsWith(' ')).toBe(false);
      expect(line.endsWith(' ')).toBe(false);
    }
    if (!lines.some((l) => l.includes('...'))) {
      expect(lines.join(' ')).toBe(t().sanitise(s));
    }
  };

  it('keeps lines within 40 columns, trimmed, and lossless without "..." (binary strings)', () => {
    fc.assert(fc.property(fc.string({ unit: 'binary' }), checkInvariants), { numRuns: 300 });
  });

  it('keeps lines within 40 columns, trimmed, and lossless without "..." (full Unicode)', () => {
    fc.assert(fc.property(fc.string({ unit: 'grapheme' }), checkInvariants), { numRuns: 300 });
  });
});

describe.runIf(hasFormatTemp)('formatTemp', () => {
  it('prefixes positive values with +', () => {
    expect(t().formatTemp(7)).toBe('+7C');
  });

  it('prefixes negative values with -', () => {
    expect(t().formatTemp(-2)).toBe('-2C');
  });

  it('prints zero as +0C', () => {
    expect(t().formatTemp(0)).toBe('+0C');
  });

  it('matches [+-]d{1,2}C and parses back for -99..99 (property)', () => {
    fc.assert(
      fc.property(fc.integer({ min: -99, max: 99 }), (n) => {
        const out = t().formatTemp(n);
        expect(out).toMatch(/^[+-]\d{1,2}C$/);
        expect(Number(out.slice(0, -1))).toBe(n);
      }),
    );
  });
});
