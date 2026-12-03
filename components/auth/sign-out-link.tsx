// A quiet Sign out for pages that have no app shell and no other way out (/welcome, /admin/two-factor, /admin/verify),
// the same way /paused does it (components/paused/sign-out-button.tsx).

"use client";

import { useSignOut } from "@/components/shell/use-sign-out";
import { Button } from "@/components/ui/button";

export function SignOutQuiet() {
  const { signOut, isSigningOut } = useSignOut();
  return (
    <Button type="button" variant="ghost" loading={isSigningOut} loadingText="Signing out…" onClick={() => void signOut()}>
      Sign out
    </Button>
  );
}
