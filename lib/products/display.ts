// How a product's descriptive parts read together: "Brand · Style · Colour",
// leaving out whichever is missing (spec §6). Pure, so client components can use it.

export type ProductDetailParts = { brand?: string | null; styleNumber?: string | null; color?: string | null };

export function productDetails({ brand, styleNumber, color }: ProductDetailParts): string {
  return [brand, styleNumber, color].filter((part): part is string => Boolean(part && part.trim())).join(" · ");
}
