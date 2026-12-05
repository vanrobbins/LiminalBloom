// What an uploaded file really is, read from its first bytes (spec §5.4). The
// name and the browser's claimed type are both under the uploader's control;
// these signatures are not. SVG is refused: it can carry script.

export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;

export type ImageType = "image/jpeg" | "image/png" | "image/webp";

export const IMAGE_EXTENSION: Record<ImageType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

const startsWith = (bytes: Uint8Array, signature: readonly number[], offset = 0) =>
  bytes.length >= offset + signature.length && signature.every((value, i) => bytes[offset + i] === value);

const RIFF = [0x52, 0x49, 0x46, 0x46];
const WEBP = [0x57, 0x45, 0x42, 0x50];

export function sniffImageType(bytes: Uint8Array): ImageType | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith(bytes, RIFF) && startsWith(bytes, WEBP, 8)) return "image/webp";
  return null;
}

/** The longest side an upload may have; a decoder's memory goes with width x height, not with the file's size. */
export const MAX_IMAGE_PIXELS_PER_SIDE = 4096;

const be16 = (b: Uint8Array, i: number) => (b[i] << 8) | b[i + 1];
const be32 = (b: Uint8Array, i: number) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
const le24 = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
const tag = (b: Uint8Array, i: number) => String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]);

/** Width and height read from the file's header (JPEG start-of-frame, PNG IHDR, WebP VP8/VP8L/VP8X). Null when it can't be read. */
export function readImageSize(bytes: Uint8Array): { width: number; height: number } | null {
  const type = sniffImageType(bytes);
  if (type === "image/png") {
    if (bytes.length < 24 || tag(bytes, 12) !== "IHDR") return null;
    return { width: be32(bytes, 16), height: be32(bytes, 20) };
  }
  if (type === "image/jpeg") {
    let i = 2;
    while (i + 4 <= bytes.length) {
      if (bytes[i] !== 0xff) return null;
      const marker = bytes[i + 1];
      if (marker === 0xff) {
        i += 1;
        continue;
      }
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        i += 2;
        continue;
      }
      const isFrame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
      if (isFrame) return i + 9 <= bytes.length ? { height: be16(bytes, i + 5), width: be16(bytes, i + 7) } : null;
      i += 2 + be16(bytes, i + 2);
    }
    return null;
  }
  if (type === "image/webp") {
    if (bytes.length < 30) return null;
    const chunk = tag(bytes, 12);
    if (chunk === "VP8X") return { width: le24(bytes, 24) + 1, height: le24(bytes, 27) + 1 };
    if (chunk === "VP8L") {
      if (bytes[20] !== 0x2f) return null;
      const bits = bytes[21] | (bytes[22] << 8) | (bytes[23] << 16) | (bytes[24] << 24);
      return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    }
    if (chunk === "VP8 ") {
      if (bytes[23] !== 0x9d || bytes[24] !== 0x01 || bytes[25] !== 0x2a) return null;
      return { width: (bytes[26] | (bytes[27] << 8)) & 0x3fff, height: (bytes[28] | (bytes[29] << 8)) & 0x3fff };
    }
  }
  return null;
}

/** True when the header says a side is over the limit. A header that can't be read is not refused here: the type check already ran and the decoder fails on a broken file. */
export function tooManyPixels(bytes: Uint8Array): boolean {
  const size = readImageSize(bytes);
  return !!size && (size.width > MAX_IMAGE_PIXELS_PER_SIDE || size.height > MAX_IMAGE_PIXELS_PER_SIDE);
}

/** `inline; filename="image.<ext>"` for an image response: a fixed name, never the uploader's. */
export function inlineDisposition(contentType: string): string {
  const base = contentType.split(";")[0].trim().toLowerCase();
  const ext = (IMAGE_EXTENSION as Record<string, string>)[base] ?? (base === "image/svg+xml" ? "svg" : "img");
  return `inline; filename="image.${ext}"`;
}
