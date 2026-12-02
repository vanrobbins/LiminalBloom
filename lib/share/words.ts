// What the share sheet says (0.7.6 spec §2, §4.1). Never "token", "revoke" or "expire": links end or are turned off.

// Mirrors PLANOGRAM_CAP and STORE_CAP in links.ts (server-only, so not importable here); words.test.ts pins them equal.
export const PLANOGRAM_CAP_TEXTED = 5;
export const STORE_CAP_TEXTED = 50;

/** A link as the sheet lists it: plain data, no secret and no hash. */
export type ShareLinkView = {
  id: string;
  createdByName: string;
  expiresAt: string;
  turnedOffAt: string | null;
  turnedOffByName: string | null;
  openCount: number;
  active: boolean;
};

export const CAP_TEXT = {
  "planogram-cap": `This planogram has ${PLANOGRAM_CAP_TEXTED} public links. Turn one off to make another.`,
  "store-cap": `This store has ${STORE_CAP_TEXTED} public links across all planograms. Turn one off to make another.`,
  "not-published": "Publish this planogram before making a public link.",
} as const;
