// The one page every unusable link gets (0.7.6 spec 4.3): no hint which check failed.

export default function SharedNotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md items-center px-4">
      <p className="text-center text-base text-ink">This link has ended or was turned off. Ask the person who shared it for a new one.</p>
    </main>
  );
}
