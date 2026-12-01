// The planogram screen and review (0.7.5 spec 4.2, 5.2): a draft waiting for review is read-only under its banner, the actions
// each viewer gets, and a sent-back draft is editable again under its note.

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/(app)/planograms/actions", () => ({
  pickerSearch: async () => [],
  beginDraftAction: async () => null,
  reloadDraftAction: async () => null,
  saveChangeAction: async () => null,
  startDraftAction: async () => null,
  discardDraftAction: async () => null,
  setDueDateAction: async () => null,
  previewPublishAction: async () => null,
  publishAction: async () => null,
}));
vi.mock("@/app/(app)/planograms/review-actions", () => ({ previewDraftAction: async () => null, sendForReviewAction: async () => null, withdrawReviewAction: async () => null, requestChangesAction: async () => null, reviewHistoryAction: async () => [] }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("next/link", () => ({ default: ({ href, children, ...props }: React.ComponentProps<"a">) => <a href={href} {...props}>{children}</a> }));
vi.mock("@/components/store-map/use-media-query", () => ({ PHONE_QUERY: "", useMediaQuery: () => false }));

import type { Switch } from "@/lib/access/switches";
import type { PublishedVersion } from "@/lib/planograms/queries";
import type { Round } from "@/lib/planograms/review";
import type { DraftState, PlacementView, PlanogramFace, PlanogramScope } from "@/lib/planograms/types";

import { PlanogramScreen } from "./planogram-screen";

const front: PlanogramFace = { faceId: "00000000-0000-4000-8000-000000000001", fixtureId: "r", fixtureName: "Rack 1", fixtureType: "rack", side: "front", setSide: null, label: "Front", columns: 4, rows: 3 };
const scope: PlanogramScope = { fixtureId: "r", fixtureName: "Rack 1", isSet: false, faces: [front] };
const cells = { col: 0, row: 0, colSpan: 2, rowSpan: 1, presentation: "folded" as const, pieceCount: 4 };
const pant: PlacementView = { ...cells, id: "d1", faceId: front.faceId, productId: "pant", productName: "Pant", styleNumber: "P-1", version: 1, depth: 0, imageKey: null, categoryName: "Denim" };
const published: PublishedVersion = {
  number: 1,
  publishedAt: new Date("2026-10-08T12:00:00Z"),
  publishedByName: "Van",
  summary: null,
  placements: [{ ...cells, faceId: front.faceId, faceLabel: "Front", side: "front", fixtureId: "r", fixtureName: "Rack 1", productId: "pant", productName: "Pant", styleNumber: "P-1" }],
};
const draft: DraftState = { planogramVersion: 3, placements: [pant] };
const round = (over: Partial<Round> = {}): Round => ({
  id: "r1",
  planogramId: "p1",
  adjustmentId: null,
  state: "waiting",
  draftVersion: 3,
  sentBy: "jo",
  sentByName: "Jo",
  sentNote: "Moved denim",
  decidedBy: null,
  decidedByName: null,
  decidedNote: null,
  decidedAt: null,
  draftEnded: false,
  publishedNumber: null,
  version: 1,
  createdAt: new Date("2026-12-01T10:00:00Z"),
  ...over,
});

const show = (switches: Switch[], viewer: string, review: Round | null) =>
  render(
    <PlanogramScreen
      member={{ switches }}
      scope={scope}
      row={null}
      latest={published}
      draft={draft}
      viewing={null}
      looks={{}}
      highlightProductId={null}
      dueDate={null}
      today="2026-12-01"
      userId={viewer}
      review={review}
      now="2026-12-01T12:00:00Z"
      hasReviews
    />,
  );
const button = (name: string) => screen.queryByRole("button", { name });
const DRAFTER: Switch[] = ["view", "planograms.draft"];
const PUBLISHER: Switch[] = ["view", "planograms.draft", "planograms.publish"];

describe("PlanogramScreen waiting for review", () => {
  it("the sender sees the banner with Withdraw, and nothing that edits", () => {
    show(DRAFTER, "jo", round());
    expect(screen.getByTestId("review-banner")).toHaveTextContent("Sent for review by Jo, 2 h ago · 'Moved denim'");
    expect(button("Withdraw")).not.toBeNull();
    for (const name of ["Undo", "Redo", "Add product", "Send for review", "Publish", "Discard draft"]) expect(button(name), name).toBeNull();
  });

  it("a tap on a tile selects it but opens no editor, and the grid has no handles", async () => {
    const user = userEvent.setup();
    const { container } = show(DRAFTER, "jo", round());
    await user.click(screen.getAllByRole("button", { name: /Pant/ })[0]);
    expect(container.querySelector("[data-placement-editor]")).toBeNull();
    expect(container.querySelector("[data-handle]")).toBeNull();
  });

  it("another drafter has the banner and no actions", () => {
    show(DRAFTER, "sam", round());
    expect(screen.getByTestId("review-banner")).toBeInTheDocument();
    for (const name of ["Withdraw", "Publish", "Request changes"]) expect(button(name), name).toBeNull();
  });

  it("a publisher gets Publish, Request changes and Withdraw in the banner", () => {
    show(PUBLISHER, "kim", round());
    for (const name of ["Publish", "Request changes", "Withdraw"]) expect(button(name), name).not.toBeNull();
  });

  it("Publish in the banner opens the publish confirm", async () => {
    const user = userEvent.setup();
    show(PUBLISHER, "kim", round());
    await user.click(screen.getByRole("button", { name: "Publish" }));
    expect(await screen.findByRole("dialog", { name: /^Publish to / })).toBeInTheDocument();
  });

  it("a sent-back draft reads its note and can be edited and sent again", () => {
    show(DRAFTER, "jo", round({ state: "changes_requested", decidedByName: "Sam", decidedNote: "Swap the knit" }));
    expect(screen.getByTestId("review-banner")).toHaveTextContent("Changes requested by Sam · 'Swap the knit'");
    for (const name of ["Undo", "Redo", "Add product", "Send for review", "Discard draft"]) expect(button(name), name).not.toBeNull();
  });

  it("with no round a drafter has Send for review and no banner", () => {
    show(DRAFTER, "jo", null);
    expect(screen.queryByTestId("review-banner")).toBeNull();
    expect(button("Send for review")).not.toBeNull();
    expect(button("Publish")).toBeNull();
  });

  it("a publisher has Publish and no Send for review", () => {
    show(PUBLISHER, "kim", null);
    expect(button("Publish")).not.toBeNull();
    expect(button("Send for review")).toBeNull();
  });
});
