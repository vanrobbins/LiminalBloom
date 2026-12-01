// What the style and size actions send back: the writes' outcomes in the shape the screens read. A refusal
// carries the field and the words to show beside it.

import type { SaveOutcome } from "./write";

export type EditReply<T extends object = object> =
  | ({ status: "saved" } & T)
  | { status: "forbidden" }
  | { status: "conflict" }
  | { status: "not-found" }
  | { status: "invalid"; field: string; message: string };

export const styleCategoryText = "Colorways of a style share a category. Remove it from the style first, or choose the style's category.";
const duplicateText = {
  name: "That name is taken.",
  styleNumber: "Another style already uses this number.",
  sku: "Another size already uses this SKU.",
  label: "This colorway already has that size.",
} as const;

export function toReply<T extends object>(outcome: SaveOutcome<T> | { status: "has-stock"; message: string }): EditReply<T> {
  switch (outcome.status) {
    case "saved":
      return outcome as EditReply<T>;
    case "duplicate":
      return { status: "invalid", field: outcome.field, message: duplicateText[outcome.field] };
    case "style-category":
      return { status: "invalid", field: "categoryId", message: styleCategoryText };
    case "has-stock":
      return { status: "invalid", field: "size", message: outcome.message };
    case "set-by-company":
      return { status: "forbidden" };
    default:
      return { status: outcome.status };
  }
}
