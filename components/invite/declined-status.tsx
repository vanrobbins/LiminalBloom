// After a decline on the invitation page the Decline button unmounts and focus would drop to the page. This keeps
// one polite live region mounted the whole time (a newly mounted role=status may not be read) and, once declined,
// shows the same words as a line that takes focus (tabIndex -1: by script only).

"use client";

import { useEffect, useRef } from "react";

export function DeclinedStatus({ said, declined, placeName }: { said: string; declined: boolean; placeName: string }) {
  const line = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (declined) line.current?.focus();
  }, [declined]);
  return (
    <>
      <p role="status" aria-live="polite" className="sr-only">
        {said}
      </p>
      {declined ? (
        <p ref={line} tabIndex={-1} className="text-ink outline-none">
          You declined. {placeName} can invite you again.
        </p>
      ) : null}
    </>
  );
}

export const declinedText = (placeName: string) => `You declined. ${placeName} can invite you again.`;
