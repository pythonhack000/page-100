/**
 * src/nav/session.ts
 *
 * Session state: REVEAL toggle, hidden page 999 unlock, pages-viewed counter
 * and first-visit storage (US-10, US-11).
 *
 * Pure TypeScript. No DOM access and no timers. Storage is passed in by the
 * caller, and every storage call is wrapped in try/catch.
 */

/** Page whose REVEAL unlocks the hidden page. */
const HAUNTED_PAGE = 666;

/** Hidden page unlocked by REVEAL on the haunted page. */
const HIDDEN_PAGE = 999;

/** localStorage key for the first-visit time (epoch milliseconds). */
const FIRST_VISIT_KEY = 'page100.firstVisit';

export interface SessionState {
  readonly reveal: boolean;
  /** Contains 999 once REVEAL was turned on while page 666 was shown. */
  readonly unlocked: ReadonlySet<number>;
  readonly pagesViewed: number;
  readonly firstVisitMs: number;
}

export function initialSession(firstVisitMs: number): SessionState {
  return {
    reveal: false,
    unlocked: new Set<number>(),
    pagesViewed: 0,
    firstVisitMs,
  };
}

/**
 * Flips reveal mode. Turning reveal on while `currentPage` is 666 adds 999 to
 * `unlocked`. `unlocked` never shrinks.
 */
export function toggleReveal(s: SessionState, currentPage: number): SessionState {
  const reveal = !s.reveal;
  if (reveal && currentPage === HAUNTED_PAGE && !s.unlocked.has(HIDDEN_PAGE)) {
    return { ...s, reveal, unlocked: new Set<number>([...s.unlocked, HIDDEN_PAGE]) };
  }
  return { ...s, reveal };
}

/** Called once per page view: turns reveal off and counts the view. */
export function onNavigate(s: SessionState): SessionState {
  return { ...s, reveal: false, pagesViewed: s.pagesViewed + 1 };
}

/**
 * Returns the stored first-visit time, or writes and returns `nowMs` on the
 * first visit. Returns `nowMs` when storage is `null` or any call throws.
 */
export function readFirstVisit(
  storage: Pick<Storage, 'getItem' | 'setItem'> | null,
  nowMs: number,
): number {
  if (storage === null) {
    return nowMs;
  }

  try {
    const stored = storage.getItem(FIRST_VISIT_KEY);
    if (stored !== null) {
      const parsed = Number(stored);
      if (Number.isFinite(parsed) && parsed > 0) {
        return parsed;
      }
    }
  } catch {
    return nowMs;
  }

  try {
    storage.setItem(FIRST_VISIT_KEY, String(nowMs));
  } catch {
    // Storage is unavailable; the session start time is used.
  }
  return nowMs;
}
