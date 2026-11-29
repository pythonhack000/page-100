/**
 * scripts/build-data/text.ts
 *
 * Feed text cleaning for the data build (US-12). Node only, not bundled into
 * the site. Erasable TypeScript, no runtime dependencies.
 */

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

const TYPOGRAPHIC: Readonly<Record<string, string>> = {
  '\u2018': "'",
  '\u2019': "'",
  '\u201A': "'",
  '\u201B': "'",
  '\u201C': '"',
  '\u201D': '"',
  '\u201E': '"',
  '\u201F': '"',
  '\u2010': '-',
  '\u2011': '-',
  '\u2012': '-',
  '\u2013': '-',
  '\u2014': '-',
  '\u2015': '-',
  '\u2026': '...',
  '\u00A0': ' ',
};

function fromCodePoint(code: number): string {
  if (!Number.isInteger(code) || code < 0 || code > 0x10ffff) {
    return '';
  }
  return String.fromCodePoint(code);
}

function decodeEntities(s: string): string {
  return s.replace(/&(?:#x([0-9a-fA-F]+)|#([0-9]+)|([a-zA-Z]+));/g, (whole, hex, dec, name) => {
    if (typeof hex === 'string') {
      return fromCodePoint(parseInt(hex, 16));
    }
    if (typeof dec === 'string') {
      return fromCodePoint(parseInt(dec, 10));
    }
    const mapped = NAMED_ENTITIES[name as string];
    return mapped === undefined ? whole : mapped;
  });
}

/** One pass of the pipeline, in the order given by design section 6. */
function cleanOnce(input: string): string {
  let s = input.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  s = s.replace(/<[^>]*>/g, '');
  s = decodeEntities(s);
  s = s.replace(/<[^>]*>/g, '');
  s = s.replace(/[<>]/g, '');
  s = s.replace(/[\u2010-\u2015\u2018-\u201F\u2026\u00A0]/g, (ch) => TYPOGRAPHIC[ch] ?? '');
  s = s.replace(/[\t\n\r\f\v]+/g, ' ');
  s = s.replace(/[^\x20-\x7E]/g, '');
  return s.replace(/ +/g, ' ').trim();
}

/**
 * Turn feed markup into plain printable ASCII on one line. Letter case is
 * unchanged. The pass repeats until the text stops changing, so double-encoded
 * input such as `&amp;lt;` settles and the function is idempotent.
 */
export function cleanText(s: string): string {
  let current = s;
  for (;;) {
    const next = cleanOnce(current);
    if (next === current) {
      return next;
    }
    current = next;
  }
}

/**
 * Cut `text` to at most `max` characters at the last space at or before
 * `max`. When there is no such space, cut at `max`. Text already within the
 * limit is returned unchanged.
 */
export function truncateAtWord(text: string, max: number): string {
  if (text.length <= max) {
    return text;
  }
  const cut = text.lastIndexOf(' ', max);
  return cut > 0 ? text.slice(0, cut) : text.slice(0, max);
}
