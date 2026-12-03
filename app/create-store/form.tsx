// The form itself. Split from page.tsx because it needs client-side state
// for the pending and error states; the page around it stays a Server
// Component. This is the "push 'use client' down" rule from CODESTYLE.md.

"use client";

import { unstable_rethrow } from "next/navigation";
import { useActionState, useState } from "react";

import { TimezonePicker } from "@/components/time/timezone-picker";
import { useDeviceTimezone } from "@/components/time/use-device-timezone";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CONNECTION_ERROR } from "@/lib/connection-error";
import { startingZone } from "@/lib/time/zones";

import { createStore } from "./actions";

/** Offline, the action rejects; a redirect() must still go through (unstable_rethrow). */
async function createStoreOrExplain(previous: { error: string } | null, formData: FormData) {
  try {
    return await createStore(previous, formData);
  } catch (error) {
    unstable_rethrow(error);
    return { error: CONNECTION_ERROR };
  }
}

/** The store name needs 2 characters; the message sits under the field instead of the browser's bubble. */
export function storeNameProblem(name: string): string | undefined {
  return name.trim().length < 2 ? "Enter a store name (at least 2 characters)." : undefined;
}

export function CreateStoreForm() {
  const [state, formAction, pending] = useActionState(createStoreOrExplain, null);
  const [nameError, setNameError] = useState<string | undefined>();
  // Prefilled from the device once it is known; keyed so the picker restarts on it.
  const zone = startingZone(useDeviceTimezone());

  return (
    <form
      action={formAction}
      noValidate
      onSubmit={(event) => {
        const field = event.currentTarget.elements.namedItem("name") as HTMLInputElement | null;
        const problem = storeNameProblem(field?.value ?? "");
        setNameError(problem);
        if (problem) {
          event.preventDefault();
          field?.focus();
        }
      }}
      className="flex flex-col gap-4"
    >
      <Input label="Store name" name="name" required minLength={2} placeholder="Pioneer Place" error={nameError} />
      <TimezonePicker key={zone} name="timezone" defaultZone={zone} />

      {state?.error ? (
        <p role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      ) : null}

      <Button type="submit" loading={pending} loadingText="Creating store…">
        Create store
      </Button>
    </form>
  );
}
