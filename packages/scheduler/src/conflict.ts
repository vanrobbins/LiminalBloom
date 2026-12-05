// Telling a lost race from a real failure (spec §5.3). A copy of lib/layout/save.ts's two helpers: a package can't
// import `@/`. The label is the one the guarded statement gave `layout_assert` ("layout_conflict:schedule:<day id>").

/** Drizzle wraps driver errors; the conflict label can be on any error in the cause chain. */
function messagesOf(error: unknown): string[] {
  const messages: string[] = [];
  let current: unknown = error;
  for (let depth = 0; current && depth < 5; depth++) {
    if (current instanceof Error) {
      messages.push(current.message);
      current = current.cause;
    } else {
      messages.push(String(current));
      break;
    }
  }
  return messages;
}

/** The id a guarded statement raised on: a day ("schedule:<id>") or a colour ("schedule_category:<id>"), else null. */
export function conflictLabel(error: unknown): string | null {
  for (const message of messagesOf(error)) {
    const match = message.match(/layout_conflict:(schedule(?:_category)?:[0-9a-f-]{36})/);
    if (match) return match[1];
  }
  return null;
}

function violates(error: unknown, matches: (constraint: string) => boolean): boolean {
  let current: unknown = error;
  for (let depth = 0; current && depth < 5; depth++) {
    if (!(current instanceof Error)) break;
    const constraint = (current as Error & { constraint?: unknown }).constraint;
    if (typeof constraint === "string" && matches(constraint)) return true;
    const named = current.message.match(/duplicate key value violates unique constraint "([^"]*)"/);
    if (named && matches(named[1])) return true;
    current = current.cause;
  }
  return false;
}

/** Only a reused primary key is a lost race; any other unique violation is a bug in write order and must surface. */
export const isDuplicateId = (error: unknown): boolean => violates(error, (constraint) => constraint.endsWith("_pkey"));

/** A unique violation of one named constraint or index (a second day for a date, a colour name used twice). */
export const isDuplicateOf = (error: unknown, constraint: string): boolean => violates(error, (c) => c === constraint);
