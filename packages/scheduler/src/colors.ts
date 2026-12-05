// Category hue to CSS custom properties, light and dark (spec §6.3, §5.4). The hue is a number from the
// database, never a string from the browser; text is always the foreground token, so contrast never depends on
// the hue, and the label always shows, so colour is never the only signal.

export const TEXT_CLASS = "text-ink";

export type BlockColors = {
  "--block-bg": string;
  "--block-border": string;
  "--block-bg-dark": string;
  "--block-border-dark": string;
};

export const DEFAULT_CATEGORIES = [
  { name: "Connect", hue: 210 },
  { name: "Set", hue: 150 },
  { name: "Refold", hue: 30 },
  { name: "Process", hue: 280 },
  { name: "Support", hue: 340 },
  { name: "Break", hue: 90 },
] as const;

/** A whole hue 0..359; anything else becomes the nearest valid one. */
export function cleanHue(hue: number): number {
  return Number.isFinite(hue) ? ((Math.round(hue) % 360) + 360) % 360 : 0;
}

/** Variables for a block with a colour. Border lightness keeps 3:1 against the surface in both themes. */
export function blockColors(hue: number): BlockColors {
  const h = cleanHue(hue);
  return {
    "--block-bg": `oklch(0.94 0.04 ${h})`,
    "--block-border": `oklch(0.52 0.12 ${h})`,
    "--block-bg-dark": `oklch(0.3 0.05 ${h})`,
    "--block-border-dark": `oklch(0.72 0.11 ${h})`,
  };
}

/** A block with no colour (its colour was deleted): neutral, no hue. */
export const NEUTRAL_COLORS: BlockColors = {
  "--block-bg": "oklch(0.95 0 0)",
  "--block-border": "oklch(0.52 0 0)",
  "--block-bg-dark": "oklch(0.3 0 0)",
  "--block-border-dark": "oklch(0.72 0 0)",
};

export const colorsFor = (hue: number | null): BlockColors => (hue === null ? NEUTRAL_COLORS : blockColors(hue));
