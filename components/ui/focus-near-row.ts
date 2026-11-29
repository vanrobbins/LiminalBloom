// A row that is about to fold away takes the focus with it (it goes inert), and focus would
// drop to the page. This moves it first: to the next row's first control, else the previous
// row's, else the list's heading (when other rows stay), else the page title (the list and its
// heading go with the row). A heading takes focus only by script.

const CONTROL = "button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex='-1'])";

function scripted(target: HTMLElement | null) {
  if (target && !target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
  return target;
}

/** Where focus should go when `row` leaves, found while the row is still in the page (a removed row has no neighbours). For a caller that must wait to move it, say until a dialog has closed. */
export function rowFocusTarget(row: Element | null, heading: HTMLElement | null): HTMLElement | null {
  for (const side of ["nextElementSibling", "previousElementSibling"] as const) {
    for (let other = row?.[side]; other; other = other[side]) {
      if (other.hasAttribute("inert")) continue;
      const control = other.querySelector<HTMLElement>(CONTROL);
      if (control) return control;
    }
  }
  const othersStay = (row?.parentElement?.children.length ?? 0) > 1;
  return (othersStay ? scripted(heading) : null) ?? scripted(document.querySelector<HTMLElement>("h1"));
}

export function focusNearRow(row: Element | null, heading: HTMLElement | null) {
  rowFocusTarget(row, heading)?.focus();
}
