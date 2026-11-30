// Exists only for the Liveblocks free plan, which injects a "Liveblocks" badge (#liveblocks-badge,
// position:fixed with inline offsets) that we may not remove. Deleted with the Cloudflare move
// (DECISIONS 11-30). Placement: top-right from md up (the sidebar layout); on a phone, bottom-right
// just above the fixed tab bar (components/shell/nav-links.tsx: min-h-14 links + 1px border = 57px).
// The inline offsets need !important to be overridden; Liveblocks' own hide button keeps working.

const STYLE_ID = "liveblocks-badge-placement";

/** Tab bar height (56px link + 1px top border) plus the badge's own 12px gap. */
const PHONE_BOTTOM = "69px";

/** md breakpoint is 768px; "below md" is max-width 767.98px. */
const CSS = `@media (max-width: 767.98px) { #liveblocks-badge { top: auto !important; bottom: ${PHONE_BOTTOM} !important; } }`;

/** Add the placement stylesheet once. Call alongside createClient({ badgeLocation: "top-right" }). */
export function placeBadge(): void {
  if (typeof document === "undefined" || document.getElementById(STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.appendChild(style);
}
