import { beforeEach, describe, expect, it, vi } from "vitest";

import * as currentMember from "@/lib/current-member";
import { buildProposal } from "@/lib/planograms/auto-build/build";

import { autoBuildAction } from "./auto-build-actions";

vi.mock("@/lib/current-member", () => ({ requireSwitchForAction: vi.fn() }));
vi.mock("@/lib/planograms/auto-build/build", async (original) => ({ ...(await original<typeof import("@/lib/planograms/auto-build/build")>()), buildProposal: vi.fn() }));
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
