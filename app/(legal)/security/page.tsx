import type { Metadata } from "next";

import { SecurityText } from "@/components/legal/security-text";

export const metadata: Metadata = { title: "Security | Liminal Bloom" };

export default function SecurityPage() {
  return <SecurityText />;
}
