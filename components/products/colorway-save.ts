// Add colorway answers the way the style writes do (EditReply); the product form reads Save's FormResult. One mapping.

import type { FormResult } from "@/app/(app)/products/actions";
import type { EditReply } from "@/lib/products/style-reply";

export function asFormResult(reply: EditReply<{ id: string }>): FormResult {
  switch (reply.status) {
    case "saved":
      return { status: "saved", id: reply.id };
    case "invalid":
      return { status: "invalid", errors: { [reply.field]: reply.message } };
    case "forbidden":
      return { status: "forbidden" };
    default:
      return { status: "conflict" };
  }
}
