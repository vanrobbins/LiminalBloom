// Where a person who has not agreed yet is sent: /agree, carrying the page they asked for in `?next=` (0.8.10.5). The path
// comes from the proxy's `x-path` header; it is checked as any return path is, and /agree never returns to itself.

import { safeReturnPath } from "@/lib/return-path";

export const AGREE_PATH = "/agree";

/** `/agree?next=<path>` for a safe, other path; else `/agree`. */
export function agreePath(asked: string | null | undefined): string {
  const next = safeReturnPath(asked);
  if (!next || /^\/agree(?:[/?#]|$)/.test(next)) return AGREE_PATH;
  return `${AGREE_PATH}?next=${encodeURIComponent(next)}`;
}
