import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ImportPreview } from "@/components/import-preview";
import { parseElectron } from "@/lib/import/electron";
import { sampleDay } from "@/lib/import/fixtures";
import { fold } from "@/lib/import/fold";

const parsed = parseElectron(JSON.stringify(sampleDay()));
const folded = parsed.ok ? fold(parsed.file, new Map([["refold", "x"]])) : { ok: false as const, error: "" };

describe("ImportPreview", () => {
  it("shows what the file holds and its editable day", () => {
    const html = renderToStaticMarkup(<ImportPreview row={{ name: "day-a.json", folded, week: "2026-03-02" }} date="2026-03-02" onDate={() => {}} clash={false} />);
    expect(html).toContain("day-a.json");
    expect(html).toContain("3 times");
    expect(html).toContain("1 open column skipped");
    expect(html).toContain('type="date"');
    expect(html).toContain("Mon, Mar 2");
  });

  it("names why a file can't be imported and offers no day", () => {
    const html = renderToStaticMarkup(<ImportPreview row={{ name: "bad.json", folded: { ok: false, error: "Use 5-minute steps." }, week: null }} date="" onDate={() => {}} clash={false} />);
    expect(html).toContain("Use 5-minute steps.");
    expect(html).not.toContain('type="date"');
  });

  it("says when a day is in another file too", () => {
    expect(renderToStaticMarkup(<ImportPreview row={{ name: "a.json", folded, week: null }} date="2026-03-02" onDate={() => {}} clash />)).toContain("only the first is imported");
  });
});
