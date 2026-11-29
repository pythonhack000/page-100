/**
 * src/main.ts
 *
 * Entry point. Wires the DOM to the renderer and nav modules.
 * No business logic beyond event dispatch and timer management.
 *
 * Timer ownership (as specified in .kiro/specs/navigation/design.md):
 *   - Keypad timeout  : setTimeout  2 000 ms, owned here
 *   - Subpage cycling : setInterval 8 000 ms, owned here
 *   - Clock tick      : setInterval 1 000 ms, owned here (unconditional)
 */

import { mountGrid, renderPage, updateClock as domUpdateClock } from './renderer/dom-renderer.ts';
import {
  initialKeypadState,
  appendDigit,
  timeoutExpired,
  resetKeypad,
  type KeypadState,
} from './nav/keypad.ts';
import {
  createRegistry,
  initialRouterState,
  navigateTo,
  advance,
  currentPage,
  type RouterState,
} from './nav/router.ts';
import {
  initialSession,
  toggleReveal,
  onNavigate,
  readFirstVisit,
  type SessionState,
} from './nav/session.ts';
import {
  initialHistoryState,
  push as historyPush,
  back as historyBack,
  forward as historyForward,
  type HistoryState,
} from './nav/history.ts';
import {
  initialFastextState,
  activateSlot,
  type FastextState,
  type FastextColour,
} from './nav/fastext.ts';
import { formatDial } from './nav/dial.ts';
import { cityFromTimeout } from './nav/city-pick.ts';
import { p666 } from './pages/p666.ts';
import { DIAL_STEPS, stationLineHref } from './pages/p777.ts';
import { notFound } from './pages/not-found.ts';
import { formatHm } from './pages/text.ts';
import { buildModules, type SiteContext } from './pages/registry.ts';
import { loadSiteData } from './data/load.ts';
import type { SiteData } from './data/types.ts';
import type { TeletextPage } from './renderer/types.ts';

// ---------------------------------------------------------------------------
// Nav state
// ---------------------------------------------------------------------------

interface NavState {
  keypad:  KeypadState;
  router:  RouterState;
  history: HistoryState;
  fastext: FastextState;
}

// ---------------------------------------------------------------------------
// Startup
// ---------------------------------------------------------------------------

const START_PAGE = 100;

// Data starts as all null; loadSiteData fills it once (US-02).
let siteData: SiteData = { news: null, weather: null, rates: null, weights: null };

// Page 777 dialling state (US-09). Read by the registry through ctx.dial().
let dial: { step: number; blocked: boolean } = { step: 0, blocked: false };

// Selected weather city (US-06). In memory only; reload falls back to Dushanbe.
let cityIndex = 0;

const siteContext: SiteContext = {
  data:    () => siteData,
  city:    () => cityIndex,
  env:     () => ({ now: Date.now(), tzOffsetMin: -new Date().getTimezoneOffset() }),
  session: () => ({
    firstVisit: formatHm(session.firstVisitMs, -new Date().getTimezoneOffset()),
    pagesViewed: session.pagesViewed,
  }),
  dial:    () => dial,
};

const registry = createRegistry([notFound, p666, ...buildModules(siteContext)]);

/** Pages whose content depends on the data files. 666 is never reloaded. */
function isDataPage(page: number): boolean {
  return (
    page === 100 ||
    (page >= 101 && page <= 109) ||
    page === 400 ||
    page === 401 ||
    page === 500 ||
    page === 888
  );
}

const screenEl = document.getElementById('screen');

if (screenEl === null) throw new Error('Missing #screen element');

const screenHost: HTMLElement = screenEl;
const mounted = mountGrid(screenHost);

// ---------------------------------------------------------------------------
// Scaling
// ---------------------------------------------------------------------------

const SCREEN_SIZE = 480;

// Fit the fixed 480px screen inside the TV glass (#screen), not the window:
// the glass is narrower than the window on desktop and shares the phone
// screen with the remote.
function applyScale(): void {
  const { clientWidth, clientHeight } = screenHost;
  if (clientWidth === 0 || clientHeight === 0) return;
  const scale = Math.min(clientWidth, clientHeight) / SCREEN_SIZE;
  mounted.screen.style.transform = `scale(${scale})`;
  mounted.screen.style.transformOrigin = 'top center';
}

new ResizeObserver(applyScale).observe(screenHost);
applyScale();

// ---------------------------------------------------------------------------
// Nav state initialisation
// ---------------------------------------------------------------------------

