/**
 * src/pages/registry.ts
 *
 * Turns the pure page render functions into `PageModule`s (US-02). The
 * context getters read values that main.ts owns, so the modules stay pure
 * and the registry is built once.
 *
 * 100 uses `renderIndex`, 101-109 use `renderNews`, 400 uses
 * `renderWeather`, 401 uses `renderCityPicker` and 500 uses `renderRates`.
 *
 * Pure: no DOM access, no timers.
 */

import type { SiteData, PageEnv } from '../data/types.ts';
import type { PageModule } from '../nav/router.ts';
import { renderIndex } from './p100.ts';
import { newsSubpageCount, renderNews } from './p101_109.ts';
import { renderWeather } from './p400.ts';
import { renderCityPicker } from './p401.ts';
import { renderRates } from './p500.ts';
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

/** Modules for 100, 101-109, 400, 401, 500, 777, 888 and 999. */
export function buildModules(ctx: SiteContext): PageModule[] {
  const modules: PageModule[] = [
    {
      pageNumber: 100,
      subpageCount: 1,
      load: () => {
        const { weather, rates } = ctx.data();
        return renderIndex(weather, rates, ctx.city(), ctx.env());
      },
    },
  ];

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
    {
      pageNumber: 400,
      subpageCount: 1,
      load: () => renderWeather(ctx.data().weather, ctx.city(), ctx.env()),
    },
    {
      pageNumber: 401,
      subpageCount: 1,
      load: () => renderCityPicker(ctx.data().weather, ctx.city(), ctx.env()),
    },
    {
      pageNumber: 500,
      subpageCount: 1,
      load: () => renderRates(ctx.data().rates, ctx.env()),
    },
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
