// The lines of bb's diff viewer, by the names it gives them in its open shadow root. bb's SDK offers a plugin no press
// on a line and no promise on these names: test/diff-lines.test.ts reads them from the installed bb and fails once one
// is gone. The page then still lists every note over the file, and only takes no new one.
export const VIEWER = {
  host: "diffs-container",
  line: "data-line",
  number: "data-column-number",
  type: "data-line-type",
  removed: "change-deletion",
} as const;

/** A line as the viewer numbers it: a removed one by its place in the file before, any other by its place now. */
export interface DiffLine {
  side: "old" | "new";
  line: number;
  code: string;
}

const typed = (side: DiffLine["side"]) => (side === "old" ? `[${VIEWER.type}="${VIEWER.removed}"]` : `:not([${VIEWER.type}="${VIEWER.removed}"])`);
const onLine = ({ side, line }: DiffLine, name: string = VIEWER.line) => `[${name}="${line}"]${typed(side)}`;

/** The line's own element, while the viewer draws it as it was: another text there is another line. */
export function lineIn(root: ShadowRoot, line: DiffLine): HTMLElement | null {
  const found = root.querySelector<HTMLElement>(onLine(line));
  return found && textOf(found) === line.code ? found : null;
}
const textOf = (line: Element) => (line.textContent ?? "").replace(/\n$/, "");

/** The line a press landed on, from the elements it crossed: its text or its number. */
export function pressedLine(path: readonly EventTarget[], root: ShadowRoot): DiffLine | null {
  const hit = path.find((each): each is Element => each instanceof Element && (each.hasAttribute(VIEWER.line) || each.hasAttribute(VIEWER.number)));
  if (!hit) return null;
  const line = Number(hit.getAttribute(VIEWER.line) ?? hit.getAttribute(VIEWER.number));
  const side = hit.getAttribute(VIEWER.type) === VIEWER.removed ? "old" : "new";
  const drawn = Number.isInteger(line) && line > 0 ? root.querySelector(onLine({ side, line, code: "" })) : null;
  return drawn ? { side, line, code: textOf(drawn) } : null;
}

/** The viewer's own style with room under each line that has a note, and the chosen line marked. */
export const styleOf = (rooms: readonly { line: DiffLine; room: number }[], chosen: DiffLine | null, pressable: boolean): string =>
  [
    pressable ? `[${VIEWER.line}],[${VIEWER.number}]{cursor:pointer}` : "",
    ...rooms.map(({ line, room }) => `${onLine(line)}{margin-bottom:${room}px}`),
    chosen ? `${onLine(chosen)},${onLine(chosen, VIEWER.number)}{background:color-mix(in oklab,var(--attention) 34%,var(--background))!important}` : "",
  ].join("\n");
