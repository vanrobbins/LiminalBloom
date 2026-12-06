import type { Metadata } from "next";
import { DM_Mono } from "next/font/google";
import localFont from "next/font/local";
import "./globals.css";
import { LegalLinks } from "@liminal-bloom/ui/legal-links";
import { headers } from "next/headers";

import { SiteHeader } from "@/components/header";
import { ThemeProvider } from "@/components/theme-provider";
import { liminalBloomUrl } from "@/lib/auth";
import { currentSession } from "@/lib/session";

// Same typefaces as Liminal Bloom; this app carries its own copy of the Allo file (SIL OFL 1.1, license beside it).
const allo = localFont({
  src: "./fonts/AlloVariableFriendly.woff2",
  variable: "--font-allo",
  weight: "100 900",
  display: "swap",
});

const dmMono = DM_Mono({
  variable: "--font-dm-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
});

export const metadata: Metadata = {
  title: "Liminal Bloom Schedules",
  description: "Plan and share staff schedules.",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const session = await currentSession();
  // Set by proxy.ts (0.8.4c S1).
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    // suppressHydrationWarning: next-themes changes <html>'s class before React loads.
    <html lang="en" suppressHydrationWarning className={`${allo.variable} ${dmMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <ThemeProvider nonce={nonce}>
          {session && <SiteHeader user={session.user} liminalBloomHref={liminalBloomUrl()} />}
          {children}
          <LegalLinks base={liminalBloomUrl()} className="mt-auto" />
        </ThemeProvider>
      </body>
    </html>
  );
}
