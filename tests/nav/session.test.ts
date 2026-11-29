/**
 * tests/nav/session.test.ts
 *
 * Session state: REVEAL toggle, hidden page 999 unlock, pages-viewed counter
 * and first-visit storage (US-10, US-11), task 30 of
 * .kiro/specs/content-pages/tasks.md. The suite stays dormant until
 * src/nav/session.ts exists.
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { loadIfPresent } from '../helpers/when-present.ts';

// ---------------------------------------------------------------------------
// Local interface for the subject
// ---------------------------------------------------------------------------

interface SessionState {
  readonly reveal: boolean;
  readonly unlocked: ReadonlySet<number>;
  readonly pagesViewed: number;
  readonly firstVisitMs: number;
}

type FakeStorage = { getItem(key: string): string | null; setItem(key: string, value: string): void };

interface SessionExports {
  readonly initialSession: (firstVisitMs: number) => SessionState;
  readonly toggleReveal: (s: SessionState, currentPage: number) => SessionState;
  readonly onNavigate: (s: SessionState) => SessionState;
  readonly readFirstVisit: (storage: FakeStorage | null, nowMs: number) => number;
}

const subject = await loadIfPresent<SessionExports>('/src/nav/session.ts');

const STORAGE_KEY = 'page100.firstVisit';

/** In-memory storage that records writes. */
function memoryStorage(initial?: string): { storage: FakeStorage; data: Map<string, string> } {
  const data = new Map<string, string>();
  if (initial !== undefined) {
    data.set(STORAGE_KEY, initial);
  }
  const storage: FakeStorage = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
  return { storage, data };
}

describe.runIf(subject !== null)('session state', () => {
  const s = subject as SessionExports;

  describe('initialSession', () => {
    it('starts with reveal off, nothing unlocked and the first-visit time', () => {
      const state = s.initialSession(1234);
      expect(state.reveal).toBe(false);
      expect(state.unlocked.size).toBe(0);
      expect(state.firstVisitMs).toBe(1234);
      expect(state.pagesViewed).toBeGreaterThanOrEqual(0);
    });
  });

  describe('toggleReveal', () => {
    it('turns reveal on, then off', () => {
      const on = s.toggleReveal(s.initialSession(0), 100);
      expect(on.reveal).toBe(true);
      const off = s.toggleReveal(on, 100);
      expect(off.reveal).toBe(false);
    });

    it('unlocks 999 when reveal turns on while the current page is 666', () => {
      const on = s.toggleReveal(s.initialSession(0), 666);
      expect(on.reveal).toBe(true);
      expect(on.unlocked.has(999)).toBe(true);
    });

    it('does not unlock 999 when reveal turns on at any other page', () => {
      for (const page of [0, 100, 101, 400, 665, 667, 777, 888, 999]) {
        const on = s.toggleReveal(s.initialSession(0), page);
        expect(on.reveal).toBe(true);
        expect(on.unlocked.has(999)).toBe(false);
      }
    });

    it('does not unlock 999 when reveal turns off at 666', () => {
      const on = s.toggleReveal(s.initialSession(0), 100);
      const off = s.toggleReveal(on, 666);
      expect(off.reveal).toBe(false);
      expect(off.unlocked.has(999)).toBe(false);
    });

    it('keeps 999 unlocked after reveal turns off', () => {
      const on = s.toggleReveal(s.initialSession(0), 666);
      const off = s.toggleReveal(on, 666);
      expect(off.reveal).toBe(false);
      expect(off.unlocked.has(999)).toBe(true);
    });

    it('keeps 999 unlocked when reveal is toggled later at another page', () => {
      const on = s.toggleReveal(s.initialSession(0), 666);
      const later = s.toggleReveal(s.toggleReveal(on, 100), 100);
      expect(later.unlocked.has(999)).toBe(true);
    });
  });

  describe('onNavigate', () => {
    it('turns reveal off', () => {
      const on = s.toggleReveal(s.initialSession(0), 100);
      expect(s.onNavigate(on).reveal).toBe(false);
    });

    it('adds 1 to pagesViewed', () => {
      const start = s.initialSession(0);
      const next = s.onNavigate(start);
      expect(next.pagesViewed).toBe(start.pagesViewed + 1);
      expect(s.onNavigate(next).pagesViewed).toBe(start.pagesViewed + 2);
    });

    it('keeps unlocked and firstVisitMs', () => {
      const on = s.toggleReveal(s.initialSession(777), 666);
      const next = s.onNavigate(on);
      expect(next.unlocked.has(999)).toBe(true);
      expect(next.firstVisitMs).toBe(777);
    });
  });

  describe('readFirstVisit', () => {
    it('returns the stored value', () => {
      const { storage } = memoryStorage('1700000000000');
      expect(s.readFirstVisit(storage, 1800000000000)).toBe(1700000000000);
    });

    it('writes nowMs on the first visit and returns it', () => {
      const { storage, data } = memoryStorage();
      expect(s.readFirstVisit(storage, 1800000000000)).toBe(1800000000000);
      expect(data.get(STORAGE_KEY)).toBe('1800000000000');
    });

    it('returns the same value on a second call', () => {
      const { storage } = memoryStorage();
      const first = s.readFirstVisit(storage, 1000);
      expect(s.readFirstVisit(storage, 2000)).toBe(first);
    });

    it('returns nowMs for null storage', () => {
      expect(s.readFirstVisit(null, 4242)).toBe(4242);
    });

    it('returns nowMs when storage throws on read', () => {
      const storage: FakeStorage = {
        getItem: () => {
          throw new Error('denied');
        },
        setItem: () => {},
      };
      expect(s.readFirstVisit(storage, 4242)).toBe(4242);
    });

    it('returns nowMs when storage throws on write', () => {
      const storage: FakeStorage = {
        getItem: () => null,
        setItem: () => {
          throw new Error('quota');
        },
      };
      expect(s.readFirstVisit(storage, 4242)).toBe(4242);
    });

    it('returns nowMs when storage throws on both read and write', () => {
      const storage: FakeStorage = {
        getItem: () => {
          throw new Error('denied');
        },
        setItem: () => {
          throw new Error('denied');
        },
      };
      expect(s.readFirstVisit(storage, 4242)).toBe(4242);
    });
  });

  describe('properties', () => {
    type Step = { kind: 'toggle'; page: number } | { kind: 'nav' };

    const stepArb: fc.Arbitrary<Step> = fc.oneof(
      fc.record({
        kind: fc.constant('toggle' as const),
        page: fc.oneof(fc.constant(666), fc.integer({ min: 0, max: 999 })),
      }),
      fc.constant({ kind: 'nav' as const }),
    );

    it('unlocked never shrinks, pagesViewed never decreases, reveal is off after onNavigate', () => {
      fc.assert(
        fc.property(fc.array(stepArb, { maxLength: 60 }), (steps) => {
          let state = s.initialSession(0);
          for (const step of steps) {
            const before = state;
            state = step.kind === 'toggle' ? s.toggleReveal(state, step.page) : s.onNavigate(state);
            for (const page of before.unlocked) {
              expect(state.unlocked.has(page)).toBe(true);
            }
            expect(state.pagesViewed).toBeGreaterThanOrEqual(before.pagesViewed);
            if (step.kind === 'nav') {
              expect(state.reveal).toBe(false);
            }
          }
        }),
      );
    });
  });
});
