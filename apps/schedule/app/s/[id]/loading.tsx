// Shown while a schedule loads.

export default function Loading() {
  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-4 px-4 py-6 sm:px-6" aria-busy="true">
      <p className="text-sm text-ink-muted">Loading the schedule…</p>
    </main>
  );
}
