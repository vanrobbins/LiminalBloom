// Adding or editing a product (spec §5.1–5.2). Saves through a server action
// that re-validates everything; a refused save says why beside the field, and
// a save beaten by another device reloads the current values.

"use client";

import { Label } from "radix-ui";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { saveProduct } from "@/app/(app)/products/actions";
import { uploadProductImage } from "@/app/(app)/products/image-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCatalogScope } from "./catalog-scope";
import { FIELD_CLASSES } from "@/components/ui/password-field";
import { allowedStatuses } from "@/lib/access/rank";
import type { Holder } from "@/lib/access/can";
import type { StyleFormData } from "@/lib/products/style-options";
import { PRODUCT_STATUS, type ProductStatus } from "@/lib/product-status";
import type { Overrides } from "@/lib/products/footprint";
import { IMAGE_EXTENSION, type ImageType } from "@/lib/products/image-check";
import type { CategoryRow, ProductRow } from "@/lib/products/queries";
import { priceInputText } from "@/lib/products/price";
import { drawingFor } from "@/lib/products/drawings";
import { PRODUCT_STATUSES, type Texture } from "@/lib/products/schemas";
import { toast } from "@/lib/toast";

import { CategorySelect } from "./category-select";
import { DrawingFields } from "./drawing-fields";
import { ImagePicker } from "./image-picker";
import { SizeRangeField } from "./size-range-field";
import { asFormResult } from "./colorway-save";
import { STORE_STYLE_ACTIONS } from "./store-style-actions";
import { StyleSection } from "./style-section";
import { applyStyleChoice, choiceOf, type StyleChoice } from "./style-picker";
import { SpaceFields } from "./space-fields";

type ProductFormProps = {
  categories: CategoryRow[];
  product?: ProductRow;
  overrides?: Overrides;
  /** Whose switches decide which statuses the Status field offers. */
  member: Holder;
  /** The catalog owner's: the styles to pick from, the style the product is in, its colorways and sizes (0.7.4). Absent for anyone else, who then see no style editing. */
  style?: StyleFormData;
  /** Add colorway (0.7.4): the product this one starts from; the name, brand, category and footprint come prefilled and Save adds a colorway of its style. */
  colorwayOf?: { sourceId: string; name: string; brand: string | null; categoryId: string; priceCents?: number | null };
};

