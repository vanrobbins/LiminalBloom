// Own status in the tablet and desktop account dropdown: a submenu of the three choices, arrow keys and all. The text
// is edited on the Account page (a text box inside a menu would lose its keys to the menu), reached by the last item.

"use client";

import { MessageSquareText } from "lucide-react";
import Link from "next/link";

import {
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu";
import type { PresenceStatus } from "@/lib/presence/merge";

import { useOwnStatus } from "./own-status";
import { STATUS_WORDS } from "./status-picker";
import { useSaveStatus } from "./use-save-status";

export function StatusMenuItems() {
  const shared = useOwnStatus();
  const { value, status, save } = useSaveStatus(shared?.own ?? { status: "online", statusText: null });
  if (!shared) return null;
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger data-status-menu>Status: {STATUS_WORDS[value.status]}</DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        <DropdownMenuRadioGroup value={value.status} onValueChange={(next) => void save({ status: next as PresenceStatus, statusText: value.statusText })}>
          {(Object.keys(STATUS_WORDS) as PresenceStatus[]).map((choice) => (
            // Stays open, so how the save went is read where it was made.
            <DropdownMenuRadioItem key={choice} value={choice} onSelect={(event) => event.preventDefault()}>
              {STATUS_WORDS[choice]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuItem asChild>
          <Link href="/account#status">
            <MessageSquareText aria-hidden="true" strokeWidth={1.75} className="size-4 shrink-0" />
            {value.statusText ? `Note: ${value.statusText}` : "Add a note"}
          </Link>
        </DropdownMenuItem>
        {status.kind === "refused" ? (
          <p role="status" aria-live="polite" className="px-3 py-2 text-sm text-danger">
            {status.message}
          </p>
        ) : null}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}
