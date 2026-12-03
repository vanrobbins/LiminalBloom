// The Roles screen (spec 0.7, 4.8 "Roles screen design"): what each role can do, edited in one staged
// batch with a summary before saving, plus rename, add, move, reset and delete. The server decides
// which rows and cells are editable and checks every write again, with the nesting rule over the
// whole saved batch (DECISIONS 11-11). The dialogs and their focus rules live here (part 8): they
// open from state, so Radix has no Trigger to return focus to and the screen does it.

"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { PageHeader } from "@/components/shell/page-header";
import { nestingText } from "@/lib/access/nesting";
import { EDITABLE_SWITCHES, type RoleAction, type RoleRow, type RolesView } from "@/lib/access/roles-view";
import type { Switch } from "@/lib/access/switches";
import { toast } from "@/lib/toast";

import { ActivityCard } from "./activity-card";
import { AddRoleButton } from "./add-role-button";
import { AddRoleDialog } from "./add-role-dialog";
import { DeleteDialog } from "./delete-dialog";
import { DiscardDialog } from "./discard-dialog";
import { RenameDialog } from "./rename-dialog";
import { ResetDialog } from "./reset-dialog";
import { ReviewDialog } from "./review-dialog";
import { RoleFold } from "./role-fold";
import { RoleTable } from "./role-table";
import { RolesIntro } from "./roles-intro";
import { changedRows, stagedProblem, toggled, type Staged } from "./staged";
import { StagedBar } from "./staged-bar";
import { useFocusAfter } from "./use-focus-after";
import { useMoveRole } from "./use-move-role";
import { useRequireTwoFactor } from "./use-require-two-factor";
import { WideDeleteDialog } from "./wide-delete-dialog";

type Open = { kind: "review" } | { kind: "discard" } | { kind: "add" } | { kind: "rename" | "reset" | "delete"; row: RoleRow } | null;

