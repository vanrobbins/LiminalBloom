// Exists only for the Liveblocks free plan, which injects a "Liveblocks" badge (#liveblocks-badge,
// position:fixed with inline offsets) that we may not remove. Deleted with the Cloudflare move
// (DECISIONS 11-30). Placement: top-right from md up (the sidebar layout); on a phone, bottom-right
// just above the fixed tab bar (components/shell/nav-links.tsx: min-h-14 links + 1px border = 57px).
// The inline offsets need !important to be overridden; Liveblocks' own hide button keeps working.
// The badge's link and hide button ship unnamed and under 44px, so we name them and size them here.

const STYLE_ID = "liveblocks-badge-placement";
const BADGE_ID = "liveblocks-badge";
const HIDE_ID = "liveblocks-badge-hide-button";

export const LINK_LABEL = "Powered by Liveblocks (opens in a new tab)";
export const HIDE_LABEL = "Hide the Liveblocks badge";

/** Tab bar height (56px link + 1px top border) plus the badge's own 12px gap. */
const PHONE_BOTTOM = "69px";

/**
 * md breakpoint is 768px; "below md" is max-width 767.98px. The hide button is laid out beside the
 * link (not over its corner) so both are 44px targets without covering each other.
 */
const CSS = `
@media (max-width: 767.98px) { #${BADGE_ID} { top: auto !important; bottom: ${PHONE_BOTTOM} !important; } }
#${BADGE_ID} { display: flex; align-items: center; }
#${BADGE_ID} a, #${HIDE_ID} { min-height: 44px; min-width: 44px; display: inline-flex; align-items: center; justify-content: center; }
#${HIDE_ID} { position: static !important; }
`;

/** Give the injected link and hide button accessible names. Returns true once both are present. */
export function labelBadge(): boolean {
  const badge = document.getElementById(BADGE_ID);
  const link = badge?.querySelector("a");
  const hide = document.getElementById(HIDE_ID);
  if (!link || !hide) return false;
  link.setAttribute("aria-label", LINK_LABEL);
  hide.setAttribute("aria-label", HIDE_LABEL);
  return true;
}

/** Add the placement stylesheet once and label the badge as soon as it appears. */
export function placeBadge(): void {
  if (typeof document === "undefined" || document.getElementById(STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.appendChild(style);

  if (labelBadge() || typeof MutationObserver === "undefined") return;
  const observer = new MutationObserver(() => {
    if (labelBadge()) observer.disconnect();
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
}
