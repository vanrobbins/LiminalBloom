// The Products title row's actions (Week 6.5 spec §2.2; icons only, 0.7.0.5). A
// Categories icon from 768 px and the gold + (Add product) at every size. On a
// phone Categories is in a ⋯ menu, beside the avatar. Nothing floats.
// 0.7.4: the Weekly stock log link, for those who send it (stock.report), the same way.

"use client";

import { Ellipsis, FileUp, NotebookText, Plus, Tags } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { can, type Holder } from "@/lib/access/can";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

export function ProductsActions({ member, canEditDefinitions = true, isCompanyStore = false }: { member: Holder; /** A company store: Import products goes to the company catalog's import. */ isCompanyStore?: boolean; /** False in a company store for someone without company.catalog: the definitions are the company's, so there is nothing to add. */ canEditDefinitions?: boolean }) {
  // Add product and Categories are for editors; the stock log is for those who may send it.
  const canEdit = can(member, "products.edit") && canEditDefinitions;
  const canLog = can(member, "stock.report");
  if (!canEdit && !canLog) return null;
  const importHref = isCompanyStore ? "/company/catalog/import" : "/products/import";
  return (
    <div className="flex items-center gap-2">
      <div className="hidden items-center gap-2 md:flex">
        {canLog ? (
          <Button variant="secondary" icon asChild>
            <Link href="/products/stock-log" aria-label="Weekly stock log">
              <NotebookText aria-hidden="true" strokeWidth={1.75} className="size-5" />
            </Link>
          </Button>
        ) : null}
        {canEdit ? (
          <Button variant="secondary" icon asChild>
            <Link href="/products/categories" aria-label="Categories">
              <Tags aria-hidden="true" strokeWidth={1.75} className="size-5" />
            </Link>
          </Button>
        ) : null}
        {canEdit ? (
          <Button variant="secondary" icon asChild>
            <Link href={importHref} aria-label="Import products">
              <FileUp aria-hidden="true" strokeWidth={1.75} className="size-5" />
            </Link>
          </Button>
        ) : null}
      </div>
      {canEdit ? (
        <Button icon asChild>
          <Link href="/products/new" aria-label="Add product">
            <Plus aria-hidden="true" strokeWidth={1.75} className="size-5" />
          </Link>
        </Button>
      ) : null}
      <div className="md:hidden">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="secondary" icon aria-label="More product actions">
              <Ellipsis aria-hidden="true" strokeWidth={1.75} className="size-5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {canLog ? (
              <DropdownMenuItem asChild>
                <Link href="/products/stock-log">Weekly stock log</Link>
              </DropdownMenuItem>
            ) : null}
            {canEdit ? (
              <DropdownMenuItem asChild>
                <Link href="/products/categories">Categories</Link>
              </DropdownMenuItem>
            ) : null}
            {canEdit ? (
              <DropdownMenuItem asChild>
                <Link href={importHref}>Import products</Link>
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}
