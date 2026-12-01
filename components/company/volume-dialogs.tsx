// Add, rename and delete a volume group (0.7.4 spec 4.3). The server decides and refuses in words; the delete
// confirm names what it clears before it is asked.

"use client";

import { useEffect, useState } from "react";

import { addVolumeGroupAction, deleteVolumeGroupAction, renameVolumeGroupAction, volumeGroupImpactAction } from "@/app/(app)/company/actions";
import { Input } from "@/components/ui/input";
import { MAX_VOLUME_GROUPS } from "@/lib/companies/limits";
import type { VolumeGroupRow } from "@/lib/companies/groups-read";

import { ActionDialog } from "./action-dialog";

type Shared = { opener: HTMLElement | null; onClose: () => void };

export const MAX_VOLUME_NAME = 40;
const problem = (reply: { status: string; message: string }) => (reply.status === "saved" ? null : reply.message);

export function AddVolumeDialog(shared: Shared) {
  const [name, setName] = useState("");
  return (
    <ActionDialog {...shared} title="Add a volume group" description={`Up to ${MAX_VOLUME_GROUPS} per company, such as Low and High.`} confirm="Add volume group" loadingText="Adding…" ready={name.trim() !== ""} run={async () => problem(await addVolumeGroupAction(name))}>
      <Input label="Name" value={name} maxLength={MAX_VOLUME_NAME} autoFocus autoComplete="off" onChange={(event) => setName(event.target.value)} />
    </ActionDialog>
  );
}

export function RenameVolumeDialog({ group, ...shared }: Shared & { group: VolumeGroupRow }) {
  const [name, setName] = useState(group.name);
  return (
    <ActionDialog
      {...shared}
      title={`Rename ${group.name}`}
      confirm="Save name"
      loadingText="Saving…"
      ready={name.trim() !== "" && name.trim() !== group.name}
      run={async () => problem(await renameVolumeGroupAction(group.id, name, group.name, group.version))}
    >
      <Input label="Name" value={name} maxLength={MAX_VOLUME_NAME} autoFocus autoComplete="off" onChange={(event) => setName(event.target.value)} />
    </ActionDialog>
  );
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "3 stores lose their volume group. 2 product assignments to High are removed; stores keep what they carry." */
export function deleteImpactText(name: string, stores: number, products: number): string {
  const first = stores === 1 ? "1 store loses its volume group." : `${plural(stores, "store")} lose their volume group.`;
  const second = products === 0 ? `No product assignments to ${name} are removed;` : `${plural(products, "product assignment")} to ${name} ${products === 1 ? "is" : "are"} removed;`;
  return `${first} ${second} stores keep what they carry.`;
}

export function DeleteVolumeDialog({ group, ...shared }: Shared & { group: VolumeGroupRow }) {
  const [text, setText] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    volumeGroupImpactAction(group.id)
      .then((impact) => {
        if (!current) return;
        if (impact.status === "ok") setText(deleteImpactText(group.name, impact.stores, impact.products));
        else setFailed(impact.message);
      })
      .catch(() => current && setFailed("Couldn't check what this would remove. Check your connection and try again."));
    return () => {
      current = false;
    };
  }, [group.id, group.name]);
  return (
    <ActionDialog
      {...shared}
      title={`Delete ${group.name}?`}
      description={failed ?? text ?? "Checking what this removes…"}
      confirm="Delete volume group"
      loadingText="Deleting…"
      danger
      ready={text !== null}
      run={async () => problem(await deleteVolumeGroupAction(group.id))}
    />
  );
}
