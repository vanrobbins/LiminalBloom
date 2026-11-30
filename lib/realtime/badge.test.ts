// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { HIDE_LABEL, LINK_LABEL, placeBadge } from "./badge";

function injectBadge() {
  const div = document.createElement("div");
  div.id = "liveblocks-badge";
  div.innerHTML = '<a href="https://lblcks.io/badge" title="Liveblocks"></a>';
  const btn = document.createElement("button");
  btn.id = "liveblocks-badge-hide-button";
  div.appendChild(btn);
  document.body.appendChild(div);
}

afterEach(() => {
  document.head.innerHTML = "";
  document.body.innerHTML = "";
});

describe("placeBadge", () => {
  it("labels a badge that is added after it runs", async () => {
    placeBadge();
    injectBadge();
    await Promise.resolve();
    expect(document.querySelector("#liveblocks-badge a")?.getAttribute("aria-label")).toBe(LINK_LABEL);
    expect(document.getElementById("liveblocks-badge-hide-button")?.getAttribute("aria-label")).toBe(HIDE_LABEL);
  });

  it("labels a badge already in the page and adds the stylesheet once", () => {
    injectBadge();
    placeBadge();
    placeBadge();
    expect(document.querySelectorAll("#liveblocks-badge-placement")).toHaveLength(1);
    expect(document.querySelector("#liveblocks-badge a")?.getAttribute("aria-label")).toBe(LINK_LABEL);
  });
});
