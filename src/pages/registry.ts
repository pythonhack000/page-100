/**
 * src/pages/registry.ts
 *
 * Turns the pure page render functions into `PageModule`s (US-02). The
 * context getters read values that main.ts owns, so the modules stay pure
 * and the registry is built once.
 *
 * Page 100 is not included here. 101-109 use `renderNews`; 400, 401 and 500
 * are offline modules until their real renderers exist.
 *
 * Pure: no DOM access, no timers.
 */

import type { SiteData, PageEnv } from '../data/types.ts';
import type { PageModule } from '../nav/router.ts';
import type { FastextDescriptor } from '../renderer/types.ts';
import { renderOffline } from './offline.ts';
import { newsSubpageCount, renderNews } from './p101_109.ts';
import { renderCall } from './p777.ts';
import { renderAbout } from './p888.ts';
import { renderNotForBroadcast } from './p999.ts';

export interface SiteContext {
  readonly data: () => SiteData;                                   // current data; all null until the fetches settle
  readonly city: () => number;                                     // 0-based selected city
  readonly env: () => PageEnv;
  readonly session: () => { firstVisit: string; pagesViewed: number };
  readonly dial: () => { step: number; blocked: boolean };
}

const NEWS_PAGES = [101, 102, 103, 104, 105, 106, 107, 108, 109] as const;

function offlineModule(
  pageNumber: number,
  title: string,
  fastext: FastextDescriptor,
): PageModule {
  return {
    pageNumber,
    subpageCount: 1,
    load: () => renderOffline({ pageNumber, title, titleColour: 'Yellow', fastext }),
  };
}

/** Modules for 101-109, 400, 401, 500, 777, 888 and 999. */
export function buildModules(ctx: SiteContext): PageModule[] {
  const modules: PageModule[] = [];

  for (const page of NEWS_PAGES) {
    modules.push({
      pageNumber: page,
      get subpageCount(): number {
        return newsSubpageCount(page, ctx.data().news);
      },
      load: (subpage: number) => renderNews(page, subpage, ctx.data().news, ctx.env()),
    });
  }

  modules.push(
    offlineModule(400, 'WEATHER  400', {
      red: { page: 100, label: 'Index ' },
      green: { page: 401, label: 'City  ' },
      yellow: { page: 500, label: 'Rates ' },
      cyan: { page: 888, label: 'About ' },
    }),
    offlineModule(401, 'CITY  401', {
      red: { page: 100, label: 'Index ' },
      green: { page: 400, label: 'Wthr  ' },
      yellow: { page: 500, label: 'Rates ' },
      cyan: { page: 888, label: 'About ' },
    }),
    offlineModule(500, 'RATES  500', {
      red: { page: 100, label: 'Index ' },
      green: { page: 101, label: 'News  ' },
      yellow: { page: 400, label: 'Wthr  ' },
      cyan: { page: 888, label: 'About ' },
    }),
    {
      pageNumber: 777,
      subpageCount: 1,
      load: () => {
        const { step, blocked } = ctx.dial();
        return renderCall(step, blocked);
      },
    },
    {
      pageNumber: 888,
      subpageCount: 1,
      load: () => renderAbout(ctx.data().weights),
    },
    {
      pageNumber: 999,
      subpageCount: 1,
      load: () => {
        const { firstVisit, pagesViewed } = ctx.session();
        return renderNotForBroadcast(firstVisit, pagesViewed);
      },
    },
  );

  return modules;
}
