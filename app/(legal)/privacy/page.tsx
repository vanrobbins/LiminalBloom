import type { Metadata } from "next";

import { PrivacyText } from "@/components/legal/privacy-text";

export const metadata: Metadata = { title: "Privacy Policy | Liminal Bloom" };

export default function PrivacyPage() {
  return <PrivacyText />;
}
