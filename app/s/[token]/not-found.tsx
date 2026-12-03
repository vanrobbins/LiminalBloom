// The one page every unusable link gets (0.7.6 spec 4.3): no hint which check failed.

export default function SharedNotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-2 px-4 text-center">
      <h1 className="text-2xl font-semibold tracking-tight text-ink">This link has ended</h1>
      <p className="text-base text-ink">This link has ended or was turned off. Ask the person who shared it for a new one.</p>
    </main>
  );
}
