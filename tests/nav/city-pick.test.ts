/**
 * tests/nav/city-pick.test.ts
 *
 * City selection on page 401 (US-06), task 78 of
 * .kiro/specs/content-pages/tasks.md. The suite stays dormant until
 * src/nav/city-pick.ts exists.
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { loadIfPresent } from '../helpers/when-present.ts';

// ---------------------------------------------------------------------------
// Local interface for the subject
// ---------------------------------------------------------------------------

interface CityPickExports {
  readonly cityFromTimeout: (page: number, buffer: string, cityCount: number) => number | null;
}

const subject = await loadIfPresent<CityPickExports>('/src/nav/city-pick.ts');

/** Reference model of the rule, written independently of the subject. */
function expected(page: number, buffer: string, cityCount: number): number | null {
  if (page !== 401) return null;
  if (!/^[0-9]$/.test(buffer)) return null;
  const digit = Number(buffer);
  if (digit < 1 || digit > cityCount) return null;
  return digit - 1;
}

describe.runIf(subject !== null)('cityFromTimeout', () => {
  const cityFromTimeout = (page: number, buffer: string, cityCount: number): number | null => {
    if (subject === null) throw new Error('subject missing');
    return subject.cityFromTimeout(page, buffer, cityCount);
  };

  it('returns digit - 1 for each digit 1..9 on page 401 with nine cities', () => {
    for (let d = 1; d <= 9; d++) {
      expect(cityFromTimeout(401, String(d), 9)).toBe(d - 1);
    }
  });

  it('returns digit - 1 for the last valid digit when fewer cities are listed', () => {
    expect(cityFromTimeout(401, '1', 3)).toBe(0);
    expect(cityFromTimeout(401, '3', 3)).toBe(2);
  });

  it('returns null for an empty buffer', () => {
    expect(cityFromTimeout(401, '', 9)).toBeNull();
  });

  it('returns null for two digits', () => {
    expect(cityFromTimeout(401, '12', 9)).toBeNull();
    expect(cityFromTimeout(401, '40', 9)).toBeNull();
  });

  it('returns null for three digits', () => {
    expect(cityFromTimeout(401, '400', 9)).toBeNull();
  });

  it('returns null for digit 0', () => {
    expect(cityFromTimeout(401, '0', 9)).toBeNull();
  });

  it('returns null for a digit above cityCount', () => {
    expect(cityFromTimeout(401, '4', 3)).toBeNull();
    expect(cityFromTimeout(401, '9', 8)).toBeNull();
  });

  it('returns null for every digit when cityCount is 0', () => {
    for (let d = 0; d <= 9; d++) {
      expect(cityFromTimeout(401, String(d), 0)).toBeNull();
    }
  });

  it('returns null on pages other than 401', () => {
    for (const page of [0, 100, 400, 402, 500, 666, 999]) {
      expect(cityFromTimeout(page, '3', 9)).toBeNull();
    }
  });

  it('property: matches the rule for any page 0..999, buffer "".."999" and cityCount', () => {
    const buffers = fc.oneof(
      fc.constant(''),
      fc.integer({ min: 0, max: 9 }).map(String),
      fc.integer({ min: 0, max: 99 }).map((n) => String(n).padStart(2, '0')),
      fc.integer({ min: 0, max: 999 }).map(String),
      fc.integer({ min: 0, max: 999 }).map((n) => String(n).padStart(3, '0')),
    );
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 999 }),
        buffers,
        fc.integer({ min: 0, max: 9 }),
        (page, buffer, cityCount) => {
          const result = cityFromTimeout(page, buffer, cityCount);
          expect(result).toBe(expected(page, buffer, cityCount));
          if (result !== null) {
            expect(page).toBe(401);
            expect(buffer).toHaveLength(1);
            expect(result).toBeGreaterThanOrEqual(0);
            expect(result).toBeLessThan(cityCount);
          }
        },
      ),
      { numRuns: 200 },
    );
  });

  it('property: page 401 with a single digit 1..cityCount is the only non-null case', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 999 }),
        fc.integer({ min: 0, max: 999 }).map(String),
        (page, buffer) => {
          const result = cityFromTimeout(page, buffer, 9);
          const shouldPick = page === 401 && buffer.length === 1 && buffer !== '0';
          expect(result !== null).toBe(shouldPick);
        },
      ),
      { numRuns: 200 },
    );
  });
});
