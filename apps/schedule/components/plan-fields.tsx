// The two fields every schedule form shares: a name and a time zone (typed or picked from the browser's list).

"use client";

import { useId } from "react";

const INPUT = "min-h-11 w-full rounded border border-line-strong bg-raised px-3 text-base text-ink";

/** The browser's own time zone, or UTC where it cannot say. */
export function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

function zones(): string[] {
  try {
    return Intl.supportedValuesOf("timeZone");
  } catch {
    return ["UTC"];
  }
}

type Props = { name: string; timeZone: string; onName: (value: string) => void; onTimeZone: (value: string) => void; disabled?: boolean };

export function PlanFields({ name, timeZone, onName, onTimeZone, disabled }: Props) {
  const id = useId();
  return (
    <>
      <label htmlFor={`${id}-name`} className="flex flex-col gap-1 text-sm text-ink">
        Name
        <input
          id={`${id}-name`}
          className={INPUT}
          value={name}
          maxLength={60}
          required
          autoFocus
          disabled={disabled}
          autoComplete="off"
          onChange={(event) => onName(event.target.value)}
        />
      </label>
      <label htmlFor={`${id}-zone`} className="flex flex-col gap-1 text-sm text-ink">
        Time zone
        <input
          id={`${id}-zone`}
          className={INPUT}
          value={timeZone}
          list={`${id}-zones`}
          required
          disabled={disabled}
          autoComplete="off"
          onChange={(event) => onTimeZone(event.target.value)}
        />
        <datalist id={`${id}-zones`}>
          {zones().map((zone) => (
            <option key={zone} value={zone} />
          ))}
        </datalist>
      </label>
    </>
  );
}
