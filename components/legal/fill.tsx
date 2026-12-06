// A gap in the legal text that only the operator can fill (0.8.10.5). Marked on purpose so nobody reads a guess as fact.

export function Fill({ children }: { children: React.ReactNode }) {
  return (
    <span data-fill className="rounded-sm border border-dashed border-brand-strong px-1 text-ink">
      <span className="font-medium text-ink-muted">To fill: </span>
      {children}
    </span>
  );
}
