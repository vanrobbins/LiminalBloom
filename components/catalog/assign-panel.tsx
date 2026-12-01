// A product's assignments in the company catalog's sheet (0.7.3 spec §4.2): which groups carry it, Un-assign on each,
// and Assign to another group. Without `company.assign` the list is read-only. A regional manager's group is their
// own region: they can un-assign that one only, and the server checks the same.

"use client";

import { useEffect, useState } from "react";

import { assignProductsAction, assignStyleAction, unassignProductAction } from "@/app/(app)/company/catalog/actions";
import { assignmentsOfAction } from "@/app/(app)/company/catalog/read-actions";
import { Button } from "@/components/ui/button";
import { climateLabel } from "@/lib/companies/climate-words";

import { GroupSelect, choiceOf, firstChoice, groupLabel, type AssignOptions } from "./group-select";

type Row = { kind: "all" | "region" | "volume" | "climate"; regionId: string | null; regionName: string | null; volumeName?: string | null };

type AssignPanelProps = {
  productId: string;
  name: string;
  /** Null without `company.assign`: the list is read-only. */
  options: AssignOptions | null;
  /** After an assign or un-assign: the screen reads its counts again. */
  onChanged: () => void;
  /** The product's style with its colorway count (0.7.4): "Assign all N colorways" assigns the whole style. */
  style?: { id: string; count: number };
};

const rowValue = (row: Row) => (row.kind === "all" ? "all" : row.kind === "region" ? (row.regionId ?? "") : `${row.kind}:${row.regionId ?? ""}`);
const rowName = (row: Row) =>
  row.kind === "all"
    ? "All stores"
    : row.kind === "volume"
      ? `Volume: ${row.volumeName ?? "a volume group"}`
      : row.kind === "climate"
        ? `Climate: ${climateLabel(row.regionId)}`
        : (row.regionName ?? "A region");

export function AssignPanel({ productId, name, options, onChanged, style }: AssignPanelProps) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [value, setValue] = useState(options ? firstChoice(options) : "");
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  // Read on opening and again (reloads) after each change.
  const [reloads, setReloads] = useState(0);
  const load = () => setReloads((n) => n + 1);

  useEffect(() => {
    let isCurrent = true;
    assignmentsOfAction(productId)
      .then((found) => {
        if (isCurrent) setRows(found.status === "ok" ? found.rows : []);
      })
      .catch(() => {
        if (isCurrent) setNotice({ tone: "error", text: "Couldn't load where it is assigned. Check your connection and try again." });
      });
    return () => {
      isCurrent = false;
    };
  }, [productId, reloads]);

  // A regional manager's own region is the only group they hold; the owner and admins hold all of them.
  const mayUnassign = (row: Row) => options !== null && (options.canAssignAll || (row.kind === "region" && options.regions.some((r) => r.id === row.regionId)));

  async function assign(wholeStyle = false) {
    if (!options || value === "") return;
    setBusy(wholeStyle ? "assign-style" : "assign");
    setNotice(null);
    try {
      const result = wholeStyle && style ? await assignStyleAction(style.id, choiceOf(value)) : await assignProductsAction([productId], choiceOf(value));
      if (result.status === "assigned") {
        setNotice({ tone: "ok", text: `Assigned to ${groupLabel(value, options)}.` });
        load();
        onChanged();
      } else if (result.status === "too-many" || result.status === "refused") setNotice({ tone: "error", text: result.message });
      else if (result.status === "forbidden") setNotice({ tone: "error", text: "Your role can't assign products." });
      else setNotice({ tone: "error", text: "That product or region no longer exists." });
    } catch {
      setNotice({ tone: "error", text: "Couldn't assign it. Check your connection and try again." });
    } finally {
      setBusy(null);
    }
  }

  async function unassign(row: Row) {
    setBusy(rowValue(row));
    setNotice(null);
    try {
      const result = await unassignProductAction(productId, choiceOf(rowValue(row)));
      if (result.status === "unassigned") {
        // The report: stores where it is placed keep carrying it.
        setNotice({ tone: "ok", text: result.message ?? `Un-assigned from ${rowName(row)}.` });
        load();
        onChanged();
      } else if (result.status === "refused") setNotice({ tone: "error", text: result.message });
      else if (result.status === "forbidden") setNotice({ tone: "error", text: "Your role can't assign products." });
      else setNotice({ tone: "error", text: "That product or region no longer exists." });
    } catch {
      setNotice({ tone: "error", text: "Couldn't un-assign it. Check your connection and try again." });
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-labelledby={`assign-heading-${productId}`} className="flex flex-col gap-3">
      <h3 id={`assign-heading-${productId}`} className="font-semibold text-ink">
        Assigned to
      </h3>
      {rows === null ? (
        <p className="text-ink-muted">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="text-ink-muted">Not assigned to any group yet.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {rows.map((row) => (
            <li key={rowValue(row)} className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-ink">{rowName(row)}</span>
              {mayUnassign(row) ? (
                <Button variant="secondary" aria-label={`Un-assign ${name} from ${rowName(row)}`} onClick={() => void unassign(row)} loading={busy === rowValue(row)} loadingText="Un-assigning…">
                  Un-assign
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {options ? (
        <div className="flex flex-col items-start gap-2">
          <GroupSelect value={value} options={options} onChange={setValue} />
          <Button onClick={() => void assign()} loading={busy === "assign"} loadingText="Assigning…" disabled={value === ""}>
            Assign
          </Button>
          {style ? (
            <Button variant="secondary" onClick={() => void assign(true)} loading={busy === "assign-style"} loadingText="Assigning…" disabled={value === ""}>
              Assign all {style.count} colorways
            </Button>
          ) : null}
        </div>
      ) : null}
      {notice ? (
        <p role={notice.tone === "error" ? "alert" : "status"} className={`text-sm ${notice.tone === "error" ? "text-danger" : "text-ink-muted"}`}>
          {notice.text}
        </p>
      ) : null}
    </section>
  );
}
