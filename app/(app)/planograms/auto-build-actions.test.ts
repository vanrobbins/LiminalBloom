import { beforeEach, describe, expect, it, vi } from "vitest";

import * as currentMember from "@/lib/current-member";
import { limiter } from "@/lib/auth";
import { buildProposal } from "@/lib/planograms/auto-build/build";

import { draftState } from "@/lib/planograms/queries";
import { applyAutoBuild, undoAutoBuild } from "@/lib/planograms/write-auto-build";

import { acceptAutoBuildAction, autoBuildAction, undoAutoBuildAction } from "./auto-build-actions";

vi.mock("@/lib/current-member", () => ({ requireSwitchForAction: vi.fn() }));
vi.mock("@/lib/planograms/auto-build/build", async (original) => ({ ...(await original<typeof import("@/lib/planograms/auto-build/build")>()), buildProposal: vi.fn() }));
vi.mock("@/lib/planograms/write-auto-build", () => ({ applyAutoBuild: vi.fn(), undoAutoBuild: vi.fn() }));
vi.mock("@/lib/planograms/queries", () => ({ draftState: vi.fn(async () => ({ planogramVersion: 5, placements: [] })) }));
vi.mock("@/lib/auth", () => ({ services: { mail: "off" }, limiter: { limit: vi.fn(async () => ({ ok: true, retryAfterMs: 0 })) } }));
vi.mock("@/lib/ai/status", () => ({ aiStatusFor: vi.fn(async () => ({ usedToday: 4 })) }));

const ID = "00000000-0000-4000-8000-000000000001";
const body = { faceIds: [ID], productIds: [ID], mode: "fill", guidance: "" };
const member = { activeStoreId: "S", switches: ["planograms.draft", "ai.connect"], user: { id: "u", name: "Jo", email: "jo@example.com" } };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(currentMember.requireSwitchForAction).mockResolvedValue({ status: "ok", member } as never);
});

describe("autoBuildAction", () => {
  it("asks for the draft switch and answers forbidden without it, before reading anything", async () => {
    vi.mocked(currentMember.requireSwitchForAction).mockResolvedValue({ status: "forbidden" });
    expect(await autoBuildAction(ID, body)).toEqual({ status: "forbidden", message: "Your role can't change planogram drafts." });
    expect(currentMember.requireSwitchForAction).toHaveBeenCalledWith("planograms.draft");
    expect(buildProposal).not.toHaveBeenCalled();
  });
  it("refuses bad input with words, without building", async () => {
    expect(await autoBuildAction(ID, { ...body, productIds: [] })).toEqual({ status: "refused", message: "Pick at least one product." });
    expect(await autoBuildAction(ID, { ...body, productIds: Array.from({ length: 41 }, () => ID) })).toEqual({ status: "refused", message: "Pick up to 40 products." });
    expect(await autoBuildAction(ID, { ...body, guidance: "x".repeat(301) })).toEqual({ status: "refused", message: "Keep the guidance under 300 characters." });
    expect(await autoBuildAction("nope", body)).toMatchObject({ status: "refused" });
    expect(buildProposal).not.toHaveBeenCalled();
  });
  it("refuses past six builds a minute for the person, before building", async () => {
    vi.mocked(limiter.limit).mockResolvedValueOnce({ ok: false, retryAfterMs: 1000 });
    expect(await autoBuildAction(ID, body)).toEqual({ status: "refused", message: "Too many builds in a minute. Try again shortly." });
    expect(limiter.limit).toHaveBeenCalledWith("auto-build:u", expect.objectContaining({ max: 6, windowSec: 60 }));
    expect(buildProposal).not.toHaveBeenCalled();
  });
  it("takes the store and person from the session, never from the input", async () => {
    vi.mocked(buildProposal).mockResolvedValue({ status: "empty", message: "Nothing fit.", leftOut: [] });
    const out = await autoBuildAction(ID, { ...body, storeId: "EVIL", userId: "EVIL" });
    expect(buildProposal).toHaveBeenCalledWith("S", { userId: "u", name: "Jo", canConnect: true }, ID, expect.objectContaining({ mode: "fill" }));
    expect(out).toEqual({ status: "empty", message: "Nothing fit.", leftOut: [], usedToday: 4 });
  });
  it("gives the review lock's words and no count (no request was made)", async () => {
    vi.mocked(buildProposal).mockResolvedValue({ status: "in-review", by: "Sam", at: new Date("2026-12-01T00:00:00Z") });
    expect(await autoBuildAction(ID, body)).toEqual({ status: "in-review", by: "Sam", at: "2026-12-01T00:00:00.000Z", message: "This draft is waiting for review. Withdraw it to change it." });
  });
  it("adds the fresh count to a failed request", async () => {
    vi.mocked(buildProposal).mockResolvedValue({ status: "failed", reason: "timeout", message: "Couldn't reach Anthropic. Try again." });
    expect(await autoBuildAction(ID, body)).toMatchObject({ status: "failed", usedToday: 4 });
  });
});

