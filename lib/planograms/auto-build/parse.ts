// Reading the model's reply (0.8.8 spec §5.3). Pure. The text is untrusted data: it is never executed, rendered or believed. It is cut
// out of any fence or prose, parsed as JSON, and each item goes through a forgiving schema; what cannot be read is counted, never thrown.

import { z } from "zod";

import type { Presentation } from "@/lib/products/footprint";

import { MAX_ITEMS } from "./types";

export type ParsedItem = { p: string; f: string; presentation: Presentation; col: number; row: number; pieces: number };
export type ParsedReply = { items: ParsedItem[]; /** Items that could not be read. */ unmatched: number; /** False when nothing parseable came back at all. */ readable: boolean; note: string | null };

const ALIASES: Record<string, Presentation> = {
  side_hung: "side_hung",
  sidehung: "side_hung",
  "side-hung": "side_hung",
  hung: "side_hung",
  face_out: "face_out",
  faceout: "face_out",
  "face-out": "face_out",
  folded: "folded",
  fold: "folded",
};

const whole = (v: unknown) => (typeof v === "string" && /^-?\d+$/.test(v.trim()) ? Number(v) : v);
const ref = z.string().trim().min(1).max(20);
const itemSchema = z.object({
  p: ref,
  f: ref,
  pres: z.string().trim().min(1).max(20).transform((s) => ALIASES[s.toLowerCase()]).pipe(z.enum(["side_hung", "face_out", "folded"])),
  col: z.preprocess(whole, z.number().int().min(-10_000).max(10_000)),
  row: z.preprocess(whole, z.number().int().min(-10_000).max(10_000)),
});

const pick = (o: Record<string, unknown>, ...keys: string[]) => keys.map((k) => o[k]).find((v) => v !== undefined);
const clampPieces = (v: unknown): number => {
  const n = Number(whole(v));
  return Number.isFinite(n) ? Math.min(99, Math.max(1, Math.round(n))) : 1;
};

function readItem(raw: unknown): ParsedItem | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const parsed = itemSchema.safeParse({ p: pick(o, "p", "product"), f: pick(o, "f", "face"), pres: pick(o, "pres", "presentation"), col: pick(o, "col", "column"), row: o.row });
  if (!parsed.success) return null;
  const { pres, ...rest } = parsed.data;
  return { ...rest, presentation: pres, pieces: clampPieces(pick(o, "pieces", "pieceCount", "count")) };
}

const FENCE = /^\s*```[a-zA-Z]*\s*|\s*```\s*$/g;

function jsonOf(text: string): unknown {
  const stripped = text.replace(FENCE, "").trim();
  const tries = [stripped];
  const open = stripped.search(/[{[]/);
  const close = Math.max(stripped.lastIndexOf("}"), stripped.lastIndexOf("]"));
  if (open >= 0 && close > open) tries.push(stripped.slice(open, close + 1));
  for (const t of tries) {
    try {
      return JSON.parse(t);
    } catch {
      /* try the next cut */
    }
  }
  return undefined;
}

/** The v0.8.4c link rule (mail names use it too): `://`, `www.`, `@` or a dotted domain. A note that looks like one is dropped: it could be a phishing line steered by a product name. */
const LINKISH = /:\/\/|www\.|@|[^\s.]+\.[^\s.]{2,}/i;

const tidyNote = (v: unknown): string | null => {
  if (typeof v !== "string") return null;
  // eslint-disable-next-line no-control-regex
  const text = v.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);
  return text === "" || LINKISH.test(text) ? null : text;
};

/** A salvaged note still holds JSON escapes (`\n`, `\u00e9`): read them as the parser would. */
function unescapeJson(raw: string): string {
  try {
    const out: unknown = JSON.parse(`"${raw}"`);
    return typeof out === "string" ? out : raw;
  } catch {
    return raw;
  }
}

/** Flat `{...}` objects with a product and a face: what is left of a reply that was cut off or is not valid JSON. */
function salvage(text: string): unknown[] {
  const found: unknown[] = [];
  for (const m of text.matchAll(/\{[^{}]*\}/g)) {
    try {
      const o: unknown = JSON.parse(m[0]);
      if (typeof o === "object" && o !== null && pick(o as Record<string, unknown>, "p", "product") !== undefined && pick(o as Record<string, unknown>, "f", "face") !== undefined) found.push(o);
    } catch {
      /* a half object */
    }
  }
  return found;
}

export function parseProposal(text: string): ParsedReply {
  const data = jsonOf(text);
  let list: unknown[] | null = null;
  let note: string | null = null;
  if (Array.isArray(data)) list = data;
  else if (typeof data === "object" && data !== null) {
    const o = data as Record<string, unknown>;
    note = tidyNote(o.note);
    const found = pick(o, "placements", "items", "layout");
    if (Array.isArray(found)) list = found;
  }
  if (list === null) {
    const salvaged = salvage(text);
    if (salvaged.length === 0) return { items: [], unmatched: 0, readable: false, note: null };
    list = salvaged;
    const m = /"note"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(text);
    note = m ? tidyNote(unescapeJson(m[1])) : null;
  }
  const items: ParsedItem[] = [];
  let unmatched = 0;
  for (const raw of list.slice(0, MAX_ITEMS)) {
    const item = readItem(raw);
    if (item) items.push(item);
    else unmatched += 1;
  }
  return { items, unmatched, readable: true, note };
}
