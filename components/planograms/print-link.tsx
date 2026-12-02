// The Print button on Planogram Detail follows what is on screen (0.7.6 spec 6.2): the draft view prints the draft,
// a past version its version, the published view the floor. The draft/published switch is client state inside
// PlanogramScreen, so it reports here and the header's button (rendered by the server page) reads it.

"use client";

import { Printer } from "lucide-react";
import Link from "next/link";
import { createContext, useContext, useEffect, useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { printPath } from "@/lib/planograms/print";

const Showing = createContext<{ draft: boolean; setDraft: (draft: boolean) => void }>({ draft: false, setDraft: () => {} });

export function PrintViewProvider({ children }: { children: React.ReactNode }) {
  const [draft, setDraft] = useState(false);
  const value = useMemo(() => ({ draft, setDraft }), [draft]);
  return <Showing.Provider value={value}>{children}</Showing.Provider>;
}

/** PlanogramScreen says whether the draft is the view on screen. */
export function useReportDraftView(showing: boolean) {
  const { setDraft } = useContext(Showing);
  useEffect(() => {
    setDraft(showing);
    return () => setDraft(false);
  }, [showing, setDraft]);
}

export function PrintLink({ fixtureId, pastVersion }: { fixtureId: string; pastVersion?: number | null }) {
  const { draft } = useContext(Showing);
  return (
    <Button asChild variant="secondary" icon>
      <Link href={printPath(fixtureId, pastVersion, draft && !pastVersion)} aria-label="Print">
        <Printer aria-hidden="true" strokeWidth={1.75} className="size-5" />
      </Link>
    </Button>
  );
}
