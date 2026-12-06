// Reading styles for the legal pages: headings, lists and tables in the page's own tokens, so the text components
// can stay plain HTML.

export function LegalProse({ children }: { children: React.ReactNode }) {
  return (
    <div
      className={[
        "text-base leading-relaxed text-ink",
        "[&_h1]:text-3xl [&_h1]:font-semibold [&_h1]:tracking-tight",
        "[&_h2]:mt-10 [&_h2]:text-xl [&_h2]:font-semibold",
        "[&_p]:mt-4 [&_ul]:mt-4 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:mt-4 [&_ol]:list-decimal [&_ol]:pl-6 [&_li]:mt-2",
        "[&_a]:text-brand-strong [&_a]:underline [&_a]:underline-offset-2",
        "[&_code]:rounded-sm [&_code]:bg-line-subtle [&_code]:px-1 [&_code]:text-sm",
        "[&_table]:mt-4 [&_table]:block [&_table]:max-w-full [&_table]:overflow-x-auto [&_table]:text-sm",
        "[&_th]:border-b [&_th]:border-line [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_th]:font-medium",
        "[&_td]:border-b [&_td]:border-line-subtle [&_td]:px-3 [&_td]:py-2 [&_td]:align-top",
      ].join(" ")}
    >
      {children}
    </div>
  );
}
