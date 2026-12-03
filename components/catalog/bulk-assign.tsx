// "Assign all shown" on the company catalog's filtered list (0.7.3 spec §4.2): one group for every product the filter
// matches. The server reads the matching products itself (capped at 500, with the message) and checks the group.

"use client";

import { useState } from "react";

import { assignFilteredAction } from "@/app/(app)/company/catalog/actions";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import type { SearchInput } from "@/lib/products/schemas";

import { GroupSelect, choiceOf, firstChoice, groupLabel, type AssignOptions } from "./group-select";

type BulkAssignProps = { input: SearchInput; total: number; options: AssignOptions; onAssigned: () => void };

export function BulkAssign({ input, total, options, onAssigned }: BulkAssignProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [value, setValue] = useState(firstChoice(options));
  const [notice, setNotice] = useState<string | null>(null);
  const [isAssigning, setIsAssigning] = useState(false);
  const products = `${total.toLocaleString("en-US")} ${total === 1 ? "product" : "products"}`;

  async function assign() {
    setIsAssigning(true);
    setNotice(null);
    try {
      const result = await assignFilteredAction(input, choiceOf(value));
      if (result.status === "assigned") {
        setIsOpen(false);
        onAssigned();
      } else if (result.status === "too-many" || result.status === "refused") setNotice(result.message);
      else setNotice(result.status === "forbidden" ? "Your role can't assign products." : "That region no longer exists.");
    } catch {
      setNotice("Couldn't assign them. Check your connection and try again.");
    } finally {
      setIsAssigning(false);
    }
  }

  return (
    <>
      <Button
        variant="secondary"
        onClick={() => {
          setNotice(null);
          setIsOpen(true);
        }}
      >
        Assign all shown
      </Button>
      <Dialog open={isOpen} onOpenChange={setIsOpen} title="Assign all shown" description={`Every store in the group will carry the ${products} that match your search and filters.`}>
        <GroupSelect value={value} options={options} onChange={setValue} />
        {notice ? (
          <p role="alert" className="text-sm text-danger">
            {notice}
          </p>
        ) : null}
        <Button className="tabular-nums" onClick={() => void assign()} loading={isAssigning} loadingText="Assigning…">
          {`Assign ${products} to ${groupLabel(value, options)}`}
        </Button>
      </Dialog>
    </>
  );
}
