import { describe, expect, it } from "vitest";

import { inlineDisposition, readImageSize, sniffImageType, tooManyPixels } from "./image-check";

const bytes = (...values: number[]) => new Uint8Array([...values, ...new Array(16).fill(0)]);
const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0));

describe("sniffImageType", () => {
  it("knows JPEG, PNG and WebP by their first bytes", () => {
    expect(sniffImageType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
    expect(sniffImageType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe("image/png");
    expect(sniffImageType(bytes(...ascii("RIFF"), 1, 2, 3, 4, ...ascii("WEBP")))).toBe("image/webp");
  });

  it("refuses everything else, whatever the file is called", () => {
    expect(sniffImageType(bytes(...ascii("MZ")))).toBeNull(); // a Windows program
    expect(sniffImageType(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBeNull();
    expect(sniffImageType(bytes(...ascii("RIFF"), 1, 2, 3, 4, ...ascii("WAVE")))).toBeNull();
    expect(sniffImageType(new Uint8Array([0xff]))).toBeNull();
  });
});

const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const png = (w: number, h: number) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, ...ascii("IHDR"), ...u32(w), ...u32(h), 8, 6, 0, 0, 0]);
const jpeg = (w: number, h: number) => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, h >> 8, h & 255, w >> 8, w & 255, 1, 1, 0x11, 0]);
const le24 = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255];
const webpX = (w: number, h: number) => new Uint8Array([...ascii("RIFF"), 0, 0, 0, 0, ...ascii("WEBP"), ...ascii("VP8X"), 10, 0, 0, 0, 0, 0, 0, 0, ...le24(w - 1), ...le24(h - 1)]);
const webpL = (w: number, h: number) => {
  const bits = (w - 1) | ((h - 1) << 14);
  return new Uint8Array([...ascii("RIFF"), 0, 0, 0, 0, ...ascii("WEBP"), ...ascii("VP8L"), 5, 0, 0, 0, 0x2f, bits & 255, (bits >> 8) & 255, (bits >> 16) & 255, (bits >>> 24) & 255, 0, 0, 0, 0, 0, 0]);
};

describe("readImageSize and tooManyPixels", () => {
  it("reads PNG, JPEG and WebP headers", () => {
    expect(readImageSize(png(640, 480))).toEqual({ width: 640, height: 480 });
    expect(readImageSize(jpeg(1000, 700))).toEqual({ width: 1000, height: 700 });
    expect(readImageSize(webpX(300, 200))).toEqual({ width: 300, height: 200 });
    expect(readImageSize(webpL(321, 123))).toEqual({ width: 321, height: 123 });
  });
  it("refuses more than 4096 px a side, allows exactly 4096", () => {
    expect(tooManyPixels(png(4096, 4096))).toBe(false);
    expect(tooManyPixels(png(4097, 10))).toBe(true);
    expect(tooManyPixels(jpeg(10, 5000))).toBe(true);
    expect(tooManyPixels(webpX(20000, 20000))).toBe(true);
    expect(tooManyPixels(webpL(5000, 10))).toBe(true);
  });
  it("leaves an unreadable header to the type check", () => {
    expect(readImageSize(new Uint8Array([0xff, 0xd8, 0xff]))).toBeNull();
    expect(tooManyPixels(new Uint8Array([0xff, 0xd8, 0xff]))).toBe(false);
  });
});

describe("inlineDisposition", () => {
  it("names the file by its type, never by the uploader", () => {
    expect(inlineDisposition("image/jpeg")).toBe('inline; filename="image.jpg"');
    expect(inlineDisposition("image/png")).toBe('inline; filename="image.png"');
    expect(inlineDisposition("image/svg+xml")).toBe('inline; filename="image.svg"');
    expect(inlineDisposition("application/x")).toBe('inline; filename="image.img"');
  });
});
