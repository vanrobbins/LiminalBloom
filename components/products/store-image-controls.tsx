// A company store's own image for a product it carries (0.7.3 spec §4.1): "Use our own image" uploads one for
// this store only; "Use the company image" clears it. The product's own image is never touched.

"use client";

import { ImageUp } from "lucide-react";
import { useRef, useState } from "react";

import { clearStoreImage, uploadStoreImage } from "@/app/(app)/products/image-actions";
import { Button } from "@/components/ui/button";

import { resizeImage } from "./resize-image";

const ACCEPTED = ["image/jpeg", "image/png", "image/webp"];

type StoreImageControlsProps = {
  productId: string;
  /** The store already has its own image for this product. */
  isOwn: boolean;
  /** The new key (the store's image, or the company's again), "" for none. */
  onChanged: (imageKey: string, isOwn: boolean) => void;
};

export function StoreImageControls({ productId, isOwn, onChanged }: StoreImageControlsProps) {
  const [error, setError] = useState<string | null>(null);
  const [isWorking, setIsWorking] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  async function use(file: File | undefined) {
    if (!file) return;
    if (!ACCEPTED.includes(file.type)) {
      setError("Use a JPEG, PNG or WebP image.");
      return;
    }
    setError(null);
    setIsWorking(true);
    try {
      const form = new FormData();
      form.append("image", await resizeImage(file), "image");
      const result = await uploadStoreImage(productId, form);
      if (result.status === "saved") onChanged(result.imageKey, true);
      else setError(result.status === "error" ? result.message : "Your role can't change product images.");
    } catch {
      setError("Couldn't save the image. Check your connection and try again.");
    } finally {
      setIsWorking(false);
      // So the same file can be chosen again.
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function useCompanyImage() {
    setError(null);
    setIsWorking(true);
    try {
      const result = await clearStoreImage(productId);
      if (result.status === "saved") onChanged(result.imageKey, false);
      else setError(result.status === "error" ? result.message : "Your role can't change product images.");
    } catch {
      setError("Couldn't change the image. Check your connection and try again.");
    } finally {
      setIsWorking(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded border border-line-strong bg-raised px-4 text-ink focus-within:outline-2 focus-within:outline-ink has-disabled:cursor-default has-disabled:opacity-60">
          <ImageUp aria-hidden="true" strokeWidth={1.75} className="size-5" />
          <span>{isWorking ? "Saving…" : "Use our own image"}</span>
          <input ref={inputRef} type="file" accept={ACCEPTED.join(",")} disabled={isWorking} className="sr-only" aria-label="Use our own image" onChange={(event) => void use(event.target.files?.[0])} />
        </label>
        {isOwn ? (
          <Button variant="secondary" onClick={useCompanyImage} disabled={isWorking}>
            Use the company image
          </Button>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
