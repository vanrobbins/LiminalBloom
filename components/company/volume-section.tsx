// /company's Volume groups (0.7.4 spec 5.3): the company's own groupings of stores by how much they sell (Low, High).
// With `company.structure`: Add, and Rename and Delete in each row's menu, up to the cap; without it the rows are read-only.

"use client";

import { PenLine, Plus, Trash2 } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { VolumeGroupRow } from "@/lib/companies/groups-read";
import { MAX_VOLUME_GROUPS } from "@/lib/companies/limits";

import { RowMenu } from "./row-menu";
import { AddVolumeDialog, DeleteVolumeDialog, RenameVolumeDialog } from "./volume-dialogs";

type Open = { kind: "add"; opener: HTMLElement | null } | { kind: "rename" | "delete"; group: VolumeGroupRow; opener: HTMLElement | null };

const ICON = { "aria-hidden": true, strokeWidth: 1.75, className: "size-4 shrink-0" } as const;
const stores = (n: number) => `${n} ${n === 1 ? "store" : "stores"}`;

export function VolumeSection({ groups, canEdit }: { groups: VolumeGroupRow[]; canEdit: boolean }) {
  const [open, setOpen] = useState<Open | null>(null);
  const shared = { opener: open?.opener ?? null, onClose: () => setOpen(null) };
  const full = groups.length >= MAX_VOLUME_GROUPS;
  return (
    <Card compact role="region" aria-labelledby="company-volume-heading">
      <div className="mb-3 flex items-center gap-3">
        <h2 id="company-volume-heading" className="flex-1 text-lg font-semibold text-ink">
          Volume
        </h2>
        {canEdit ? (
          <Button variant="secondary" disabled={full} onClick={(event) => setOpen({ kind: "add", opener: event.currentTarget })}>
            <Plus {...ICON} />
            Add volume group
          </Button>
        ) : null}
      </div>
      {canEdit && full ? <p className="mb-2 text-sm text-ink-muted">A company can have up to {MAX_VOLUME_GROUPS} volume groups. Delete one to add another.</p> : null}
      {groups.length === 0 ? (
        <p className="text-ink-muted">{canEdit ? "No volume groups yet. Add one, such as Low or High, to group stores by how much they sell." : "No volume groups yet."}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line-subtle">
          {groups.map((group) => (
            <li key={group.id} className="flex items-center gap-3 py-2">
              <span className="min-w-0 flex-1 wrap-break-word text-ink">
                <span className="font-medium">{group.name}</span>
                <span className="text-ink-muted"> · {stores(group.stores)}</span>
              </span>
              {canEdit ? (
                <RowMenu
                  name={group.name}
                  actions={[
                    { label: "Rename", icon: <PenLine {...ICON} />, run: (opener) => setOpen({ kind: "rename", group, opener }) },
                    { label: "Delete", icon: <Trash2 {...ICON} />, danger: true, run: (opener) => setOpen({ kind: "delete", group, opener }) },
                  ]}
                />
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {open?.kind === "add" ? <AddVolumeDialog {...shared} /> : null}
      {open?.kind === "rename" ? <RenameVolumeDialog {...shared} group={open.group} /> : null}
      {open?.kind === "delete" ? <DeleteVolumeDialog {...shared} group={open.group} /> : null}
    </Card>
  );
}
