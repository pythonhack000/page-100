/**
 * Page router for the teletext service.
 *
 * Pure TypeScript. No DOM access, no timers, no global mutation.
 * Strict mode + noUncheckedIndexedAccess throughout.
 *
 * Implements US-02 from .kiro/specs/navigation/requirements.md
 * and the Router section of .kiro/specs/navigation/design.md.
 * Extended by US-01 of .kiro/specs/content-pages/requirements.md
 * (section 6 of its design.md): not-found header, hidden page 999 and
 * `currentPage`.
 *
 * Timer ownership (startCycling / stopCycling) lives in main.ts;
 * this module only signals intent via RouterResult fields.
 */

import type { TeletextPage } from '../renderer/types.ts';

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export interface PageModule {
  readonly pageNumber: number;   // 0 (sentinel / not-found), 100–899, or 999
  readonly subpageCount: number; // ≥ 1
  /**
   * `requested` is the page number the viewer asked for. Only the not-found
   * module uses it; every other module ignores it.
   */
  readonly load: (subpage: number, requested?: number) => TeletextPage;
}

export interface RouterState {
  readonly currentPage: number;
  readonly subpageIndex: number; // 1-based, 1 ≤ subpageIndex ≤ subpageCount
}

export interface RouterResult {
  readonly state: RouterState;
  readonly page: TeletextPage;
  readonly subpageNotation: string; // e.g. '2/3' or '1/1'
  readonly startCycling: boolean;   // true → main.ts starts an 8 000 ms interval
  readonly stopCycling: boolean;    // true → main.ts clears the current interval
}

/** Page numbers that are routable only after they are unlocked. */
export const HIDDEN_PAGES: readonly number[] = [999];

export interface NavigateOptions {
  /** Hidden pages the viewer has unlocked this session. */
  readonly unlocked?: ReadonlySet<number>;
}

// ---------------------------------------------------------------------------
// createRegistry
// ---------------------------------------------------------------------------

function isAllowedPageNumber(n: number): boolean {
  return n === 0 || (n >= 100 && n <= 899) || HIDDEN_PAGES.includes(n);
}

/**
 * Validates and indexes an array of page modules into an immutable map keyed
 * by pageNumber.
 *
 * Rules:
 * - pageNumber must be 0 (the not-found sentinel), 100–899, or 999.
 * - subpageCount must be ≥ 1.
 * - When two modules share the same pageNumber the last one wins.
 *
 * Throws `RangeError` for any validation failure.
 */
export function createRegistry(
  modules: readonly PageModule[],
): ReadonlyMap<number, PageModule> {
  const map = new Map<number, PageModule>();

  for (const mod of modules) {
    if (!isAllowedPageNumber(mod.pageNumber)) {
      throw new RangeError(
        `PageModule.pageNumber must be 0, 100–899 or 999; got ${mod.pageNumber}`,
      );
    }
    if (mod.subpageCount < 1) {
      throw new RangeError(
        `PageModule.subpageCount must be ≥ 1; got ${mod.subpageCount} for page ${mod.pageNumber}`,
      );
    }
    // Last-wins: simply overwrite any existing entry with the same key.
    map.set(mod.pageNumber, mod);
  }

  return map as ReadonlyMap<number, PageModule>;
}

// ---------------------------------------------------------------------------
// initialRouterState
// ---------------------------------------------------------------------------

