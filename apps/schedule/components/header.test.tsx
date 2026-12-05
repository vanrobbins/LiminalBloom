import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { SiteHeader } from "@/components/header";

const html = renderToStaticMarkup(
  <SiteHeader user={{ name: "Avery Stone", email: "avery@example.com" }} liminalBloomHref="http://localhost:3000" />,
);

describe("SiteHeader", () => {
  it("links back to Liminal Bloom", () => {
    expect(html).toContain('href="http://localhost:3000"');
    expect(html).toContain("Liminal Bloom</a>");
  });

  it("shows the account name and email inside the account menu", () => {
    expect(html).toContain('aria-label="Account menu"');
    expect(html).toContain("Avery Stone");
    expect(html).toContain("avery@example.com");
  });

  it("signs out with a POST form to the route", () => {
    const form = /<form ([^>]*)>(.*?)<\/form>/.exec(html);
    expect(form?.[1]).toContain('method="post"');
    expect(form?.[1]).toContain('action="/sign-out"');
    expect(form?.[2]).toContain("Sign out</button>");
  });
});
