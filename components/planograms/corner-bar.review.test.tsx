// The corner bar and review (0.7.5 spec 5.2): Send for review where a drafter who cannot publish would otherwise have nothing,
// Publish for publishers (never both), only the ⋯ while the draft waits, and Review history in the ⋯ once something was sent.

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ previewPublishAction: vi.fn(), publishAction: vi.fn(), discardDraftAction: vi.fn() }));
vi.mock("@/app/(app)/planograms/actions", () => ({ ...actions, setDueDateAction: vi.fn() }));
const review = vi.hoisted(() => ({ previewDraftAction: vi.fn(), sendForReviewAction: vi.fn(), reviewHistoryAction: vi.fn() }));
vi.mock("@/app/(app)/planograms/review-actions", () => review);
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/lib/toast", () => ({ toast: vi.fn(), dismissToast: vi.fn() }));

import { CornerBar } from "./corner-bar";

type Props = React.ComponentProps<typeof CornerBar>;

const base: Props = {
  fixtureId: "fx",
  row: null,
  editing: true,
  draftVersion: 3,
  status: { kind: "idle" },
  canAdd: true,
  onAdd: vi.fn(),
  canPublish: false,
  canUndo: true,
  canRedo: true,
  onUndo: vi.fn(),
  onRedo: vi.fn(),
  dueDate: null,
  canSetDueDate: false,
  onLeave: vi.fn(),
  canSend: true,
  flush: vi.fn().mockResolvedValue(3),
  onSent: vi.fn(),
};
const show = (over: Partial<Props> = {}) => render(<CornerBar {...base} {...over} />);
const button = (name: string) => screen.queryByRole("button", { name });

describe("CornerBar review", () => {
  beforeEach(() => vi.clearAllMocks());

  it("a drafter who cannot publish gets Send for review and not Publish", () => {
    show();
    expect(button("Send for review")).not.toBeNull();
    expect(button("Publish")).toBeNull();
  });

  it("a publisher gets Publish and not Send for review", () => {
    show({ canPublish: true, canSend: false });
    expect(button("Publish")).not.toBeNull();
    expect(button("Send for review")).toBeNull();
  });

  it("Send for review opens its dialog, showing what changed", async () => {
    review.previewDraftAction.mockResolvedValue({ changes: [{ faceId: "f1", label: "Front", added: [{}], removed: [], moved: [], recounted: [] }], isEmpty: false, issues: [] });
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole("button", { name: "Send for review" }));
    expect(await screen.findByRole("dialog", { name: "Send for review?" })).toBeInTheDocument();
    expect(await screen.findByText("Front: 1 added")).toBeInTheDocument();
  });

  it("while it waits, only the ⋯ is left", () => {
    show({ locked: true, canAdd: false, hasReviews: true });
    for (const name of ["Undo", "Redo", "Add product", "Send for review", "Publish", "Discard draft"]) expect(button(name), name).toBeNull();
    expect(button("More actions")).not.toBeNull();
  });

  it("while it waits with nothing for the ⋯, the bar is gone", () => {
    const { container } = show({ locked: true, canAdd: false });
    expect(container.querySelector("[data-corner-bar]")).toBeNull();
  });

  it("the ⋯ lists Review history once something was sent, and opens it", async () => {
    review.reviewHistoryAction.mockResolvedValue([]);
    const user = userEvent.setup();
    show({ hasReviews: true });
    await user.click(screen.getByRole("button", { name: "More actions" }));
    await user.click(await screen.findByRole("menuitem", { name: "Review history" }));
    expect(await screen.findByRole("dialog", { name: "Review history" })).toBeInTheDocument();
    expect(review.reviewHistoryAction).toHaveBeenCalledWith("fx", null);
  });

  it("with nothing ever sent the ⋯ has no Review history, and no ⋯ at all without other items", () => {
    show();
    expect(button("More actions")).toBeNull();
  });
});
