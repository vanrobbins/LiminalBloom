// The Invite button on the Store panel's title row and the dialog it opens (spec 0.7, 4.8
// part 1). On a phone a 44 px icon (UserPlus, named "Invite someone"), as Add product
// does; from 768 px a labelled button. Shown only to someone who may invite into at
// least one role: the page decides, and the server checks again.

"use client";

import { UserPlus } from "lucide-react";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import type { RoleChoice } from "@/lib/access/people-view";

import { InviteDialog } from "./invite-dialog";

/** `defaultOpen`: the setup list sends people here with the dialog open (`?invite=1`). */
export function InviteControl({ roles, defaultOpen = false }: { roles: RoleChoice[]; defaultOpen?: boolean }) {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  // Radix returns focus to a Trigger, and this dialog opens from state, so the button remembers itself.
  const opener = useRef<HTMLElement | null>(null);
  // The fallback when the dialog opened from the URL (defaultOpen) and no click remembered the button.
  const trigger = useRef<HTMLButtonElement>(null);

  function open(event: React.MouseEvent<HTMLElement>) {
    opener.current = event.currentTarget;
    setIsOpen(true);
  }

  return (
    <>
      <Button ref={trigger} icon aria-label="Invite someone" onClick={open}>
        <UserPlus aria-hidden="true" strokeWidth={1.75} className="size-5" />
      </Button>
      {isOpen ? (
        <InviteDialog
          roles={roles}
          onClose={() => setIsOpen(false)}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            (opener.current ?? trigger.current)?.focus();
          }}
        />
      ) : null}
    </>
  );
}
