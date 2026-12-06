// The sign-up box (0.8.10.5): unticked, names the age, and links the two pages in a new tab. The real checkbox is the
// 44 px square, see-through and on top; the box beside it is only the picture of it, so the links in the text stay clickable.

import { Check } from "lucide-react";

export function TermsCheckbox({ error }: { error?: string }) {
  return (
    <div className="flex flex-col gap-1">
      <label className="group relative flex min-h-11 items-start gap-3 py-2 pl-0 text-sm text-ink">
        <input
          type="checkbox"
          name="acceptTerms"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "terms-error" : undefined}
          className="peer absolute left-0 top-0 size-11 cursor-pointer opacity-0"
        />
        <span
          aria-hidden="true"
          className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded border border-line-strong bg-raised group-has-checked:border-brand group-has-checked:bg-brand peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink"
        >
          <Check strokeWidth={2.5} className="size-4 text-on-brand opacity-0 group-has-checked:opacity-100" />
        </span>
        <span>
          I&apos;m 16 or older and I agree to the{" "}
          <a href="/terms" target="_blank" rel="noopener" className="inline-flex min-h-11 items-center underline underline-offset-2">
            Terms
          </a>{" "}
          and the{" "}
          <a href="/privacy" target="_blank" rel="noopener" className="inline-flex min-h-11 items-center underline underline-offset-2">
            Privacy Policy
          </a>
          .
        </span>
      </label>
      {error ? (
        <p id="terms-error" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
