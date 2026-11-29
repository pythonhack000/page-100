/**
 * src/nav/city-pick.ts
 *
 * City selection on page 401 (US-06). Pure: no DOM, no timers.
 *
 * When the keypad timeout fires on page 401 with exactly one digit in the
 * buffer, that digit picks a city. Every other case returns null, so the
 * normal keypad behaviour is unchanged on other pages and for multi-digit
 * entries such as "400".
 */

/** Page number of the city picker. */
const CITY_PICKER_PAGE = 401;

/**
 * Returns the 0-based city index for a keypad timeout, or null when the
 * timeout is not a city choice.
 *
 * A city is chosen only when `page` is 401 and `buffer` is exactly one digit
 * from 1 to `cityCount`. The result is `digit - 1`.
 */
export function cityFromTimeout(page: number, buffer: string, cityCount: number): number | null {
  if (page !== CITY_PICKER_PAGE) return null;
  if (!/^[0-9]$/.test(buffer)) return null;
  const digit = Number(buffer);
  if (digit < 1 || digit > cityCount) return null;
  return digit - 1;
}
