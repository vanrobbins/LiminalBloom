// The with-words for a block (0.8.3 spec §4.5): shared by the My Day page and the Hub card so they read the same.
import type { MyDayBlock } from "./types";

export const andList = (names: string[]): string => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

export const withWords = (b: Pick<MyDayBlock, "wholeTeam" | "others">): string =>
  b.wholeTeam ? "With the whole team" : b.others.length > 0 ? `With ${andList(b.others)}` : "On your own";