const accept = { mode: "fill", faceIds: [ID], baseVersion: null, replaces: [], placements: [{ productId: ID, faceId: ID, presentation: "folded", col: 0, row: 0, colSpan: 2, rowSpan: 2, pieceCount: 1 }] };
const DRAFT = { planogramVersion: 5, placements: [] };

describe("acceptAutoBuildAction", () => {
  it("asks for the draft switch and does nothing without it", async () => {
    vi.mocked(currentMember.requireSwitchForAction).mockResolvedValue({ status: "forbidden" });
    expect(await acceptAutoBuildAction(ID, accept)).toMatchObject({ status: "forbidden", draft: null });
    expect(applyAutoBuild).not.toHaveBeenCalled();
  });
  it("refuses malformed input without writing", async () => {
    expect(await acceptAutoBuildAction(ID, { ...accept, placements: [] })).toMatchObject({ status: "refused" });
    expect(await acceptAutoBuildAction("nope", accept)).toMatchObject({ status: "refused" });
    expect(applyAutoBuild).not.toHaveBeenCalled();
  });
  it("writes under the session's store and hands back the draft with the undo token", async () => {
    const undo = { version: 6, added: [ID], removed: [] };
    vi.mocked(applyAutoBuild).mockResolvedValue({ status: "saved", started: false, placed: 1, leftOut: [], undo });
    expect(await acceptAutoBuildAction(ID, { ...accept, storeId: "EVIL" })).toEqual({ status: "saved", draft: DRAFT, started: false, placed: 1, leftOut: [], undo });
    expect(applyAutoBuild).toHaveBeenCalledWith("S", ID, expect.objectContaining({ mode: "fill" }));
  });
  it("says in words what each refusal was", async () => {
    vi.mocked(applyAutoBuild).mockResolvedValue({ status: "faces-changed" });
    expect(await acceptAutoBuildAction(ID, accept)).toEqual({ status: "faces-changed", message: "These faces changed while you looked. Build again or Discard." });
    vi.mocked(applyAutoBuild).mockResolvedValue({ status: "in-review", by: "Sam", at: new Date("2026-12-01T00:00:00Z") });
    expect(await acceptAutoBuildAction(ID, accept)).toMatchObject({ status: "in-review", by: "Sam", message: "This draft is waiting for review. Withdraw it to change it.", draft: DRAFT });
    vi.mocked(applyAutoBuild).mockResolvedValue({ status: "conflict" });
    expect(await acceptAutoBuildAction(ID, accept)).toEqual({ status: "refused", message: "Changed on another device", draft: DRAFT });
    vi.mocked(applyAutoBuild).mockResolvedValue({ status: "invalid", message: "Nothing fit." });
    expect(await acceptAutoBuildAction(ID, accept)).toEqual({ status: "refused", message: "Nothing fit.", draft: DRAFT });
    vi.mocked(draftState).mockResolvedValueOnce(null);
    vi.mocked(applyAutoBuild).mockResolvedValue({ status: "not-found" });
    expect(await acceptAutoBuildAction(ID, accept)).toMatchObject({ status: "refused", draft: null });
  });
});

describe("undoAutoBuildAction", () => {
  const token = { version: 6, added: [ID], removed: [] };
  it("asks for the draft switch", async () => {
    vi.mocked(currentMember.requireSwitchForAction).mockResolvedValue({ status: "forbidden" });
    expect(await undoAutoBuildAction(ID, token)).toMatchObject({ status: "forbidden" });
    expect(undoAutoBuild).not.toHaveBeenCalled();
  });
  it("undoes under the session's store, refuses a bad token, and says why a changed draft is refused", async () => {
    vi.mocked(undoAutoBuild).mockResolvedValue({ status: "saved" });
    expect(await undoAutoBuildAction(ID, token)).toEqual({ status: "saved", draft: DRAFT });
    expect(undoAutoBuild).toHaveBeenCalledWith("S", ID, token);
    expect(await undoAutoBuildAction(ID, { version: 0 })).toMatchObject({ status: "refused" });
    vi.mocked(undoAutoBuild).mockResolvedValue({ status: "changed" });
    expect(await undoAutoBuildAction(ID, token)).toEqual({ status: "refused", message: "The draft changed since. Remove the tiles by hand.", draft: DRAFT });
  });
});
