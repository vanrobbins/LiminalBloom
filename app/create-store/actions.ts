// Server Actions for store creation.
//
// "use server" marks every export here as something the browser may ask the
// server to run. That makes each one a public entry point, so each must check
// the session itself -- never assume the caller was allowed to get here.
// See proposal section 8.3.

"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { setActiveStore } from "@/lib/access/set-active-store";
import { auth } from "@/lib/auth";
import { getCurrentMember } from "@/lib/current-member";
import { isSlugTaken } from "@/lib/store-errors";
import { MAX_STORES_CREATED, storesCreatedBy } from "@/lib/store-create-limit";
import { MAX_STORE_NAME, MIN_STORE_NAME, cleanStoreName } from "@/lib/store-name-limits";
import { slugify } from "@/lib/store-slug";
import { setStoreTimezone } from "@/lib/store-settings";
import { isTimezone } from "@/lib/time/zones";

export async function createStore(
  _previous: { error: string } | null,
  formData: FormData,
): Promise<{ error: string } | null> {
  // First, before anything is read: someone whose role requires two-factor and who has none yet may only
  // set it up on Account, so they can't make a store (a store they'd own) by calling this directly (A3b).
  // A person with no store yet is who this is for, so only these two kinds are turned away.
  const current = await getCurrentMember();
  if (current.kind === "signed-out") redirect("/sign-in");
  if (current.kind === "unconfirmed") return { error: "Confirm your email first. Open the link we sent you." };
  if (current.kind === "needs-terms") return { error: "Agree to the terms first. Reload the page." };
  if (current.kind === "needs-two-factor") return { error: "Set up two-step sign-in on Account first." };

  const requestHeaders = await headers();
  const session = await auth.api.getSession({ headers: requestHeaders });
  if (!session) {
    redirect("/sign-in");
  }

  const name = cleanStoreName(String(formData.get("name") ?? ""));
  if (!name) {
    return { error: `Give the store a name of ${MIN_STORE_NAME} to ${MAX_STORE_NAME} characters.` };
  }
  if ((await storesCreatedBy(session.user.id)) >= MAX_STORES_CREATED) {
    return { error: `You have already made ${MAX_STORES_CREATED} stores. Ask us if you need more.` };
  }

  const base = slugify(name);
  if (!base) {
    return { error: "That name has no letters or numbers in it." };
  }

  const timezone = String(formData.get("timezone") ?? "");
  if (!isTimezone(timezone)) {
    return { error: "Choose the store's time zone from the list." };
  }

  // Slugs are unique across every store, so a second "Pioneer Place" needs a
  // different one. Try the clean slug, then fall back to a suffixed version
  // rather than making the person rename their store.
  const candidates = [base, `${base}-${Math.random().toString(36).slice(2, 7)}`];

  let lastError = "Could not create the store.";

  for (const slug of candidates) {
    try {
      // Better Auth's afterCreateOrganization hook (lib/auth.ts) gives the
      // store its encryption key and settings, however the store was created.
      // keepCurrentActiveOrganization: without it the call also moves the session's activeOrganizationId,
      // which nothing reads any more; the store becomes active through setActiveStore below.
      const created = await auth.api.createOrganization({
        body: { name, slug, keepCurrentActiveOrganization: true },
        headers: requestHeaders,
      });
      // The hook gave it Pacific; the creator owns it, so their choice replaces that.
      if (created) {
        // The store exists either way; it keeps Pacific, which /store can change. A thrown
        // error must not reach the catch below either: "try again" would make a second store (B4).
        const outcome = await setStoreTimezone(created.id, session.user.id, timezone, 1).catch((error: unknown) => ({ status: error }));
        if (outcome.status !== "saved") console.error("create-store: time zone not saved", created.id, outcome.status);
      }

      // Make it the store this session is working in, and the one remembered for the next sign-in. The
      // creator is its Store Manager by now (the creation hook), so the access check passes. The store exists
      // either way: a failure here must not reach the catch below ("try again" would make a second store, B4), and
      // the next request picks a store from the remembered one or the first joined.
      if (created) {
        const switched = await setActiveStore(session.session.id, session.user.id, created.id).catch((error: unknown) => ({ status: error }));
        if (switched.status !== "switched") console.error("create-store: active store not set", created.id, switched.status);
      }

      redirect("/setup");
    } catch (error) {
      // `redirect()` works by throwing, so it must be re-thrown rather than
      // swallowed as a failure. This is a real and easy mistake to make.
      if (
        error instanceof Error &&
        error.message === "NEXT_REDIRECT"
      ) {
        throw error;
      }
      if (
        typeof error === "object" &&
        error !== null &&
        "digest" in error &&
        typeof error.digest === "string" &&
        error.digest.startsWith("NEXT_REDIRECT")
      ) {
        throw error;
      }
      // Only a taken slug is worth another try with the suffixed slug. Any
      // other failure would repeat, and its message (which can name server
      // configuration) is not for the person filling in the form.
      if (!isSlugTaken(error)) {
        return { error: "Could not create the store. Try again." };
      }
      lastError = "That store name is taken. Try another.";
    }
  }

  return { error: lastError };
}
