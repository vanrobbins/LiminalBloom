import { describe, expect, it } from "vitest";

import { escapeLike, pageBounds, storePage, storeQuery } from "./store-search";

describe("storeQuery", () => {
  it("trims, takes the first of a list and is empty when missing", () => {
    expect(storeQuery({ q: "  Pioneer " })).toBe("Pioneer");
    expect(storeQuery({ q: ["a", "b"] })).toBe("a");
    expect(storeQuery({})).toBe("");
  });
  it("caps the length at 100", () => {
    expect(storeQuery({ q: "x".repeat(500) })).toHaveLength(100);
  });
});

describe("escapeLike", () => {
  it("escapes the pattern characters", () => {
    expect(escapeLike("50%_off\\")).toBe("50\\%\\_off\\\\");
  });
});

describe("storePage", () => {
  it("takes the first whole page number, and is 1 for anything else", () => {
    expect(storePage({ page: "3" })).toBe(3);
    expect(storePage({ page: ["2", "9"] })).toBe(2);
    expect(storePage({})).toBe(1);
    expect(storePage({ page: "0" })).toBe(1);
    expect(storePage({ page: "-4" })).toBe(1);
    expect(storePage({ page: "2.5" })).toBe(1);
    expect(storePage({ page: "abc" })).toBe(1);
  });
});

describe("pageBounds", () => {
  it("starts page 1 at offset 0 and each next page 50 further on", () => {
    expect(pageBounds(120, 1)).toEqual({ page: 1, pages: 3, offset: 0 });
    expect(pageBounds(120, 3)).toEqual({ page: 3, pages: 3, offset: 100 });
  });
  it("holds a page past the end on the last page, and an empty list on page 1 of 1", () => {
    expect(pageBounds(120, 99).page).toBe(3);
    expect(pageBounds(50, 2)).toEqual({ page: 1, pages: 1, offset: 0 });
    expect(pageBounds(51, 2)).toEqual({ page: 2, pages: 2, offset: 50 });
    expect(pageBounds(0, 5)).toEqual({ page: 1, pages: 1, offset: 0 });
  });
});
