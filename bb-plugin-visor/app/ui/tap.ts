// The second tap of a double one. What a press does can put something else under the finger: the next row, a sheet, a
// menu, the row under a popup. The one guard here takes that second tap, so no press waits for it on its own.

/** macOS counts two clicks within 500 ms as one double click. */
const DOUBLE_MS = 500;
/** Half the 44 px a press is tall under a finger (tokens.ts): past it, the user aims at something else. */
const SAME_PLACE_PX = 22;
/** Every kind of press there is: the guard here takes them, and the mark (pressed.ts) shows them. */
export const PRESSES = "button, a[href], summary, input, select, textarea, [role=button], [role=checkbox], [role=radio], [role=menuitem], [role=switch], [role=tab]";
export const VISOR = '[data-bb-plugin="visor"]';

interface Tap {
  at: number;
  x: number;
  y: number;
  /** What it pressed, null for the ground, which can close what stands over the page. */
  on: Element | null;
  label: string;
  /** It ran an act or armed one: a second one would run it again, or run what the act put there. */
  acted: boolean;
  began: number;
  /** How long its act ran, in ms. */
  ran: number;
  /** Whether it was on visor: two taps on bb's own part are bb's. */
  visor: boolean;
}
let last: Tap | null = null;

/** What a click presses. A click on a label is the click of its control, which the browser sends right after it. */
const pressOf = (target: Element): Element | null => target.closest("label")?.control ?? target.closest(PRESSES);
const labelOf = (press: Element | null): string => press?.getAttribute("aria-label") ?? press?.textContent ?? "";

/** useAct says that the tap under way runs an act, or arms one. */
export function tapActed(): void {
  if (last) Object.assign(last, { acted: true, began: performance.now() });
}
/** What the act of the last tap puts under the finger comes now: a second tap on it counts from here. */
export function tapSettled(): void {
  if (last?.acted) last.ran = performance.now() - last.began;
}

/** Whether a click is the second one of a double tap, `since` ms after the first, that must reach nothing. */
function isSecond(first: Tap, since: number, on: Element | null, label: string): boolean {
  // The same press again: a second try of what it ran, or the yes to what it armed.
  if (first.acted) return since - (on === first.on ? 0 : first.ran) < DOUBLE_MS;
  // Two clicks on a switch or a pager both count, also where the pager is drawn anew at each step, with the same label.
  return since < DOUBLE_MS && on !== first.on && (label === "" || label !== first.label);
}

/** Stops the second click of a double one when it would run an act again, or land on what came under the finger. A key's click has no detail. */
export function guardTap(event: MouseEvent): void {
  if (event.detail === 0 || !(event.target instanceof Element)) return;
  const on = pressOf(event.target);
  const label = labelOf(on);
  const visor = event.target.closest(VISOR) !== null;
  const near = last !== null && (last.visor || visor) && Math.hypot(event.clientX - last.x, event.clientY - last.y) < SAME_PLACE_PX;
  if (last && near && isSecond(last, event.timeStamp - last.at, on, label)) {
    event.preventDefault();
    event.stopImmediatePropagation();
    return;
  }
  last = { at: event.timeStamp, x: event.clientX, y: event.clientY, on, label, acted: false, began: 0, ran: 0, visor };
}
