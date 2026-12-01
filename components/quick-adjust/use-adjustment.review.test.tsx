// The adjust page's state and review (0.7.5 spec 4.2): a choice refused because the draft waits for review is no error,
// it tells the screen to reload read-only; `settled` waits for every queued choice and says where they left the draft.

import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AdjustmentState } from "@/lib/planograms/adjust";
import { entry } from "@/lib/planograms/test-adjust";

const actions = vi.hoisted(() => ({ openAdjustmentAction: vi.fn(), setChangeAction: vi.fn() }));
vi.mock("@/app/(app)/planograms/adjust-actions", () => actions);
const toasts = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@/lib/toast", () => toasts);

import { useAdjustment } from "./use-adjustment";

const tile = entry({ productId: "a", productName: "Straight jean" });
const draftOf = (version: number): AdjustmentState => ({
  id: "adj", planogramId: "p", state: "draft", basedOnVersion: 3, version, createdByName: "Sam", createdAt: new Date(), publishedAt: null, publishedByName: null, changes: [],
});
const setup = (onLocked = vi.fn()) => renderHook(() => useAdjustment({ fixtureId: "fx", entries: [tile], draft: draftOf(1), published: null, looks: {}, onGone: vi.fn(), onLocked }));

beforeEach(() => vi.clearAllMocks());

describe("useAdjustment and review", () => {
  it("an in-review refusal reloads the screen: no toast, no refusal on the status line", async () => {
    actions.setChangeAction.mockResolvedValue({ status: "in-review", by: "Jo", at: "2026-12-01T10:00:00Z", message: "Sent for review by Jo.", draft: draftOf(2) });
    const onLocked = vi.fn();
    const { result } = setup(onLocked);
    let refusal: string | null = "x";
    await act(async () => void (refusal = await result.current.choose(tile, { kind: "empty" })));
    expect(refusal).toBeNull();
    expect(onLocked).toHaveBeenCalledTimes(1);
    expect(toasts.toast).not.toHaveBeenCalled();
    expect(result.current.status).toEqual({ kind: "idle" });
    expect(result.current.draft?.version).toBe(2);
  });

  it("settled resolves to the draft the last queued choice left", async () => {
    actions.setChangeAction.mockResolvedValue({ status: "saved", draft: draftOf(5), looks: {} });
    const { result } = setup();
    let done: AdjustmentState | null = null;
    await act(async () => {
      void result.current.choose(tile, { kind: "empty" });
      done = await result.current.settled();
    });
    expect(actions.setChangeAction).toHaveBeenCalledTimes(1);
    expect(done).toMatchObject({ version: 5 });
  });
});
