// /help/new?kind=&from= (spec 0.7.1 9.2): the form. `kind` and `from` only preselect and hint; the form's
// `from` is cleaned here and again by the action, and the context is the server's.

import { HelpForm } from "@/components/help/help-form";
import { HelpFrame } from "@/components/help/help-frame";
import { requestCardFor } from "@/lib/companies/request-reads";
import { requireOpenAccount } from "@/lib/current-member";
import { cleanFrom } from "@/lib/help/context";
import { ASKABLE_KINDS, askableKind } from "@/lib/help/kinds";

export const dynamic = "force-dynamic";

type Param = string | string[] | undefined;
const one = (value: Param) => (Array.isArray(value) ? value[0] : value);

export default async function NewHelpPage({ searchParams }: { searchParams: Promise<{ kind?: Param; from?: Param }> }) {
  const query = await searchParams;
  const back = new URLSearchParams();
  for (const key of ["kind", "from"] as const) {
    const value = one(query[key]);
    if (value) back.set(key, value);
  }
  const current = await requireOpenAccount(back.size ? `/help/new?${back}` : "/help/new");
  // Their own waiting or rejected company request is the one more thing to ask about (spec 0.7.1 9.2).
  const kinds = (await requestCardFor(current.user.id)) ? ([...ASKABLE_KINDS, "company_request"] as const) : ASKABLE_KINDS;
  return (
    <HelpFrame kind={current.kind} title="Ask Liminal Bloom" back={{ href: "/help", label: "Help" }}>
      <HelpForm kinds={kinds} initialKind={askableKind(one(query.kind), kinds) ?? "account"} from={cleanFrom(one(query.from))} />
    </HelpFrame>
  );
}
