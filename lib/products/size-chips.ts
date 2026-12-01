// Quick-add chips from a size range's text (0.7.4 spec §12.1): "XS–XL" gives XS S M L XL, "28–34" gives 28 29 … 34
// (every other size when the span is long, as pants run 28, 30, 32), "S, M, L" gives its three. Anything else is one chip.

const LADDER = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "XXXL"];
export const MAX_CHIPS = 30;

const isNumber = (text: string) => /^\d+$/.test(text);

function expand(from: string, to: string): string[] {
  const a = LADDER.indexOf(from.toUpperCase());
  const b = LADDER.indexOf(to.toUpperCase());
  if (a !== -1 && b !== -1) return a <= b ? LADDER.slice(a, b + 1) : [from, to];
  if (isNumber(from) && isNumber(to)) {
    const low = Number(from);
    const high = Number(to);
    const step = high - low > 12 ? 2 : 1;
    if (low > high) return [from, to];
    const out: string[] = [];
    for (let n = low; n <= high && out.length < MAX_CHIPS; n += step) out.push(String(n));
    return out;
  }
  return [from, to];
}

/** The sizes a range's text names, in order and without repeats; empty for no text. */
export function sizeChips(range: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const token of range.split(/[,/·;]/)) {
    const text = token.trim();
    if (!text) continue;
    const ends = text.split(/\s*[–—-]\s*|\s+to\s+/i);
    for (const label of ends.length === 2 && ends[0] && ends[1] ? expand(ends[0], ends[1]) : [text]) {
      const key = label.toLowerCase();
      if (!seen.has(key) && out.length < MAX_CHIPS) {
        seen.add(key);
        out.push(label);
      }
    }
  }
  return out;
}
