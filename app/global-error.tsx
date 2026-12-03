// When the root layout itself throws. It replaces the layout, so it brings its own <html> and <body>, the
// stylesheet, and the theme: the layout's theme provider is gone, so the saved choice (next-themes' "theme"
// key, else the system setting) is applied by a one-line script before paint. The web font is not loaded here;
// the page falls back to the system font on purpose.

"use client";

import { useEffect } from "react";

import { Button } from "@/components/ui/button";

import "./globals.css";

const APPLY_THEME =
  'try{var t=localStorage.getItem("theme");if(t==="dark"||(t!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark")}catch(e){}';

export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="en" suppressHydrationWarning className="h-full antialiased">
      <body className="flex min-h-full flex-col bg-surface text-ink">
        <script dangerouslySetInnerHTML={{ __html: APPLY_THEME }} />
        <main className="flex min-h-screen items-center justify-center px-4 py-16">
          <div className="flex w-full max-w-sm flex-col gap-4 rounded-lg border border-line-subtle bg-raised p-6">
            <p role="alert" className="text-base text-ink">Something went wrong on our side.</p>
            <Button asChild>
              <a href="/home">Go to Home</a>
            </Button>
          </div>
        </main>
      </body>
    </html>
  );
}
