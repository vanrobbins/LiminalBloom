// The fake provider's answer to an Auto-Build request (0.8.8 spec §8), used by `fake-fetch.ts` only under E2E (never a production deploy).
// It reads the user message the real prompt builds, lays products first-fit in reading order, and wraps the JSON in a fence. It always adds
// one off-edge placement for the LAST product (which it does not place otherwise) and one unknown product ref, so every run exercises
// noise, a left-out and an unmatched. Guidance `#junk` answers prose only; `#empty` answers no placements. Needs two products or more to
// show a placement. No server-only import: it is pure and unit tested.

import { AUTO_BUILD_MARKER } from "@/lib/planograms/auto-build/prompt";

type Face = { f: string; cols: number; rows: number; allowed: string[]; taken: [number, number, number, number][] };
type Product = { p: string; sizes: Record<string, [number, number]> };
type Spot = { f: string; pres: string; col: number; row: number };

export const isAutoBuildRequest = (system: unknown): boolean => typeof system === "string" && system.startsWith(AUTO_BUILD_MARKER);

const overlaps = (a: [number, number, number, number], b: [number, number, number, number]) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];

/** The first open spot in reading order (row by row, left to right), faces in order, presentations as the face lists them. */
function firstFit(faces: Face[], used: Map<string, [number, number, number, number][]>, product: Product): Spot | null {
  for (const face of faces) {
    const pres = face.allowed.find((a) => product.sizes[a]);
    if (!pres) continue;
    const [w, h] = product.sizes[pres];
    const taken = used.get(face.f) ?? face.taken;
    for (let row = 0; row + h <= face.rows; row++) {
      for (let col = 0; col + w <= face.cols; col++) {
        if (!taken.some((t) => overlaps([col, row, w, h], t))) return { f: face.f, pres, col, row };
      }
    }
  }
  return null;
}

export function fakeAutoBuildText(userContent: string): string {
  const json = userContent.replace(/^<store_data>\s*/, "").replace(/\s*<\/store_data>\s*$/, "");
  let data: { faces: Face[]; products: Product[]; guidance?: string };
  try {
    data = JSON.parse(json);
  } catch {
    return "Sorry, I could not read that.";
  }
  const guidance = data.guidance ?? "";
  if (guidance.includes("#junk")) return "I would put the sweaters on the left and the tees on the right, but I cannot give a layout.";
  if (guidance.includes("#empty")) return '{"placements":[]}';

  const used = new Map<string, [number, number, number, number][]>(data.faces.map((f) => [f.f, [...f.taken]]));
  const placements: Record<string, unknown>[] = [];
  const last = data.products.length - 1;
  data.products.forEach((product, i) => {
    if (i === last) return;
    const spot = firstFit(data.faces, used, product);
    if (!spot) return;
    const [w, h] = product.sizes[spot.pres];
    used.get(spot.f)?.push([spot.col, spot.row, w, h]);
    placements.push({ p: product.p, f: spot.f, pres: spot.pres, col: spot.col, row: spot.row, pieces: 2 });
  });
  const face = data.faces[0];
  const tail = data.products[last];
  // One off the edge (the last product never otherwise placed), one that names nothing the person picked.
  if (face && tail) placements.push({ p: tail.p, f: face.f, pres: face.allowed[0], col: face.cols, row: 0, pieces: 1 });
  if (face) placements.push({ p: "p99", f: face.f, pres: face.allowed[0], col: 0, row: 0, pieces: 1 });
  return "```json\n" + JSON.stringify({ placements, note: "Laid out left to right." }) + "\n```";
}
