// Side-hung view (spec 0.7.1c §5.3): a garment on a rail seen edge-on is a thin
// slab, not its front. Three slim silhouettes stand side by side with a step
// between them, the way `stack()` builds a folded front, all taken from the
// face-out outline: its height sets how tall they hang, its width how thick.
// A shoulder line and a hem line cross them in the detail tone. No hanger.

type Drawing = { body: string; details: string };

const r1 = (n: number) => Math.round(n * 10) / 10;

/** A rounded rectangle; the radius never exceeds half the width. */
function strip(x: number, y: number, w: number, h: number): string {
  const r = Math.min(w / 2, 4);
  return `M${r1(x + r)} ${r1(y)} H${r1(x + w - r)} Q${r1(x + w)} ${r1(y)} ${r1(x + w)} ${r1(y + r)} V${r1(y + h - r)} Q${r1(x + w)} ${r1(y + h)} ${r1(x + w - r)} ${r1(y + h)} H${r1(x + r)} Q${r1(x)} ${r1(y + h)} ${r1(x)} ${r1(y + h - r)} V${r1(y + r)} Q${r1(x)} ${r1(y)} ${r1(x + r)} ${r1(y)} Z`;
}

/** The side-hung drawing for a shape whose face-out outline is `outline` (M, L and Q commands only). */
export function sideHung(outline: string): Drawing {
  const n = (outline.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
  const xs = n.filter((_, i) => i % 2 === 0);
  const ys = n.filter((_, i) => i % 2 === 1);
  const top = Math.min(...ys);
  const height = Math.max(...ys) - top;
  const width = Math.max(...xs) - Math.min(...xs);
  const w = Math.min(14, Math.max(9, width * 0.16));
  const gap = 3;
  const left = (100 - (3 * w + 2 * gap)) / 2;
  const step = 4;
  const slabs = [0, 1, 2].map((i) => strip(left + i * (w + gap), top + (2 - i) * step, w, height - 2 * step));
  const right = left + 3 * w + 2 * gap;
  return {
    body: slabs.join(" "),
    details: `M${r1(left + 2)} ${r1(top + 14)} H${r1(right - 2)} M${r1(left + 2)} ${r1(top + height - 12)} H${r1(right - 2)}`,
  };
}
