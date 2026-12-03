// Force delete, from a company store's product page (0.7.3 spec §4.2) for a person who edits the company's
// catalog. The confirm names the reach ("Placed in 3 stores: removes it from 5 planograms and 2 locations."),
// and the product's name is typed to go ahead. It removes the places in every store, so it is not the Delete.

"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { forceDeletePreview, forceRemoveProduct } from "@/app/(app)/products/catalog-delete-actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { forceDeleteText } from "@/lib/catalog/reach-text";
import { toast } from "@/lib/toast";

import { useCatalogScope } from "./catalog-scope";

type ForceDeleteProductButtonProps = { productId: string; version: number; name: string };

export function ForceDeleteProductButton({ productId, version, name }: ForceDeleteProductButtonProps) {
  const router = useRouter();
  const scope = useCatalogScope();
  const [isOpen, setIsOpen] = useState(false);
  const [reach, setReach] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  async function open() {
    setIsOpen(true);
    setReach(null);
    setTyped("");
    setNotice(null);
    try {
      const preview = await (scope.actions?.forceDeletePreview ?? forceDeletePreview)(productId);
      if (preview.status === "ok") setReach(forceDeleteText(preview));
      else setNotice(preview.status === "forbidden" ? "Your role can't force delete products." : "That product no longer exists.");
    } catch {
      setNotice("Couldn't check where it is placed. Check your connection and try again.");
    }
  }

  async function confirm() {
    setIsDeleting(true);
    setNotice(null);
    try {
      const result = await (scope.actions?.forceRemoveProduct ?? forceRemoveProduct)(productId, version, typed);
      if (result.status === "saved") {
        toast({ tone: "success", title: `Deleted ${name}` });
        setIsOpen(false);
        router.push(scope.base);
      } else if (result.status === "name-mismatch") setNotice(result.message);
      else if (result.status === "conflict") setNotice("This product changed on another device. Close and look again.");
      else setNotice(result.status === "forbidden" ? "Your role can't force delete products." : "That product no longer exists.");
    } catch {
      setNotice("Couldn't delete. Check your connection and try again.");
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <>
      <Button variant="quiet-danger" onClick={() => void open()}>
        Force delete
      </Button>
      <Dialog open={isOpen} onOpenChange={setIsOpen} title={`Force delete ${name}?`} description={reach ? `${reach} This can't be undone.` : undefined}>
        <Input label="Type the product's name to confirm" value={typed} onChange={(event) => setTyped(event.target.value)} autoComplete="off" />
        {notice ? (
          <p role="alert" className="text-sm text-danger">
            {notice}
          </p>
        ) : null}
        <DialogFooter>
          <Button variant="secondary" autoFocus disabled={isDeleting} onClick={() => setIsOpen(false)}>
            Cancel
          </Button>
          <Button variant="danger" onClick={confirm} loading={isDeleting} loadingText="Deleting…" disabled={reach === null || typed.trim() === ""}>
            Force delete product
          </Button>
        </DialogFooter>
      </Dialog>
    </>
  );
}
