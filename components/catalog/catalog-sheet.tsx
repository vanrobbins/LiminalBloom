// A catalog product's sheet (0.7.3 spec §4.2): a bottom sheet on phones, a panel beside the list from tablet up, as the
// store's location sheet is. It shows the definition, then Assign (`company.assign`) and, for `company.catalog`
// holders, Edit, Delete and Force delete. Without those switches the sheet only reads.

"use client";

import { Pencil, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import type { SendOptions } from "@/components/company/send-target-select";
import { StockSection } from "@/components/company/stock-section";
import { ColorwayDots } from "@/components/products/colorway-dots";
import { DeleteProductDialog } from "@/components/products/delete-product-button";
import { ForceDeleteProductButton } from "@/components/products/force-delete-product-button";
import { ProductImage } from "@/components/products/product-image";
import { ProductFacts } from "@/components/search/product-facts";
import { PHONE_QUERY, useMediaQuery } from "@/components/store-map/use-media-query";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import type { CatalogRow } from "@/lib/catalog/queries";

import { AssignPanel } from "./assign-panel";
import { carriedText } from "./catalog-card";
import type { AssignOptions } from "./group-select";

type CatalogSheetProps = {
  /** A style: the colorway shown, with every colorway in `colorways` (0.7.4). */
  result: CatalogRow | null;
  storeCount: number;
  regionName: string | null;
  /** `company.catalog`: Edit, Delete and Force delete. */
  canEdit: boolean;
  /** Null without `company.assign`. */
  assign: AssignOptions | null;
  /** Null without `company.stock`. */
  stock?: SendOptions | null;
  onClose: () => void;
  /** After an assign or un-assign: the list reads its counts again. */
  onAssignChanged: () => void;
  /** After a delete from the sheet. */
  onDeleted: (productId: string) => void;
  onPickColorway?: (colorwayId: string) => void;
};

function Details({ result, storeCount, regionName, canEdit, assign, stock, onAssignChanged, onDeleted, onPickColorway }: Omit<CatalogSheetProps, "result" | "onClose"> & { result: CatalogRow }) {
  const [isDeleting, setIsDeleting] = useState(false);
  return (
    <div className="flex flex-col gap-5">
      <div className="flex gap-4">
        <ProductImage productId={result.id} name={result.name} categoryName={result.categoryName} imageKey={result.imageKey} swatch={result.swatch} texture={result.texture} colorWord={result.color} size="lg" />
        <ProductFacts product={result} />
      </div>
      {result.colorways && onPickColorway ? <ColorwayDots dots={result.colorways} selectedId={result.id} onSelect={onPickColorway} label={`Colorways of ${result.name}`} /> : null}
      <p className="text-ink">{carriedText(result.carriedIn, storeCount, regionName)}</p>
      <AssignPanel key={result.id} productId={result.id} name={result.name} options={assign} onChanged={onAssignChanged} style={result.styleId && result.colorways ? { id: result.styleId, count: result.colorways.length } : undefined} />
      {stock ? <StockSection key={`stock-${result.id}`} productId={result.id} name={result.name} options={stock} /> : null}
      {canEdit ? (
        <div className="flex flex-wrap items-center gap-3 border-t border-line-subtle pt-4">
          <Button variant="quiet-danger" onClick={() => setIsDeleting(true)}>
            Delete
          </Button>
          <ForceDeleteProductButton productId={result.id} version={result.version} name={result.name} />
          <DeleteProductDialog productId={result.id} version={result.version} name={result.name} open={isDeleting} onOpenChange={setIsDeleting} onDeleted={() => onDeleted(result.id)} />
        </div>
      ) : null}
    </div>
  );
}

export function CatalogSheet({ result, onClose, ...rest }: CatalogSheetProps) {
  const isPhone = useMediaQuery(PHONE_QUERY);
  const heading = useRef<HTMLHeadingElement>(null);
  const openId = result ? (result.colorways?.map((c) => c.id).join() ?? result.id) : null;

  // The side panel is not modal: focus moves to its heading when a product opens.
  useEffect(() => {
    if (openId && !isPhone) heading.current?.focus();
  }, [openId, isPhone]);

  const edit = result && rest.canEdit ? (
    <Button asChild icon variant="secondary" className="shrink-0">
      <Link href={`/company/catalog/${result.id}`} aria-label="Edit product">
        <Pencil aria-hidden="true" strokeWidth={1.75} className="size-5" />
      </Link>
    </Button>
  ) : null;

  if (isPhone) {
    return (
      <BottomSheet open={result !== null} onOpenChange={(open) => (open ? null : onClose())} title={result?.name ?? "Product"}>
        {result ? (
          <div className="flex flex-col gap-4">
            {edit ? <div className="self-start">{edit}</div> : null}
            <Details result={result} {...rest} />
          </div>
        ) : null}
      </BottomSheet>
    );
  }
  if (!result) return null;
  return (
    <aside
      aria-label={result.name}
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
      className="sticky top-6 flex max-h-[calc(100dvh-3rem)] flex-col gap-4 overflow-y-auto rounded-lg border border-line-subtle bg-raised p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <h2 ref={heading} tabIndex={-1} className="text-xl font-semibold tracking-tight text-ink wrap-break-word outline-none">
          {result.name}
        </h2>
        <div className="flex shrink-0 items-center gap-1">
          {edit}
          <Button variant="ghost" icon onClick={onClose} aria-label="Close">
            <X aria-hidden="true" strokeWidth={1.75} className="size-5" />
          </Button>
        </div>
      </div>
      <Details result={result} {...rest} />
    </aside>
  );
}
