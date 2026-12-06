import type { Metadata } from "next";

import { TermsText } from "@/components/legal/terms-text";

export const metadata: Metadata = { title: "Terms of Service | Liminal Bloom" };

export default function TermsPage() {
  return <TermsText />;
}
