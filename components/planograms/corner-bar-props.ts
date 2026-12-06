// What the corner bar is given (corner-bar.tsx).

import type { PlanogramRow } from "@/lib/planograms/queries";

import type { SentRound } from "./review-send-dialog";
import type { DraftStatus } from "./use-planogram-draft";

export type CornerBarProps = {
  fixtureId: string;
  row: PlanogramRow | null;
  /** A draft exists and is the one being edited: Undo, Redo, Publish and Discard belong to it. */
  editing: boolean;
  draftVersion: number | null;
  /** The save state; only while editing. */
  status: DraftStatus | null;
  /** A draft or the latest version is shown, and the person may draft. */
  canAdd: boolean;
  onAdd: () => void;
  /** Auto-Build (0.8.8): the wand beside Add. Absent when AI is off for the app, on a past version and while the draft waits for review. */
  onAutoBuild?: () => void;
  /** Desktop with the products panel put away: Show products, beside Add. */
  onShowLibrary?: () => void;
  /** Desktop builder: the ⋯ has Keyboard shortcuts. */
  onShortcuts?: () => void;
  canPublish: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  dueDate: string | null;
  /** Setting the due date is publishing's: the ⋯ offers it only with that switch. */
  canSetDueDate: boolean;
  /** The draft was published or discarded. */
  onLeave: () => void;
  /** The product panel is open: it says Saved on its own line, so the corner indicator stops being a live region. */
  panelOpen?: boolean;
  /** Waiting for review: the draft can't change, so Undo, Redo, Publish, Send and Discard are gone. */
  locked?: boolean;
  /** A drafter who can't publish: Send for review where Publish would be. */
  canSend?: boolean;
  /** Waits for every pending save, then resolves to the draft's version (null: no draft). */
  flush?: () => Promise<number | null>;
  /** The draft was sent for review. */
  onSent?: (sent?: SentRound) => void;
  /** Something has been sent for review before: the ⋯ has Review history. */
  hasReviews?: boolean;
  /** tasks.manage: the ⋯ has Add task, to this address. */
  addTaskHref?: string | null;
};
