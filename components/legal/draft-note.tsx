// "Draft, under review" while LEGAL_DRAFT is true (packages/auth/src/terms.ts).

import { LEGAL_DRAFT } from "@liminal-bloom/auth/terms";

export function DraftNote() {
  if (!LEGAL_DRAFT) return null;
  return (
    <p role="note" className="mb-8 rounded-md border border-line bg-raised px-4 py-3 text-sm text-ink">
      <strong>Draft, under review.</strong> This text is being reviewed. Parts marked &quot;To fill&quot; are not final.
    </p>
  );
}