export function RolesScreen({ view }: { view: RolesView }) {
  const router = useRouter();
  const [staged, setStaged] = useState<Staged>({});
  const [open, setOpen] = useState<Open>(null);
  const [openFolds, setOpenFolds] = useState<ReadonlySet<string>>(new Set());
  // A role just added opens its fold, until a fold is next touched.
  const [added, setAdded] = useState<string | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const { focusAfter, armTitle, takeTitle } = useFocusAfter();
  const { move, said, setSaid } = useMoveRole({ refresh: () => router.refresh(), focusAfter });
  const toggleTwoFactor = useRequireTwoFactor({ refresh: () => router.refresh(), setSaid });
  const refusal = said?.refused ? said : null;

  const count = Object.keys(staged).length;
  const problem = stagedProblem(view.roles, staged);
  const hold = count > 0 ? "Save or discard your changes first." : undefined;
  const toggle = (row: RoleRow, permission: Switch) => setStaged((now) => toggled(now, row, permission));

  // After Save or Discard focus goes to the first checkbox that was changed.
  function firstChanged() {
    const row = changedRows(view.roles, staged)[0];
    const permission = row && EDITABLE_SWITCHES.find((s) => staged[row.id].includes(s) !== row.switches.includes(s));
    return row && permission ? `input[data-role="${row.id}"][data-permission="${permission}"]` : null;
  }

  function openFrom(trigger: HTMLElement, next: NonNullable<Open>) {
    opener.current = trigger;
    setOpen(next);
  }

  function onAction(row: RoleRow, action: RoleAction, trigger: HTMLElement) {
    if (action === "up" || action === "down") return void move(row, action);
    if (action === "two-factor") return void toggleTwoFactor(row);
    openFrom(trigger, { kind: action, row });
  }

  function backToOpener(event: Event) {
    event.preventDefault();
    opener.current?.focus();
  }

  const finish = (title: string, focus?: () => void) => {
    toast({ tone: "success", title });
    focus?.();
    router.refresh();
    setOpen(null);
  };

  return (
    <div className="mx-auto w-full max-w-5xl">
      <PageHeader
        title={view.wide ? "Company-wide roles" : "Roles and permissions"}
        actionsBelow
        back={view.wide ? { href: "/company", label: "Company" } : { href: "/store", label: "Store" }}
        actions={view.wide?.canEdit === false ? null : <AddRoleButton holdBack={hold} onOpen={(trigger) => openFrom(trigger, { kind: "add" })} />}
      />
      <RolesIntro wide={view.wide} />
      <p aria-live="polite" className="sr-only">
        {count === 0 ? "" : count === 1 ? "1 role changed" : `${count} roles changed`}
      </p>
      <p role="status" aria-live="polite" className="sr-only">
        {said?.text ?? ""}
      </p>
      {/* The company-wide screen has no matrix: its built-in rows are empty cells, so it shows the folds at every width. */}
      {view.wide ? null : (
        <div className="hidden md:block">
          <RoleTable view={view} staged={staged} refusal={refusal} onToggle={toggle} onAction={onAction} />
        </div>
      )}
      <div className={`flex flex-col ${view.wide ? "" : "md:hidden"}`}>
        {view.roles.map((row) => (
          <RoleFold
            key={row.id}
            view={view}
            row={row}
            staged={staged}
            refusal={refusal}
            open={openFolds.has(row.id) || row.name === added}
            onOpen={() => {
              setAdded(null);
              setOpenFolds((now) => new Set(now.has(row.id) ? [...now].filter((id) => id !== row.id) : [...now, row.id]));
            }}
            onToggle={toggle}
            onAction={onAction}
          />
        ))}
      </div>
      {count > 0 ? (
        <StagedBar
          count={count}
          problem={problem ? nestingText(problem) : null}
          onDiscard={(trigger) => openFrom(trigger, { kind: "discard" })}
          onReview={(trigger) => openFrom(trigger, { kind: "review" })}
        />
      ) : null}
      <ActivityCard lines={view.activity} />
      {open?.kind === "review" ? (
        <ReviewDialog
          kind={view.storeKind}
          rows={view.roles}
          staged={staged}
          stores={view.wide?.stores}
          onCloseAutoFocus={backToOpener}
          onClose={(saved, stale) => {
            if (saved === null) {
              if (stale) setStaged({});
              return setOpen(null);
            }
            finish(`Saved changes to ${saved === 1 ? "1 role" : `${saved} roles`}`, () => focusAfter(firstChanged()));
            setStaged({});
          }}
        />
      ) : null}
      {open?.kind === "discard" ? (
        <DiscardDialog
          count={count}
          onCloseAutoFocus={backToOpener}
          onClose={(discarded) => {
            // After a discard focus goes to the first checkbox that was changed; after Cancel it stays on Discard.
            if (discarded) {
              focusAfter(firstChanged());
              setStaged({});
            }
            setOpen(null);
          }}
        />
      ) : null}
      {open?.kind === "add" ? (
        <AddRoleDialog
          view={view}
          onCloseAutoFocus={backToOpener}
          onClose={(name) => {
            if (name === null) return setOpen(null);
            setAdded(name);
            finish(`Added ${name}`, () => focusAfter(`[data-role-name="${name}"], [data-role-fold="${name}"] button`));
          }}
        />
      ) : null}
      {open?.kind === "rename" ? (
        <RenameDialog key={open.row.id} row={open.row} onCloseAutoFocus={backToOpener} onClose={(done) => (done ? finish(`Renamed ${done.from} to ${done.to}`) : setOpen(null))} />
      ) : null}
      {open?.kind === "reset" ? (
        <ResetDialog key={open.row.id} row={open.row} kind={view.storeKind} onCloseAutoFocus={backToOpener} onClose={(name) => (name ? finish(`Reset ${name}`) : setOpen(null))} />
      ) : null}
      {open?.kind === "delete" && view.wide ? (
        <WideDeleteDialog
          key={open.row.id}
          row={open.row}
          destinations={view.wide.destinations}
          onCloseAutoFocus={(event) => (takeTitle() ? event.preventDefault() : backToOpener(event))}
          onClose={(done) => (done ? finish(done, armTitle) : setOpen(null))}
        />
      ) : null}
      {open?.kind === "delete" && !view.wide ? (
        <DeleteDialog
          key={open.row.id}
          row={open.row}
          destinations={view.roles.filter((r) => r.editable)}
          canMovePeople={view.canMovePeople}
          onCloseAutoFocus={(event) => (takeTitle() ? event.preventDefault() : backToOpener(event))}
          onClose={(done) => (done ? finish(done, armTitle) : setOpen(null))}
        />
      ) : null}
    </div>
  );
}
