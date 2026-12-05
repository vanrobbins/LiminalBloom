// The name of a hue, for the Colours dialog ("Hue (blue)"). Copied from the app's colour family so the package stands alone.

/** The eight names a hue falls into, each at its centre in degrees. */
const HUE_NAMES: [number, string][] = [
  [25, "red"], [55, "orange"], [95, "yellow"], [145, "green"], [195, "teal"], [255, "blue"], [305, "purple"], [350, "pink"],
];

export function hueName(h: number): string {
  const distance = (a: number) => Math.min(Math.abs(a - h), 360 - Math.abs(a - h));
  return HUE_NAMES.reduce((best, next) => (distance(next[0]) < distance(best[0]) ? next : best))[1];
}