let nav: NavState = {
  keypad:  initialKeypadState(),
  router:  initialRouterState(START_PAGE),
  history: initialHistoryState(START_PAGE),
  fastext: initialFastextState(),
};

// ---------------------------------------------------------------------------
// Session state (REVEAL, hidden page unlock, pages viewed)
// ---------------------------------------------------------------------------

// First visit is read once from localStorage. Access itself can throw
// (blocked storage), so it sits inside try/catch.
function readStoredFirstVisit(): number {
  const now = Date.now();
  try {
    return readFirstVisit(window.localStorage, now);
  } catch {
    return now;
  }
}

let session: SessionState = initialSession(readStoredFirstVisit());

/** Pages that never enter the history stack (besides the not-found sentinel). */
const NO_HISTORY_PAGES: readonly number[] = [0, 999];

// ---------------------------------------------------------------------------
// Timer handles (owned exclusively by main.ts)
// ---------------------------------------------------------------------------

let keypadTimeoutId: number | null = null;
let cycleIntervalId: number | null = null;
let dialIntervalId: number | null = null;
let dialOpenId: number | null = null;
let collapseId: number | null = null;

/** Clears the page 999 collapse timer and removes the collapse class. */
function stopCollapse(): void {
  if (collapseId !== null) {
    clearTimeout(collapseId);
    collapseId = null;
  }
  mounted.screen.classList.remove('tt-collapse');
}

/** After 6 s on page 999, collapses the screen unless reduced motion is set (US-10). */
function startCollapse(): void {
  stopCollapse();
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  collapseId = setTimeout(() => {
    collapseId = null;
    mounted.screen.classList.add('tt-collapse');
  }, 6000);
}

/** Clears the page 777 dialling interval and the pending tab open. */
function stopDial(): void {
  if (dialIntervalId !== null) {
    clearInterval(dialIntervalId);
    dialIntervalId = null;
  }
  if (dialOpenId !== null) {
    clearTimeout(dialOpenId);
    dialOpenId = null;
  }
}

/** Resets the dial and starts the 1 s steps and the 3 s tab open (US-09). */
function startDial(): void {
  stopDial();
  dial = { step: 0, blocked: false };

  dialIntervalId = setInterval(() => {
    dial = { ...dial, step: Math.min(dial.step + 1, DIAL_STEPS) };
    if (dial.step >= DIAL_STEPS && dialIntervalId !== null) {
      clearInterval(dialIntervalId);
      dialIntervalId = null;
    }
    renderCurrent();
  }, 1000);

  dialOpenId = setTimeout(() => {
    dialOpenId = null;
    const opened = window.open(stationLineHref(), '_blank', 'noopener,noreferrer');
    if (opened === null) {
      dial = { ...dial, blocked: true };
      renderCurrent();
    }
  }, DIAL_STEPS * 1000);
}

// ---------------------------------------------------------------------------
// Header cols 0-3 (dial display)
// ---------------------------------------------------------------------------

/** Row 0 columns 0-3 as last written by renderPage; null before first render. */
let shownHeader: string | null = null;

function captureHeader(page: TeletextPage): void {
  let text = '';
  for (let col = 0; col < 4; col++) {
    const cell = page.grid[col];
    text += cell !== undefined && cell.kind === 'text' ? cell.char : ' ';
  }
  shownHeader = text;
}

/** Writes four characters into row 0 columns 0-3 only; no re-render. */
function writeHeaderCols(text: string): void {
  for (let col = 0; col < 4; col++) {
    const mc = mounted.cells[col];
    const ch = text[col];
    if (mc === undefined || ch === undefined) continue;
    mc.span.textContent = ch;
  }
}

// ---------------------------------------------------------------------------
// Nav event types
// ---------------------------------------------------------------------------

type NavEvent =
  | { type: 'digit';          digit: string }
  | { type: 'keypadTimeout' }
  | { type: 'keypadReset' }
  | { type: 'navigate';       page: number }
  | { type: 'back' }
  | { type: 'forward' }
  | { type: 'fastext';        colour: FastextColour }
  | { type: 'subpageAdvance' }
  | { type: 'reveal' };

// ---------------------------------------------------------------------------
// loadPage: render a page number, update timers and history
// ---------------------------------------------------------------------------