export function ProductForm({ categories: initialCategories, product, overrides: initialOverrides = {}, member, style, colorwayOf }: ProductFormProps) {
  const router = useRouter();
  const scope = useCatalogScope();
  const statusId = useId();
  const styleActions = scope.styleActions ?? STORE_STYLE_ACTIONS;
  const [styleChoice, setStyleChoice] = useState<StyleChoice>(choiceOf(style?.currentId ?? null));
  const [categories, setCategories] = useState(initialCategories);
  const [categoryId, setCategoryId] = useState(
    // A lone category is the only answer; with several, ask (UX audit U14).
    product?.categoryId ?? colorwayOf?.categoryId ?? (initialCategories.length === 1 ? initialCategories[0].id : ""),
  );
  const [overrides, setOverrides] = useState<Overrides>(initialOverrides);
  // Null inherits the category's (Week 6.5 spec §3.4).
  const [sizeRange, setSizeRange] = useState<string | null>(product?.sizeIsOwn ? product.sizeRange : null);
  const [image, setImage] = useState<Blob | null>(null);
  // Live, so the drawing preview follows what is typed (Week 6.5 spec §4.5).
  const [name, setName] = useState(product?.name ?? colorwayOf?.name ?? "");
  const [color, setColor] = useState(product?.color ?? "");
  const [swatch, setSwatch] = useState<string | null>(product?.swatch ?? null);
  const [texture, setTexture] = useState<Texture>(product?.texture ?? "solid");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);
  const category = categories.find((c) => c.id === categoryId);
  // Only the current status and the changes this person's switches allow; the server checks the same rule.
  const currentStatus = product?.status ?? "in_stock";
  const statusChoices = PRODUCT_STATUSES.filter((s) => s === currentStatus || allowedStatuses(currentStatus, new Set(member.switches)).includes(s));

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const input = {
      name: String(data.get("name") ?? ""),
      styleNumber: String(data.get("styleNumber") ?? ""),
      brand: String(data.get("brand") ?? ""),
      categoryId,
      color: String(data.get("color") ?? ""),
      price: String(data.get("price") ?? ""),
      sizeRange,
      status: String(data.get("status") ?? "in_stock"),
      swatch,
      texture,
      overrides: { side_hung: overrides.side_hung ?? null, face_out: overrides.face_out ?? null, folded: overrides.folded ?? null },
    };
    setIsSaving(true);
    try {
      const result = colorwayOf ? asFormResult(await styleActions.addColorway(colorwayOf.sourceId, input)) : await (scope.actions?.saveProduct ?? saveProduct)(product?.id ?? null, product?.version ?? null, input);
      if (result.status === "invalid") {
        setErrors(result.errors);
        return;
      }
      if (result.status === "forbidden") {
        toast({ tone: "error", title: "Your role can't make that change", description: "Nothing was saved." });
        return;
      }
      if (result.status === "conflict") {
        toast({ tone: "error", title: "Changed on another device", description: "The current details are loaded. Make your change again." });
        router.refresh();
        return;
      }
      if (style && !colorwayOf) {
        const problem = await applyStyleChoice(styleActions, result.id, style.currentId, styleChoice);
        if (problem) {
          setErrors({ style: problem });
          toast({ tone: "error", title: "Saved, but not the style", description: problem });
          return;
        }
      }
      if (image) {
        // The product is saved now: an image failure must not read as a failed save,
        // or a retry on /products/new would trip over its own style number.
        try {
          const form = new FormData();
          form.set("image", image, `image.${IMAGE_EXTENSION[image.type as ImageType] ?? "webp"}`);
          const upload = await (scope.actions?.uploadProductImage ?? uploadProductImage)(result.id, form);
          if (upload.status !== "saved") {
            toast({ tone: "error", title: "Saved, but the image wasn't", description: upload.status === "error" ? upload.message : "Your role can't change images." });
          }
        } catch {
          toast({ tone: "error", title: "Saved, but the image wasn't", description: "Check your connection, then add the image again." });
        }
      }
      toast({ tone: "success", title: product ? "Changes saved" : "Product added" });
      router.push(scope.base);
    } catch {
      toast({ tone: "error", title: "Couldn't save", description: "Check your connection and try again." });
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <Input label="Name" name="name" value={name} onChange={(event) => setName(event.target.value)} error={errors.name} required />
      <Input label="Brand" name="brand" defaultValue={product?.brand ?? colorwayOf?.brand ?? ""} error={errors.brand} />
      <Input label="Style number" name="styleNumber" defaultValue={product?.styleNumber ?? ""} hint="Optional" error={errors.styleNumber} autoCapitalize="characters" />
      <CategorySelect
        categories={categories}
        value={categoryId}
        onChange={setCategoryId}
        onAdded={(c) => setCategories((list) => [...list, c].sort((a, b) => a.name.localeCompare(b.name)))}
        error={errors.categoryId}
      />
      <Input label="Color" name="color" value={color} onChange={(event) => setColor(event.target.value)} error={errors.color} required />
      <Input label="Price" name="price" defaultValue={priceInputText(product?.priceCents ?? colorwayOf?.priceCents)} placeholder="48.00" inputMode="decimal" hint="Optional. Retail, in US dollars." error={errors.price} />
      <DrawingFields shape={drawingFor(category?.name ?? "", name)} colorWord={color} swatch={swatch} texture={texture} onSwatch={setSwatch} onTexture={setTexture} />
      {errors.swatch ? <p className="text-sm text-danger">{errors.swatch}</p> : null}
      {category ? (
        <SizeRangeField categoryName={category.name} categoryRange={category.sizeRange} value={sizeRange} onChange={setSizeRange} error={errors.sizeRange} />
      ) : null}
      {/* A store's fact: the company's catalog keeps none, so its form has no Status. */}
      {scope.isCompany ? null : (
        <div className="flex flex-col gap-1">
          <Label.Root htmlFor={statusId} className="text-sm text-ink">
            Status
          </Label.Root>
          <select id={statusId} name="status" defaultValue={currentStatus} className={FIELD_CLASSES}>
            {statusChoices.map((s: ProductStatus) => (
              <option key={s} value={s}>
                {PRODUCT_STATUS[s].label}
              </option>
            ))}
          </select>
        </div>
      )}
      {style && !colorwayOf ? (
        <StyleSection
          productId={product?.id ?? null}
          base={scope.base}
          styles={style.options}
          currentStyleId={style.currentId}
          choice={styleChoice}
          onChoice={setStyleChoice}
          categoryId={categoryId}
          error={errors.style}
          colorways={style.colorways}
          sizes={style.sizes}
          rangeText={sizeRange ?? category?.sizeRange ?? ""}
          actions={styleActions}
        />
      ) : null}
      <ImagePicker
        productId={product?.id ?? null}
        name={product?.name ?? "New product"}
        categoryName={category?.name ?? ""}
        imageKey={product?.imageKey ?? null}
        onChange={setImage}
      />
      {category ? <SpaceFields key={category.id} categoryName={category.name} category={category} overrides={overrides} onChange={setOverrides} /> : null}
      {errors.overrides ? <p className="text-sm text-danger">{errors.overrides}</p> : null}
      <Button type="submit" loading={isSaving} loadingText="Saving…">
        {product ? "Save changes" : colorwayOf ? "Add colorway" : "Add product"}
      </Button>
    </form>
  );
}
