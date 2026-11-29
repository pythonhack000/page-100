/**
 * src/pages/p401.ts
 *
 * City picker page 401 (US-06, US-13). Lists the cities in `weather.json`
 * and marks the selected one.
 *
 * Pure: no DOM access, no timers, no clock reads.
 */

import type { PageEnv, WeatherFile } from '../data/types.ts';
import { composePage } from '../renderer/layout.ts';
import type { FastextDescriptor, RowSpec, TeletextPage } from '../renderer/types.ts';
import { renderOffline } from './offline.ts';
import { assemble, bandRow, textRow, titleRow } from './rows.ts';
import { formatHm, isStale, sanitise, staleLine } from './text.ts';

/** Number of cities the picker can list (digits 1-9). */
export const CITY_COUNT = 9;

const FASTEXT: FastextDescriptor = {
  red: { page: 100, label: 'Index ' },
  green: { page: 400, label: 'Wthr  ' },
  yellow: { page: 500, label: 'Rates ' },
  cyan: { page: 888, label: 'About ' },
};

/**
 * City picker for the cities in `weather`, with `selected` (0-based) marked.
 * `null` weather, or a file with no cities, renders the offline layout.
 */
export function renderCityPicker(
  weather: WeatherFile | null,
  selected: number,
  env: PageEnv,
): TeletextPage {
  if (weather === null || weather.cities.length === 0) {
    return renderOffline({
      pageNumber: 401,
      title: 'CITY  401',
      titleColour: 'Yellow',
      fastext: { ...FASTEXT },
    });
  }

  const rows = new Map<number, RowSpec>([
    [1, titleRow('CITY  401', 'Yellow')],
    [3, bandRow('Blue')],
    [5, textRow('CHOOSE A CITY', 'Cyan')],
  ]);

  weather.cities.slice(0, CITY_COUNT).forEach((city, i) => {
    const isSelected = i === selected;
    const marker = isSelected ? '*' : ' ';
    const name = sanitise(city[0]);
    rows.set(7 + i, textRow(`${marker} ${i + 1}  ${name}`, isSelected ? 'Yellow' : 'White'));
  });

  rows.set(17, textRow('Press 1-9 to choose', 'Cyan'));

  const updatedMs = Date.parse(weather.updated);
  const hm = Number.isFinite(updatedMs) ? formatHm(updatedMs, env.tzOffsetMin) : '--:--';
  rows.set(19, textRow(`Data: Open-Meteo        Updated ${hm}`, 'Green'));
  if (isStale(weather, env)) rows.set(20, staleLine(weather, env));

  return composePage(
    { pageNumber: 401, serviceName: 'PAGE 100' },
    assemble(rows),
    { ...FASTEXT },
  );
}
