// The product form's style area (0.7.4 spec §12.3), for the catalog owner only: the Style picker, the other colorways
// of the style (dots that open each one), Add colorway and Remove from style, and the Sizes editor. A product not yet
// saved gets the picker only: its sizes are added once it exists.

"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import type { SizeRow } from "@/lib/products/colorways";
import type { StyleOption } from "@/lib/products/style-options";

import type { StyleActions } from "./catalog-scope";
import { ColorwayDots, type Dot } from "./colorway-dots";
import { SizesEditor } from "./sizes-editor";
import { StylePicker, type StyleChoice } from "./style-picker";

type StyleSectionProps = {
  /** Null while the product is being made. */
  productId: string | null;
  base: string;
  styles: readonly StyleOption[];
  currentStyleId: string | null;
  choice: StyleChoice;
  onChoice: (choice: StyleChoice) => void;
  categoryId: string;
  error?: string;
  /** The colorways of the product's style, this one included; none for a style of one. */
  colorways?: readonly Dot[];
  sizes: SizeRow[];
  rangeText: string;
  actions: StyleActions;
};

export function StyleSection({ productId, base, styles, currentStyleId, choice, onChoice, categoryId, error, colorways, sizes, rangeText, actions }: StyleSectionProps) {
  const router = useRouter();
  const [removeError, setRemoveError] = useState<string | null>(null);

  async function removeFromStyle() {
    if (!productId) return;
    setRemoveError(null);
    const reply = await actions.removeFromStyle(productId);
    if (reply.status === "saved") router.refresh();
    else setRemoveError("Couldn't take it out of the style. Reload and try again.");
  }

  return (
    <section aria-label="Style and sizes" className="flex flex-col gap-4">
      <StylePicker styles={styles} currentId={currentStyleId} categoryId={categoryId} value={choice} onChange={onChoice} error={error} />
      {productId && colorways && colorways.length > 1 ? (
        <div className="flex flex-col gap-1">
          <p className="text-sm text-ink">Colorways in this style</p>
          <ColorwayDots dots={colorways} selectedId={productId} onSelect={(id) => router.push(`${base}/${id}`)} />
        </div>
      ) : null}
      {productId ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button asChild variant="secondary">
            <Link href={`${base}/new?colorwayOf=${productId}`}>Add colorway</Link>
          </Button>
          {currentStyleId ? (
            <Button type="button" variant="quiet-danger" onClick={() => void removeFromStyle()}>
              Remove from style
            </Button>
          ) : null}
        </div>
      ) : null}
      {removeError ? (
        <p role="alert" className="text-sm text-danger">
          {removeError}
        </p>
      ) : null}
      {productId ? <SizesEditor productId={productId} sizes={sizes} rangeText={rangeText} actions={actions} /> : <p className="text-sm text-ink-muted">Save the product first, then add its sizes.</p>}
    </section>
  );
}
