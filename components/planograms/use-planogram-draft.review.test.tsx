// The draft hook and review (0.7.5 spec 4.2): a save refused because the draft waits for review is no error, it flips the
// editor (once, no toast, nothing queued behind it is sent); `settled` waits for every queued save and says where they left the draft.

import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DraftState } from "@/lib/planograms/types";

import { usePlanogramDraft } from "./use-planogram-draft";

const actions = vi.hoisted(() => ({ saveChangeAction: vi.fn(), reloadDraftAction: vi.fn() }));
vi.mock("@/app/(app)/planograms/actions", () => actions);
const toasts = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@/lib/toast", () => toasts);

const draft = (n: number): DraftState => ({ planogramVersion: n, placements: [] });
const remove = { kind: "remove" as const, id: "00000000-0000-4000-8000-000000000001", version: 1 };

describe("usePlanogramDraft and review", () => {
  beforeEach(() => vi.resetAllMocks());

  it("an in-review refusal flips the editor: no toast, no refusal on the status line, the queue behind it dropped", async () => {
    actions.saveChangeAction.mockResolvedValue({ status: "in-review", by: "Jo", at: "2026-12-01T10:00:00Z", message: "Sent for review by Jo.", draft: draft(4) });
    const onInReview = vi.fn();
    const { result } = renderHook(() => usePlanogramDraft("fx", draft(1), vi.fn(), null, onInReview));
    await act(async () => {
      await Promise.all([result.current.save(remove), result.current.save(remove)]);
    });
    expect(onInReview).toHaveBeenCalledTimes(1);
    expect(actions.saveChangeAction).toHaveBeenCalledTimes(1);
    expect(toasts.toast).not.toHaveBeenCalled();
    expect(result.current.status).toEqual({ kind: "idle" });
    expect(result.current.draft).toEqual(draft(4));
  });

  it("settled waits for every queued save and resolves to the draft the last one left", async () => {
    actions.saveChangeAction.mockResolvedValueOnce({ status: "saved", draft: draft(2) }).mockResolvedValueOnce({ status: "saved", draft: draft(3) });
    const { result } = renderHook(() => usePlanogramDraft("fx", draft(1), vi.fn()));
    let done: DraftState | null = null;
    await act(async () => {
      void result.current.save(remove);
      void result.current.save(remove);
      done = await result.current.settled();
    });
    expect(actions.saveChangeAction).toHaveBeenCalledTimes(2);
    expect(done).toEqual(draft(3));
  });

  it("settled with nothing queued resolves to the draft held", async () => {
    const { result } = renderHook(() => usePlanogramDraft("fx", draft(1), vi.fn()));
    await expect(result.current.settled()).resolves.toEqual(draft(1));
  });
});