function loadPage(pageNumber: number, addToHistory: boolean, countView = true): void {
  const result = navigateTo(nav.router, registry, pageNumber, { unlocked: session.unlocked });

  nav = { ...nav, router: result.state };

  // A page view turns reveal off and counts the view. Data reloads do neither.
  if (countView) {
    session = onNavigate(session);
  }

  // History: suppress not-found and hidden (999) pages.
  if (addToHistory && !NO_HISTORY_PAGES.includes(result.state.currentPage)) {
    nav = { ...nav, history: historyPush(nav.history, result.state.currentPage) };
  }

  // Cycling timer.
  if (result.stopCycling && cycleIntervalId !== null) {
    clearInterval(cycleIntervalId);
    cycleIntervalId = null;
  }
  if (result.startCycling) {
    cycleIntervalId = setInterval(() => dispatch({ type: 'subpageAdvance' }), 8000);
  }

  // Page 777: leaving clears the timers; entering resets the dial and starts them.
  stopDial();
  if (result.state.currentPage === 777) startDial();

  // Page 999: any navigation clears the collapse; entering 999 starts it.
  stopCollapse();
  if (result.state.currentPage === 999) startCollapse();

  captureHeader(result.page);
  renderPage(mounted, result.page, session.reveal);
}

/** Re-renders the current page and subpage with the current reveal mode. */
function renderCurrent(): void {
  const page = currentPage(nav.router, registry);
  captureHeader(page);
  renderPage(mounted, page, session.reveal);
}

// ---------------------------------------------------------------------------
// applyNavEvent: pure nav logic, returns updated state + intent
// ---------------------------------------------------------------------------

interface NavEventResult {
  readonly state:          NavState;
  readonly navigate:       number | null;
  readonly keypadDisplay:  string | null;
  readonly scheduleTimeout: boolean;
  readonly cancelTimeout:   boolean;
}

function applyNavEvent(state: NavState, event: NavEvent): NavEventResult {
  let navigate: number | null = null;
  let keypadDisplay: string | null = null;
  let scheduleTimeout = false;
  let cancelTimeout = false;
  let next = state;

  switch (event.type) {

    case 'digit': {
      const kResult = appendDigit(state.keypad, event.digit);
      scheduleTimeout = kResult.scheduleTimeout;
      cancelTimeout   = kResult.cancelTimeout;
      navigate        = kResult.navigate !== null ? parseInt(kResult.navigate, 10) : null;
      keypadDisplay   = kResult.navigate !== null ? '' : kResult.state.buffer;
      next = { ...next, keypad: kResult.state };
      break;
    }

    case 'keypadTimeout': {
      // A single digit on page 401 picks a city and opens page 400 (US-06).
      // Checked before timeoutExpired clears the buffer.
      const picked = cityFromTimeout(
        state.router.currentPage,
        state.keypad.buffer,
        siteData.weather?.cities.length ?? 0,
      );
      if (picked !== null) {
        cityIndex = picked;
        navigate = 400;
      }
      const kResult = timeoutExpired(state.keypad);
      keypadDisplay = '';
      next = { ...next, keypad: kResult.state };
      break;
    }

    case 'keypadReset': {
      const kResult = resetKeypad(state.keypad);
      cancelTimeout = kResult.cancelTimeout;
      keypadDisplay = '';
      next = { ...next, keypad: kResult.state };
      break;
    }

    case 'navigate': {
      navigate = event.page;
      break;
    }

    case 'back': {
      const hResult = historyBack(state.history);
      next = { ...next, history: hResult.state };
      if (hResult.page !== null) navigate = hResult.page;
      break;
    }

    case 'forward': {
      const hResult = historyForward(state.history);
      next = { ...next, history: hResult.state };
      if (hResult.page !== null) navigate = hResult.page;
      break;
    }

    case 'fastext': {
      const page = activateSlot(state.fastext, event.colour);
      if (page !== null) navigate = page;
      break;
    }

    case 'subpageAdvance': {
      const rResult = advance(state.router, registry);
      next = { ...next, router: rResult.state };
      captureHeader(rResult.page);
      renderPage(mounted, rResult.page, session.reveal);
      break;
    }

    case 'reveal': {
      // Handled in dispatch (session state is not part of NavState).
      break;
    }
  }

  return { state: next, navigate, keypadDisplay, scheduleTimeout, cancelTimeout };
}

// ---------------------------------------------------------------------------
// dispatch: apply event, manage timers, trigger page load
// ---------------------------------------------------------------------------

