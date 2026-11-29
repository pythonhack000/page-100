/**
 * Dial display: the four characters shown in row 0, columns 0–3,
 * while the viewer types a page number.
 */

/**
 * Formats the dial text for the keypad buffer.
 *
 * - '' → 'P' + currentPage (e.g. 'P100')
 * - '6' → 'P6--'
 * - '66' → 'P66-'
 * - '666' → 'P666'
 */
export function formatDial(buffer: string, currentPage: number): string {
  if (buffer.length === 0) {
    return `P${currentPage}`;
  }
  const digits = buffer.slice(0, 3);
  return `P${digits}${'-'.repeat(3 - digits.length)}`;
}
