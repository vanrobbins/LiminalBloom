import { fileURLToPath } from "node:url";

import ts from "typescript";
import { describe, expect, it } from "vitest";

import { exportsOf, guardProblem, hasUseServerDirective, isUseServerFile, sourceFiles } from "../../../app/server-actions-scan";

// The schedule app's server actions (the root guard, app/server-actions-guard.test.ts, scans the root app only).
// Every exported action starts by signing the person in: `await requireUser(` itself, or `await gate(` where `gate` is
// a function in the same file whose own first await is `requireUser(` (checked below), so nothing is read or written
// before a signed-out visitor is redirected. Access (owner / editor) and limits are then checked in `gate`, and
// their tests live next to the actions.

const APP = fileURLToPath(new URL("..", import.meta.url)).replaceAll("\\", "/").replace(/\/$/, "");
const GUARD = "requireUser";
/** Files whose actions go through a local `gate` instead of calling `requireUser` directly: the actions that do are still checked. */
const VIA_GATE = new Set(["app/actions.ts", "app/s/[id]/actions.ts", "app/s/[id]/share-actions.ts"]);

const everything = sourceFiles(["app", "lib", "components"].map((dir) => `${APP}/${dir}`)).map(({ file, source }) => ({ file: file.slice(APP.length + 1), source }));
const files = everything.filter(({ source }) => isUseServerFile(source));

/** The top-level function a file declares by name, if it is async. */
function localFunction(source: ts.SourceFile, name: string) {
  return source.statements.find((s): s is ts.FunctionDeclaration => ts.isFunctionDeclaration(s) && s.name?.text === name && !!s.body);
}

describe("the schedule app's server actions are guarded", () => {
  it("finds the action files, so the scan cannot pass by looking at nothing", () => {
    expect(files.map((f) => f.file).sort()).toEqual(["app/actions.ts", "app/import/actions.ts", "app/s/[id]/actions.ts", "app/s/[id]/share-actions.ts"]);
  });

  it("every exported action awaits requireUser first, or the file's gate()", () => {
    const offenders = files.flatMap(({ file, source }) =>
      exportsOf(source).flatMap(({ name, fn, problem }) => {
        if (fn === null) return [`${file}: ${name} ${problem ?? "is not an async function the scan can check"}`];
        const direct = guardProblem(fn, GUARD, []);
        if (direct === null) return [];
        const viaGate = VIA_GATE.has(file) ? guardProblem(fn, "gate", []) : "is not a file that uses gate()";
        return viaGate === null ? [] : [`${file}: ${name} ${direct}`];
      }),
    );
    expect(offenders).toEqual([]);
  });

  it("each gate() starts with await requireUser( and the allow-list holds only files that use it", () => {
    for (const file of VIA_GATE) {
      const entry = files.find((f) => f.file === file);
      expect(entry, file).toBeDefined();
      const gate = localFunction(entry!.source, "gate");
      expect(gate, `${file} declares gate`).toBeDefined();
      expect(guardProblem(gate!, GUARD, []), file).toBeNull();
    }
  });

  it("no other source file has a \"use server\" directive the scan did not check", () => {
    const checked = new Set(files.map((f) => f.file));
    expect(everything.filter(({ file, source }) => !checked.has(file) && hasUseServerDirective(source)).map((f) => f.file)).toEqual([]);
  });
});
