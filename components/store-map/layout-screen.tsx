// /layout's body (spec §10, DECISIONS 11-09 A3): the read-only map, and the
// editor in the same area. Edit swaps the viewer for the editor in place;
// Done saves, swaps back and reloads the layout. + Add shows only while
// editing (DECISIONS 11-11). /layout/edit stays as the full-screen editor.

"use client";

import { PencilRuler } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { can, type Holder } from "@/lib/access/can";
import type { ChangeSet } from "@/lib/layout/diff";
import type { FetchReply, SaveReply } from "@/lib/layout/replies";
import type { Layout } from "@/lib/layout/types";
import type { FloorPlanogram, ProductLook } from "@/lib/planograms/types";
import { withoutParam } from "@/lib/url-params";

import { MapEditor } from "./map-editor";
import { MapViewer } from "./map-viewer";

type LayoutScreenProps = {
  storeId: string;
  layout: Layout;
  planograms: Readonly<Record<string, FloorPlanogram>>;
  looks: Readonly<Record<string, ProductLook>>;
  save: (storeId: string, changes: ChangeSet) => Promise<SaveReply>;
  fetchLatest: (storeId: string) => Promise<FetchReply>;
  /** Whose switches decide whether Edit shows; the server checks them again. */
  member: Holder;
  /** From /layout?zone= (checked as an id by the page, as a zone of this map by the viewer). */
  initialZone?: string;
  /** From /layout?n=: changes when the same zone is picked again, so the viewer starts over on it. */
  nonce?: string;
};

/** Changes whenever the loaded layout does, so the viewer starts over from it after editing. */
function layoutKey(layout: Layout): string {
  const text = JSON.stringify(layout);
  let hash = 5381;
  for (let i = 0; i < text.length; i++) hash = (hash * 33) ^ text.charCodeAt(i);
  return (hash >>> 0).toString(36);
}

export function LayoutScreen({ storeId, layout, planograms, looks, save, fetchLatest, member, initialZone, nonce = "" }: LayoutScreenProps) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const key = useMemo(() => layoutKey(layout), [layout]);
  // The viewer drops ?zone=&n= once used; while editing it is not there, so the entry params would stay.
  useEffect(() => {
    if (!editing) return;
    const clean = withoutParam(window.location.pathname + window.location.search + window.location.hash, "zone", "n");
    if (clean !== null) window.history.replaceState(null, "", clean);
  }, [editing, initialZone, nonce]);

  if (editing) {
    return (
      // Fills <main> edge to edge (it pads px-4 pt-6 on a phone, px-8 py-10 above), clear of the phone tabs.
      <div data-embedded-editor className="-mx-4 -mt-6 -mb-28 h-[calc(100dvh-3.5rem)] md:-mx-8 md:-my-10 md:h-dvh">
        <MapEditor
          storeId={storeId}
          initialLayout={layout}
          save={save}
          fetchLatest={fetchLatest}
          embedded
          onLeft={() => {
            setEditing(false);
            router.refresh();
          }}
        />
      </div>
    );
  }

  return (
    <>
      <PageHeader
        title="Store layout"
        actions={
          can(member, "layout.edit") ? (
            <Button icon variant="secondary" onClick={() => setEditing(true)} aria-label="Edit">
              <PencilRuler aria-hidden="true" strokeWidth={1.75} className="size-5" />
            </Button>
          ) : null
        }
      />
      <MapViewer key={`${key}:${initialZone ?? ""}:${nonce}`} layout={layout} planograms={planograms} looks={looks} storeKey={storeId} initialZone={initialZone} />
    </>
  );
}
