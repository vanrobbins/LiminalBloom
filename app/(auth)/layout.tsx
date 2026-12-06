// Sign-in and sign-up: no app shell, so the theme toggle sits in the corner.

import { LegalLinks } from "@liminal-bloom/ui/legal-links";

import { CornerThemeToggle } from "@/components/corner-theme-toggle";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <CornerThemeToggle />
      {children}
      {/* Pulled up into the form pages' bottom padding, so the page is no taller than the screen. */}
      <LegalLinks className="relative -mt-14 pb-3" />
    </>
  );
}
