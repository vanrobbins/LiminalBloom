// The stock of a product on its own page (/products/[id], 0.7.4 spec §5.1): the Stock row with sizes, the mismatch
// hint and the history, above the edit form. A fix to the status refreshes the page so the form reads it too.

"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import type { Holder } from "@/lib/access/can";
import type { SizeRow } from "@/lib/products/colorways";
import type { ProductRow } from "@/lib/products/queries";

import { StockHistory } from "./stock-history";
import { StockRow } from "./stock-row";

export function ProductStock({ product, sizes, member }: { product: ProductRow; sizes?: readonly SizeRow[]; member: Holder }) {
  const router = useRouter();
  const [current, setCurrent] = useState(product);
  return (
    <section aria-label="Stock" className="mb-8 flex flex-col gap-4 rounded-lg border border-line-subtle bg-raised p-4">
      <StockRow
        product={current}
        member={member}
        sizes={sizes}
        onChanged={(next) => {
          setCurrent(next);
          router.refresh();
        }}
      />
      <StockHistory productId={current.id} />
    </section>
  );
}