/** Returns the initial router state for a given start page. */
export function initialRouterState(startPage: number): RouterState {
  return { currentPage: startPage, subpageIndex: 1 };
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

function getSentinel(registry: ReadonlyMap<number, PageModule>): PageModule {
  const sentinel = registry.get(0);
  if (sentinel === undefined) {
    throw new RangeError(
      'No not-found sentinel (pageNumber 0) registered in the registry.',
    );
  }
  return sentinel;
}

/**
 * Resolves the page module for `pageNumber`.
 *
 * - 100–899 and registered: that module.
 * - 999, present in `unlocked` and registered: that module.
 * - Everything else (0–99, 900–998, 1000+, unregistered, locked 999) falls
 *   back to the not-found sentinel (registered under 0).
 *
 * Throws `RangeError` if no sentinel (0) is registered — that is a
 * programming error in main.ts.
 */
function resolveModule(
  registry: ReadonlyMap<number, PageModule>,
  pageNumber: number,
  unlocked?: ReadonlySet<number>,
): PageModule {
  const routable =
    (pageNumber >= 100 && pageNumber <= 899) ||
    (HIDDEN_PAGES.includes(pageNumber) && unlocked?.has(pageNumber) === true);
  if (routable) {
    const mod = registry.get(pageNumber);
    if (mod !== undefined) {
      return mod;
    }
  }
  return getSentinel(registry);
}

/**
 * Resolves the module for a page the viewer is already on. A visited hidden
 * page does not need to be unlocked again.
 */
function resolveCurrent(
  registry: ReadonlyMap<number, PageModule>,
  pageNumber: number,
): PageModule {
  return registry.get(pageNumber) ?? getSentinel(registry);
}

function buildNotation(subpageIndex: number, subpageCount: number): string {
  return `${subpageIndex}/${subpageCount}`;
}

// ---------------------------------------------------------------------------
// navigateTo
// ---------------------------------------------------------------------------

/**
 * Navigates to `pageNumber`. Always resets subpageIndex to 1 and signals
 * `stopCycling`. Signals `startCycling` only when the resolved page has more
 * than one subpage. The requested number is passed to `load` so the not-found
 * page can show it.
 */
export function navigateTo(
  state: RouterState,
  registry: ReadonlyMap<number, PageModule>,
  pageNumber: number,
  options?: NavigateOptions,
): RouterResult {
  const mod = resolveModule(registry, pageNumber, options?.unlocked);
  const newState: RouterState = {
    currentPage: mod.pageNumber,
    subpageIndex: 1,
  };
  const page = mod.load(1, pageNumber);
  return {
    state: newState,
    page,
    subpageNotation: buildNotation(1, mod.subpageCount),
    startCycling: mod.subpageCount > 1,
    stopCycling: true,
  };
}

// ---------------------------------------------------------------------------
// advance
// ---------------------------------------------------------------------------

/**
 * Advances the subpage index by one, wrapping from `subpageCount` back to 1.
 * Does not change `currentPage`. Does not signal start/stopCycling (the
 * interval in main.ts keeps running).
 */
export function advance(
  state: RouterState,
  registry: ReadonlyMap<number, PageModule>,
): RouterResult {
  const mod = resolveCurrent(registry, state.currentPage);
  const nextIndex =
    state.subpageIndex >= mod.subpageCount ? 1 : state.subpageIndex + 1;
  const newState: RouterState = {
    currentPage: state.currentPage,
    subpageIndex: nextIndex,
  };
  const page = mod.load(nextIndex, state.currentPage);
  return {
    state: newState,
    page,
    subpageNotation: buildNotation(nextIndex, mod.subpageCount),
    startCycling: false,
    stopCycling: false,
  };
}

// ---------------------------------------------------------------------------
// currentPage
// ---------------------------------------------------------------------------

/**
 * Loads the page for the current router state without changing the state.
 * For the not-found sentinel (currentPage 0) the requested number passed to
 * `load` is 0.
 */
export function currentPage(
  state: RouterState,
  registry: ReadonlyMap<number, PageModule>,
): TeletextPage {
  const mod = resolveCurrent(registry, state.currentPage);
  return mod.load(state.subpageIndex, state.currentPage);
}

// ---------------------------------------------------------------------------
// getSubpageNotation
// ---------------------------------------------------------------------------

/**
 * Returns the `n/N` notation string for the current router state.
 * Pure read — no state change.
 */
export function getSubpageNotation(
  state: RouterState,
  registry: ReadonlyMap<number, PageModule>,
): string {
  const mod = resolveCurrent(registry, state.currentPage);
  return buildNotation(state.subpageIndex, mod.subpageCount);
}