function dispatch(event: NavEvent): void {
  if (event.type === 'reveal') {
    session = toggleReveal(session, nav.router.currentPage);
    renderCurrent();
    return;
  }

  const result = applyNavEvent(nav, event);
  nav = result.state;

  // Keypad timer management.
  if (result.cancelTimeout && keypadTimeoutId !== null) {
    clearTimeout(keypadTimeoutId);
    keypadTimeoutId = null;
  }
  if (result.scheduleTimeout) {
    // Store the new id in keypad state so applyNavEvent can read it on the
    // next event (determines whether a cancel is needed).
    keypadTimeoutId = setTimeout(() => dispatch({ type: 'keypadTimeout' }), 2000);
    nav = { ...nav, keypad: { ...nav.keypad, timeoutId: keypadTimeoutId } };
  }

  // On-screen keypad buffer display (optional element).
  if (result.keypadDisplay !== null) {
    updateKeypadDisplay(result.keypadDisplay);
  }

  // Navigation: history recording is done inside loadPage for direct
  // navigations from keypad/fastext/links; back/forward skip re-push.
  if (result.navigate !== null) {
    const addToHistory = event.type !== 'back' && event.type !== 'forward';
    loadPage(result.navigate, addToHistory);
  }
}

// ---------------------------------------------------------------------------
// Keypad display (cosmetic — no DOM element required)
// ---------------------------------------------------------------------------

function updateKeypadDisplay(buffer: string): void {
  // Empty buffer (timeout, reset, or entry complete): restore the header the
  // current page was rendered with, so not-found pages keep their own text.
  const text = buffer.length === 0 && shownHeader !== null
    ? shownHeader
    : formatDial(buffer, nav.router.currentPage);
  writeHeaderCols(text);
}

// ---------------------------------------------------------------------------
// Keyboard events
// ---------------------------------------------------------------------------

document.addEventListener('keydown', (e: KeyboardEvent) => {
  if (e.key === '?') {
    dispatch({ type: 'reveal' });
  } else if (e.key >= '0' && e.key <= '9') {
    dispatch({ type: 'digit', digit: e.key });
  } else if (e.key === 'ArrowLeft' || e.key === 'Backspace') {
    dispatch({ type: 'back' });
  } else if (e.key === 'ArrowRight') {
    dispatch({ type: 'forward' });
  } else if (e.key === 'Escape') {
    dispatch({ type: 'keypadReset' });
  } else if (e.key === 'F1' || e.key === 'r') {
    dispatch({ type: 'fastext', colour: 'Red' });
  } else if (e.key === 'F2' || e.key === 'g') {
    dispatch({ type: 'fastext', colour: 'Green' });
  } else if (e.key === 'F3' || e.key === 'y') {
    dispatch({ type: 'fastext', colour: 'Yellow' });
  } else if (e.key === 'F4' || e.key === 'c') {
    dispatch({ type: 'fastext', colour: 'Cyan' });
  }
});

// ---------------------------------------------------------------------------
// On-screen remote buttons
// ---------------------------------------------------------------------------

document.addEventListener('click', (e: MouseEvent) => {
  const target = e.target;
  if (!(target instanceof HTMLElement)) return;
  const btn = target.closest<HTMLElement>('[data-key],[data-nav],[data-fastext]');
  if (btn === null) return;

  const key     = btn.dataset['key'];
  const nav_    = btn.dataset['nav'];
  const fastext = btn.dataset['fastext'];

  if (key === 'reveal') {
    dispatch({ type: 'reveal' });
  } else if (key !== undefined) {
    dispatch({ type: 'digit', digit: key });
  } else if (nav_ === 'prev') {
    dispatch({ type: 'back' });
  } else if (nav_ === 'next') {
    dispatch({ type: 'forward' });
  } else if (fastext === 'red') {
    dispatch({ type: 'fastext', colour: 'Red' });
  } else if (fastext === 'green') {
    dispatch({ type: 'fastext', colour: 'Green' });
  } else if (fastext === 'yellow') {
    dispatch({ type: 'fastext', colour: 'Yellow' });
  } else if (fastext === 'cyan') {
    dispatch({ type: 'fastext', colour: 'Cyan' });
  }
});

// ---------------------------------------------------------------------------
// Clock: once-a-second, independent of nav events
// ---------------------------------------------------------------------------

setInterval(() => {
  domUpdateClock(mounted, new Date());
}, 1000);

// ---------------------------------------------------------------------------
// Initial render
// ---------------------------------------------------------------------------

loadPage(START_PAGE, false);

// ---------------------------------------------------------------------------
// Data loading: once, after the first render
// ---------------------------------------------------------------------------

/** Reloads the current page when it is a data page. No history, no view count. */
function onDataLoaded(): void {
  const page = nav.router.currentPage;
  if (page === 0 || !isDataPage(page)) return;
  loadPage(page, false, false);
}

void loadSiteData(fetch).then((data) => {
  siteData = data;
  onDataLoaded();
});
