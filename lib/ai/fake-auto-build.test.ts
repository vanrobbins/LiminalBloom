import { describe, expect, it } from "vitest";

import { checkProposal } from "@/lib/planograms/auto-build/check";
import { parseProposal } from "@/lib/planograms/auto-build/parse";
import { buildPrompt, type PromptProduct } from "@/lib/planograms/auto-build/prompt";
import type { PlanogramFace, ProductFit } from "@/lib/planograms/types";

import { anthropicAdapter } from "./adapters/anthropic";
import { fakeAutoBuildText, isAutoBuildRequest } from "./fake-auto-build";
import { fakeFetch } from "./fake-fetch";

const face: PlanogramFace = { faceId: "F1", fixtureId: "fx", fixtureName: "Front table", fixtureType: "table", side: "top", setSide: null, label: "Upper", columns: 6, rows: 4 };
const fp = { side_hung: { columns: 2, rows: 3 }, face_out: { columns: 3, rows: 3 }, folded: { columns: 2, rows: 2 } };
const names = ["Crew sweater", "Pocket tee", "Oxford shirt"];
const ids = ["A", "B", "C"];
const products: PromptProduct[] = ids.map((id, i) => ({ id, name: names[i], category: "Tops", footprints: fp }));
const fits = new Map<string, ProductFit>(ids.map((id, i) => [id, { id, name: names[i], styleNumber: null, footprints: fp }]));
const kept = [{ id: "k", faceId: "F1", productName: "Old", col: 0, row: 0, colSpan: 2, rowSpan: 2 }];

const prompt = (guidance = "") => {
  const out = buildPrompt({ mode: "fill", fixtureName: "Front table", faces: [face], kept, products, guidance });
  if (!out.ok) throw new Error(out.message);
  return out;
};

describe("fakeAutoBuildText", () => {
  it("lays the products first-fit in reading order around what is taken, fenced, plus one off-edge and one unknown ref", () => {
    const text = fakeAutoBuildText(prompt().user);
    expect(text.startsWith("```json\n")).toBe(true);
    expect(JSON.parse(text.replace(/^```json\n|\n```$/g, "")).placements).toEqual([
      { p: "p1", f: "f1", pres: "folded", col: 2, row: 0, pieces: 2 },
      { p: "p2", f: "f1", pres: "folded", col: 4, row: 0, pieces: 2 },
      { p: "p3", f: "f1", pres: "folded", col: 6, row: 0, pieces: 1 },
      { p: "p99", f: "f1", pres: "folded", col: 0, row: 0, pieces: 1 },
    ]);
  });
  it("parses and checks to exactly one left out and one unmatched", () => {
    const built = prompt();
    const parsed = parseProposal(fakeAutoBuildText(built.user));
    const out = checkProposal({ items: parsed.items, faceByRef: built.faceByRef, productByRef: built.productByRef, faces: [face], faceIds: ["F1"], kept, fits, productIds: ids, unmatched: parsed.unmatched });
    expect(out.placements.map((p) => p.productId)).toEqual(["A", "B"]);
    expect(out.leftOut).toEqual([{ productId: "C", name: "Oxford shirt", faceLabel: "Upper", reason: "Off the edge of the face" }]);
    expect(out.unmatched).toBe(1);
  });
  it("answers prose for #junk and no placements for #empty", () => {
    expect(parseProposal(fakeAutoBuildText(prompt("#junk").user)).readable).toBe(false);
    expect(parseProposal(fakeAutoBuildText(prompt("#empty").user))).toMatchObject({ readable: true, items: [] });
  });
  it("recognises only the Auto-Build system prompt", () => {
    expect(isAutoBuildRequest(prompt().system)).toBe(true);
    expect(isAutoBuildRequest("Hello")).toBe(false);
    expect(isAutoBuildRequest(undefined)).toBe(false);
  });
});

describe("through the real adapter and the fake fetch", () => {
  const send = (request: { system?: string; content: string }) =>
    anthropicAdapter.send({ key: "sk-ant-fake-good-1", model: "claude-sonnet-5-5", request: { purpose: "auto_build", system: request.system, messages: [{ role: "user", content: request.content }], maxTokens: 4096 }, fetch: fakeFetch });
  it("answers an Auto-Build request with the layout, and anything else with the plain fake reply", async () => {
    const built = prompt();
    const layout = await send({ system: built.system, content: built.user });
    expect(layout).toMatchObject({ ok: true, text: expect.stringContaining("```json") });
    expect(await send({ content: "Hi" })).toMatchObject({ ok: true, text: "Fake reply." });
  });
});
