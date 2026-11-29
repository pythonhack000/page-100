/**
 * src/pages/icons.ts
 *
 * Weather icon bitmaps (US-05) and their conversion to mosaic sixels.
 * Each bitmap is 12 pixels wide and 9 pixels tall, which gives 6 x 3 mosaic
 * cells. '#' is a set pixel, '.' is an empty pixel. Pure, no DOM access.
 */

export const ICON_WIDTH = 12;
export const ICON_HEIGHT = 9;

/** Cloud outline shared by cloud, rain and snow (pixel rows 0-5). */
const CLOUD_TOP: readonly string[] = [
  '............',
  '.....###....',
  '...#######..',
  '..#########.',
  '.###########',
  '..#########.',
];

export const SUN_BITMAP: readonly string[] = [
  '.....##.....',
  '.#...##...#.',
  '..#.####.#..',
  '...######...',
  '##.######.##',
  '...######...',
  '..#.####.#..',
  '.#...##...#.',
  '.....##.....',
];

export const CLOUD_BITMAP: readonly string[] = [
  ...CLOUD_TOP,
  '............',
  '............',
  '............',
];

export const RAIN_BITMAP: readonly string[] = [
  ...CLOUD_TOP,
  '..#...#...#.',
  '.#...#...#..',
  '............',
];

export const SNOW_BITMAP: readonly string[] = [
  ...CLOUD_TOP,
  '..#...#...#.',
  '............',
  '....#...#...',
];

/**
 * Converts a 12 x 9 bitmap into 3 rows of 6 sixel values (0-63).
 * Pixel (x, y) sets bit ((y % 3) * 2) + (x % 2) of cell (floor(y / 3), floor(x / 2)):
 * bit 0 top-left, bit 1 top-right, ... bit 5 bottom-right.
 */
export function bitmapToSixels(rows: readonly string[]): number[][] {
  const cellRows = ICON_HEIGHT / 3;
  const cellCols = ICON_WIDTH / 2;
  const result: number[][] = [];
  for (let cy = 0; cy < cellRows; cy++) {
    const cells: number[] = new Array<number>(cellCols).fill(0);
    for (let y = cy * 3; y < cy * 3 + 3; y++) {
      const line = rows[y] ?? '';
      for (let x = 0; x < ICON_WIDTH; x++) {
        if (line[x] === '#') {
          const cx = Math.floor(x / 2);
          const bit = (y % 3) * 2 + (x % 2);
          cells[cx] = (cells[cx] ?? 0) | (1 << bit);
        }
      }
    }
    result.push(cells);
  }
  return result;
}
