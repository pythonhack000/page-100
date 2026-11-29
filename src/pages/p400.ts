/**
 * src/pages/p400.ts
 *
 * Weather page 400 (US-05, US-13). One city from `weather.json`: mosaic icon,
 * current conditions and a five-day forecast.
 *
 * Pure: no DOM access, no timers, no clock reads.
 */

import type { PageEnv, WeatherCity, WeatherFile } from '../data/types.ts';
import { composePage } from '../renderer/layout.ts';
import type {
  FastextDescriptor,
  RowSpec,
  TeletextColour,
  TeletextPage,
} from '../renderer/types.ts';
import {
  bitmapToSixels,
  CLOUD_BITMAP,
  RAIN_BITMAP,
  SNOW_BITMAP,
  SUN_BITMAP,
} from './icons.ts';
import { renderOffline } from './offline.ts';
import { assemble, bandRow, composeRow, mosaicRow, textRow } from './rows.ts';
import { formatHm, formatTemp, isStale, sanitise, staleLine } from './text.ts';

export type Condition = 'sun' | 'cloud' | 'rain' | 'snow';

const DAY_MS = 86_400_000;
const WEEKDAYS: readonly string[] = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

const WORDS: Readonly<Record<Condition, string>> = {
  sun: 'CLEAR',
  cloud: 'CLOUDY',
  rain: 'RAIN',
  snow: 'SNOW',
};

const FORECAST_COLOURS: Readonly<Record<Condition, TeletextColour>> = {
  sun: 'Green',
  cloud: 'Green',
  rain: 'Cyan',
  snow: 'White',
};

const FASTEXT: FastextDescriptor = {
  red: { page: 100, label: 'Index ' },
  green: { page: 401, label: 'City  ' },
  yellow: { page: 500, label: 'Rates ' },
  cyan: { page: 888, label: 'About ' },
};

/** Weather code (WMO) to icon and colour class. */
export function conditionOf(code: number): Condition {
  if (code >= 0 && code <= 2) return 'sun';
  if (code === 3 || (code >= 45 && code <= 48)) return 'cloud';
  if (code >= 51 && code <= 67) return 'rain';
  if (code >= 71 && code <= 77) return 'snow';
  if (code >= 80 && code <= 82) return 'rain';
  if (code >= 85 && code <= 86) return 'snow';
  if (code >= 95 && code <= 99) return 'rain';
  return 'cloud';
}

/** Three sixel rows and the colour of each cell row for a condition. */
function iconFor(condition: Condition): {
  readonly sixels: number[][];
  readonly colours: readonly [TeletextColour, TeletextColour, TeletextColour];
} {
  switch (condition) {
    case 'sun':
      return { sixels: bitmapToSixels(SUN_BITMAP), colours: ['Yellow', 'Yellow', 'Yellow'] };
    case 'cloud':
      return { sixels: bitmapToSixels(CLOUD_BITMAP), colours: ['White', 'White', 'White'] };
    case 'rain':
      return { sixels: bitmapToSixels(RAIN_BITMAP), colours: ['White', 'White', 'Cyan'] };
    case 'snow':
      return { sixels: bitmapToSixels(SNOW_BITMAP), colours: ['White', 'White', 'White'] };
  }
}

/** Icon cells in columns 0-5 followed by text segments from column 6 on. */
function iconTextRow(
  sixels: readonly number[],
  fg: TeletextColour,
  text: ReadonlyArray<{ readonly col: number; readonly text: string }>,
): RowSpec {
  const icon = mosaicRow(sixels, fg, 0);
  const tail = composeRow(text.map((t) => ({ col: t.col, text: t.text, fg: 'White' as const })));
  return { cells: [...icon.cells, ...tail.cells.slice(icon.cells.length)] };
}

function signedTemp(n: number): string {
  return `${n < 0 ? '-' : '+'}${Math.abs(n)}`;
}

/** TODAY, TOMORROW, then the weekday of day `index` counted from the city's date `d`. */
function dayLabel(d: string, index: number): string {
  if (index === 0) return 'TODAY';
  if (index === 1) return 'TOMORROW';
  const base = Date.parse(`${d}T00:00:00Z`);
  if (!Number.isFinite(base)) return `DAY ${index + 1}`;
  const weekday = new Date(base + index * DAY_MS).getUTCDay();
  return WEEKDAYS[weekday] ?? `DAY ${index + 1}`;
}

function pickCity(weather: WeatherFile, cityIndex: number): WeatherCity | undefined {
  const index =
    Number.isInteger(cityIndex) && cityIndex >= 0 && cityIndex < weather.cities.length
      ? cityIndex
      : 0;
  return weather.cities[index];
}

/**
 * Weather page for city `cityIndex` (out of range gives city 0). `null`
 * weather, or a file with no cities, renders the offline layout.
 */
export function renderWeather(
  weather: WeatherFile | null,
  cityIndex: number,
  env: PageEnv,
): TeletextPage {
  const city = weather === null ? undefined : pickCity(weather, cityIndex);
  if (weather === null || city === undefined) {
    return renderOffline({
      pageNumber: 400,
      title: 'WEATHER',
      titleColour: 'Yellow',
      fastext: { ...FASTEXT },
    });
  }

  const [name, temp, wind, humidity, code, days] = city;
  const now = conditionOf(code);
  const icon = iconFor(now);
  const cell = (i: 0 | 1 | 2): readonly number[] => icon.sixels[i] ?? [];

  const rows = new Map<number, RowSpec>([
    [1, composeRow([{ col: 0, text: `WEATHER  ${sanitise(name).toUpperCase()}`, fg: 'Yellow' }], true)],
    [3, bandRow('Blue')],
    [
      5,
      iconTextRow(cell(0), icon.colours[0], [
        { col: 12, text: 'NOW' },
        { col: 18, text: formatTemp(temp).padEnd(5) },
        { col: 23, text: WORDS[now] },
      ]),
    ],
    [6, iconTextRow(cell(1), icon.colours[1], [{ col: 18, text: `wind ${wind} m/s` }])],
    [7, iconTextRow(cell(2), icon.colours[2], [{ col: 18, text: `humidity ${humidity}%` }])],
  ]);

  days.slice(0, 5).forEach((day, i) => {
    const [max, min, dayCode] = day;
    const condition = conditionOf(dayCode);
    const label = dayLabel(city[6] ?? weather.d, i).padEnd(10);
    const text = `${label}max ${signedTemp(max).padStart(3)}   min ${signedTemp(min).padStart(3)}   ${condition}`;
    rows.set(9 + i, textRow(text, FORECAST_COLOURS[condition]));
  });

  rows.set(18, textRow('Other city: page 401', 'Cyan'));

  const updatedMs = Date.parse(weather.updated);
  const hm = Number.isFinite(updatedMs) ? formatHm(updatedMs, env.tzOffsetMin) : '--:--';
  rows.set(19, textRow(`Data: Open-Meteo        Updated ${hm}`, 'Green'));
  if (isStale(weather, env)) rows.set(20, staleLine(weather, env));

  return composePage(
    { pageNumber: 400, serviceName: 'PAGE 100' },
    assemble(rows),
    { ...FASTEXT },
  );
}
