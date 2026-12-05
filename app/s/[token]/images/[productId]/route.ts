// A shared planogram's product images (0.7.6 spec 4.3 step 7). Same gate and lookup as the page, then only products
// on the shared planogram's floor (a cheap read, not the whole view): a link never browses the catalog. Every failure is the same bare 404 (503 when
// the gate is closed), so nothing says which check failed.

import { z } from "zod";

import { gateOpen } from "@/lib/share/gate";
import { inlineDisposition } from "@/lib/products/image-check";
import { getImage } from "@/lib/products/images";
import { productImagePath } from "@/lib/products/queries";
import { lookShareLink } from "@/lib/share/lookup";
import { sharedFloorProductIds } from "@/lib/share/shared-view";

const HEADERS = {
  "Cache-Control": "private, max-age=300",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "sandbox",
};

const notFound = () => new Response(null, { status: 404 });

export async function GET(request: Request, { params }: { params: Promise<{ token: string; productId: string }> }) {
  const gate = gateOpen(request.headers);
  if (gate === "closed") return new Response(null, { status: 503 });
  if (gate === "refused") return notFound();

  const { token, productId } = await params;
  if (!z.uuid().safeParse(productId).success) return notFound();
  const link = await lookShareLink(token);
  if (!link) return notFound();
  const onFloor = await sharedFloorProductIds(link);
  if (!onFloor?.includes(productId)) return notFound();
  const path = await productImagePath(link.storeId, productId);
  if (!path) return notFound();

  let result: Awaited<ReturnType<typeof getImage>>;
  try {
    result = await getImage(path, request.headers.get("if-none-match") ?? undefined);
  } catch (error) {
    console.error("Could not read shared product image", link.linkId, error);
    return new Response(null, { status: 502 });
  }
  if (!result) return notFound();
  if (result.statusCode === 304) return new Response(null, { status: 304, headers: { ...HEADERS, ETag: result.blob.etag } });
  return new Response(result.stream, { headers: { ...HEADERS, "Content-Type": result.blob.contentType, "Content-Disposition": inlineDisposition(result.blob.contentType), ETag: result.blob.etag } });
}
