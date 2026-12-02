// The Share button on Planogram Detail and its sheet (phone) or dialog (tablet, desktop) (0.7.6 spec §4.1).
// Part 1, for every member: the member link, which opens in the right store. Part 2, for publishers only: public links.

"use client";

import { Share2 } from "lucide-react";
import { useState } from "react";

import { PHONE_QUERY, useMediaQuery } from "@/components/store-map/use-media-query";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";

import { ShareCopy } from "./share-copy";
import { SharePublicLinks } from "./share-public-links";

type ShareSheetProps = {
  fixtureId: string;
  planogramId: string;
  storeId: string;
  fixtureName: string;
  /** Holds planograms.publish: the server checks it again. */
  canPublish: boolean;
};

/** The member link, absolute: sign-in and store membership apply; ?store= lets the page offer the switch. */
export const memberLink = (origin: string, fixtureId: string, storeId: string) => `${origin}/planograms/${fixtureId}?store=${encodeURIComponent(storeId)}`;

function Body({ fixtureId, planogramId, storeId, fixtureName, canPublish }: ShareSheetProps) {
  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="share-team" className="flex flex-col gap-2">
        <h3 id="share-team" className="font-medium text-ink">
          Link for your team
        </h3>
        <p className="text-sm text-ink-muted">Teammates sign in, then see this planogram.</p>
        <ShareCopy url={memberLink(window.location.origin, fixtureId, storeId)} title={fixtureName} />
      </section>
      {canPublish ? <SharePublicLinks planogramId={planogramId} fixtureName={fixtureName} /> : null}
    </div>
  );
}

export function ShareSheet(props: ShareSheetProps) {
  const [open, setOpen] = useState(false);
  const isPhone = useMediaQuery(PHONE_QUERY);
  const body = open ? <Body {...props} /> : null;
  return (
    <>
      <Button variant="secondary" icon aria-label="Share" onClick={() => setOpen(true)}>
        <Share2 aria-hidden="true" strokeWidth={1.75} className="size-5" />
      </Button>
      {isPhone ? (
        <BottomSheet open={open} onOpenChange={setOpen} title="Share">
          {body}
        </BottomSheet>
      ) : (
        <Dialog open={open} onOpenChange={setOpen} title="Share">
          {body}
        </Dialog>
      )}
    </>
  );
}
