// The mark of a press: what is under the finger takes a tint as the finger lands, before its click. One place marks
// every press of visor, as one place guards them (tap.ts), so no press draws a pressed look of its own. The browser's
// own :active waits on a phone until it knows that the finger scrolls nothing: 79 to 448 ms, where this takes about
// 30 (Chrome, 2026-12-28).
import { lineIn, pressedLine, VIEWER } from "./lines.js";
import { PRESSES, VISOR } from "./tap.js";
import { DRIFT_PX } from "./useLongPress.js";

const MARK = "data-pressed";
/** How long the mark of a quick tap stays, from its start: seven frames, as one frame shows to nobody. */
const SEEN_MS = 120;

// A layer of the press's own ink over its own ground, as a row's cover has no ground and the primary press has a full
// one. No transition reaches it: it is there in the frame of the press.
const TINT = "background-image: linear-gradient(color-mix(in oklab, currentColor 14%, transparent), color-mix(in oklab, currentColor 14%, transparent))";
/** The dimmed ground behind a dialog or a menu: a press on it shuts what stands there. */
const SCRIM = "[data-scrim]";
// A tint would light the whole screen, so the page behind comes nearer, as it is about to come back.
const LIFTED = "background-color: color-mix(in oklab, var(--background) 50%, transparent)";
export const PRESSED_CSS = `${VISOR} [${MARK}]:not(${SCRIM}) { ${TINT}; } ${VISOR} ${SCRIM}[${MARK}] { ${LIFTED}; }`;
/** The same for a line of bb's diff viewer, whose own root no style of the page reaches. */
export const PRESSED_LINE_CSS = `[${MARK}] { ${TINT}; }`;

/** A press that is off, but the one that says what to tick first, which goes there. */
const OFF = ":disabled, [aria-disabled=true]:not([data-tick-first])";
const TAKES_TEXT = "textarea, [contenteditable=true], input:not([type=checkbox], [type=radio], [type=button], [type=submit])";

/** What an event presses, as the user sees it: the whole label around a control, a line of the diff, or the dimmed ground around a popup. Null for any other ground, a field, and a press that is off. */
export function pressedBy(event: Event): Element | null {
  const { target } = event;
  if (!(target instanceof Element) || !target.closest(VISOR)) return null;
  if (target.matches(VIEWER.host) && target.shadowRoot && target.closest("[data-lined-diff]")) {
    const line = pressedLine(event.composedPath(), target.shadowRoot);
    if (line) return lineIn(target.shadowRoot, line);
  }
  if (target.matches(SCRIM)) return target;
  const label = target.closest("label");
  const press = label?.control ?? target.closest(PRESSES);
  if (!press || press.matches(TAKES_TEXT) || press.matches(OFF)) return null;
  return label?.control ? label : press;
}

interface Mark {
  on: Element;
  since: number;
  /** Where the finger landed; null for a key. */
  from: { x: number; y: number; mouse: boolean } | null;
}
let mark: Mark | null = null;

function take(on: Element, from: Mark["from"]): void {
  drop();
  mark = { on, since: performance.now(), from };
  on.setAttribute(MARK, "");
}
/** Takes the mark back at once: the finger scrolls, or left the press. */
function drop(): void {
  mark?.on.removeAttribute(MARK);
  mark = null;
}
/** The press ended: its mark goes once it was there long enough to see. */
function release(): void {
  const ended = mark;
  if (ended) setTimeout(() => ended === mark && drop(), Math.max(0, SEEN_MS - (performance.now() - ended.since)));
}

function onDown(event: PointerEvent): void {
  // On a Mac, Control and a click open a menu, which can keep the end of the press to itself.
  if (!event.isPrimary || event.button !== 0 || event.ctrlKey) return;
  const on = pressedBy(event);
  if (on) take(on, { x: event.clientX, y: event.clientY, mouse: event.pointerType === "mouse" });
  else drop();
}
function onMove(event: PointerEvent): void {
  if (!mark?.from || !event.isPrimary || event.buttons === 0) return;
  // A touch belongs to what it began on, wherever it goes; a mouse says what it is over.
  const left = mark.from.mouse ? !event.composedPath().includes(mark.on) : Math.hypot(event.clientX - mark.from.x, event.clientY - mark.from.y) > DRIFT_PX;
  if (left) drop();
}
function onKeyDown(event: KeyboardEvent): void {
  if (event.repeat || (event.key !== "Enter" && event.key !== " ")) return;
  const on = pressedBy(event);
  if (on) take(on, null);
}
const onKeyUp = () => {
  if (mark && !mark.from) release();
};

/** Marks every press of visor from here on; gives back the way to stop. */
export function markPresses(): () => void {
  // On the document and before the page hears them: a row that opens a menu when held stops its own.
  const heard = new AbortController();
  const options = { capture: true, passive: true, signal: heard.signal };
  document.addEventListener("pointerdown", onDown, options);
  document.addEventListener("pointermove", onMove, options);
  document.addEventListener("pointerup", release, options);
  document.addEventListener("pointercancel", drop, options);
  document.addEventListener("keydown", onKeyDown, options);
  document.addEventListener("keyup", onKeyUp, options);
  // A key or a button let go in another window is never heard here. A press that its act turns off loses the focus, which is heard here too.
  window.addEventListener("blur", (event) => event.target === window && drop(), options);
  return () => {
    heard.abort();
    drop();
  };
}
