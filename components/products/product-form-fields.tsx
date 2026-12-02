// The product form's field groups, split out so the form itself keeps to the save flow.

"use client";

import { Label } from "radix-ui";
import { useId } from "react";

import { Input } from "@/components/ui/input";
import { FIELD_CLASSES } from "@/components/ui/password-field";
import { PRODUCT_STATUS, type ProductStatus } from "@/lib/product-status";
import { priceInputText } from "@/lib/products/price";
import type { CategoryRow } from "@/lib/products/queries";

import { CategorySelect } from "./category-select";

type DefinitionFieldsProps = {
  name: string;
  onName: (value: string) => void;
  color: string;
  onColor: (value: string) => void;
  brand: string;
  styleNumber: string;
  priceCents: number | null | undefined;
  categories: CategoryRow[];
  categoryId: string;
  onCategory: (id: string) => void;
  onCategoryAdded: (category: CategoryRow) => void;
  errors: Record<string, string>;
};

/** Name, Brand, Style number, Category, Color, Price: what the product is. */
export function DefinitionFields({ name, onName, color, onColor, brand, styleNumber, priceCents, categories, categoryId, onCategory, onCategoryAdded, errors }: DefinitionFieldsProps) {
  return (
    <>
      <Input label="Name" name="name" value={name} onChange={(event) => onName(event.target.value)} error={errors.name} required />
      <Input label="Brand" name="brand" defaultValue={brand} error={errors.brand} />
      <Input label="Style number" name="styleNumber" defaultValue={styleNumber} hint="Optional" error={errors.styleNumber} autoCapitalize="characters" />
      <CategorySelect categories={categories} value={categoryId} onChange={onCategory} onAdded={onCategoryAdded} error={errors.categoryId} />
      <Input label="Color" name="color" value={color} onChange={(event) => onColor(event.target.value)} error={errors.color} required />
      <Input label="Price" name="price" defaultValue={priceInputText(priceCents)} placeholder="48.00" inputMode="decimal" hint="Optional. Retail, in US dollars." error={errors.price} />
    </>
  );
}

/** A store's fact: the company's catalog keeps none, so its form leaves this out. */
export function StatusField({ current, choices }: { current: ProductStatus; choices: ProductStatus[] }) {
  const statusId = useId();
  return (
    <div className="flex flex-col gap-1">
      <Label.Root htmlFor={statusId} className="text-sm text-ink">
        Status
      </Label.Root>
      <select id={statusId} name="status" defaultValue={current} className={FIELD_CLASSES}>
        {choices.map((s) => (
          <option key={s} value={s}>
            {PRODUCT_STATUS[s].label}
          </option>
        ))}
      </select>
    </div>
  );
}
