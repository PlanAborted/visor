// bb's diff viewer with a press on each line, and the user's notes each under its line. The viewer stays bb's own: the
// notes stand over it, in room its style leaves under their lines (lines.ts), so its colours and its presses that open
// more lines work as before. A note whose line the viewer does not draw stands over the file.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Diff } from "./Host";
import { lineIn, pressedLine, styleOf, VIEWER, type DiffLine } from "./lines";
import { PRESSED_LINE_CSS } from "./pressed";
import { control, line as border, sheetInk, sheetType } from "./tokens";

export interface LineNote extends DiffLine {
  id: string;
  text: string;
}

/** One note, with the press that removes it. `at`: the line's name, where the note does not stand under it. `listed`: it stands in the list of files, on the list's own edges. */
export function NoteCard({ note, at, listed = false, onRemove }: { note: LineNote; at: string | null; listed?: boolean; onRemove: () => void }) {
  return (
    <div className={cn("flex items-start gap-3 bg-background py-2.5", !listed && "px-4 @3xl/change:px-5", border.top, border.bottom, sheetType.aside)}>
      <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        <p className={sheetInk[2]}>Your note{at ? ` on ${at}` : ""}, not sent yet</p>
        <p className={cn("whitespace-pre-wrap", sheetInk[1])}>{note.text}</p>
      </div>
      <button type="button" onClick={onRemove} className={cn("shrink-0 cursor-pointer underline underline-offset-[3px] max-md:-my-2.5 max-md:min-h-11", control.focus, sheetInk[2])}>Remove</button>
    </div>
  );
}

export function LinedDiff({ notes, chosen, said, onLine, onRemove, ...diff }: ComponentProps<typeof Diff> & {
  notes: readonly LineNote[];
  /** The line the user writes a note on. */
  chosen: DiffLine | null;
  /** A line's name in words. */
  said: (line: DiffLine) => string;
  /** The user pressed a line; null where the change takes no note. */
  onLine: ((line: DiffLine) => void) | null;
  onRemove: (id: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const cards = useRef(new Map<string, HTMLElement>());
  const style = useRef<CSSStyleSheet | null>(null);
  const written = useRef("");
  /** How far under the viewer's top each note stands; a note not in it stands over the file. */
  const [tops, setTops] = useState<Readonly<Record<string, number>>>({});
  const rootOf = () => box.current?.querySelector(VIEWER.host)?.shadowRoot ?? null;

  const place = useCallback(() => {
    const root = rootOf();
    if (!root || !box.current) return;
    style.current ??= new CSSStyleSheet();
    // The viewer sets its own list of styles again when it draws anew.
    if (!root.adoptedStyleSheets.includes(style.current)) root.adoptedStyleSheets = [...root.adoptedStyleSheets, style.current];
    const drawn = notes.flatMap((note) => {
      const line = lineIn(root, note);
      return line ? [{ note, line }] : [];
    });
    // Notes on one line stand one under the other, in the room of them all.
    const rooms = new Map<HTMLElement, number>();
    const above = drawn.map(({ note, line }) => {
      const over = rooms.get(line) ?? 0;
      rooms.set(line, over + (cards.current.get(note.id)?.offsetHeight ?? 0));
      return over;
    });
    const css = `${styleOf(drawn.map(({ note, line }) => ({ line: note, room: rooms.get(line)! })), chosen, onLine !== null)}\n${onLine ? PRESSED_LINE_CSS : ""}`;
    if (css !== written.current) {
      style.current.replaceSync(css);
      written.current = css;
    }
    const from = box.current.getBoundingClientRect().top;
    const next = Object.fromEntries(drawn.map(({ note, line }, at) => [note.id, Math.round(line.getBoundingClientRect().bottom - from + above[at]!)]));
    setTops((before) => (JSON.stringify(before) === JSON.stringify(next) ? before : next));
  }, [notes, chosen, onLine]);

  // The viewer draws after its colours load, and again when the user opens more lines.
  useLayoutEffect(() => {
    if (!box.current) return;
    const heard = new MutationObserver(() => follow());
    const sized = new ResizeObserver(place);
    let root: ShadowRoot | null = null;
    const follow = () => {
      const found = rootOf();
      if (found && found !== root) heard.observe(found, { childList: true, subtree: true });
      root = found;
      place();
    };
    heard.observe(box.current, { childList: true, subtree: true });
    sized.observe(box.current);
    for (const card of cards.current.values()) sized.observe(card);
    follow();
    return () => {
      heard.disconnect();
      sized.disconnect();
    };
  }, [place]);

  // The field for the note takes the foot of the file: the line it is on stays in view over it.
  useEffect(() => {
    const root = rootOf();
    const row = chosen && root ? lineIn(root, chosen)?.getBoundingClientRect() : null;
    const scrolls = box.current?.closest("[data-change-lines]");
    if (!row || !scrolls) return;
    // Up and down alone: a long line brought into view would also move the code sideways.
    const { top, bottom } = scrolls.getBoundingClientRect();
    if (row.bottom > bottom) scrolls.scrollTop += row.bottom - bottom;
    else if (row.top < top) scrolls.scrollTop -= top - row.top;
  }, [chosen]);

  const press = (event: React.MouseEvent) => {
    const root = rootOf();
    if (!onLine || !root || document.getSelection()?.type === "Range") return;
    const line = pressedLine(event.nativeEvent.composedPath(), root);
    if (line) onLine(line);
  };
  const card = (note: LineNote, top: number | undefined): ReactNode => (
    <div
      key={note.id}
      data-line-note={note.line}
      ref={(element) => {
        if (element) cards.current.set(note.id, element);
        else cards.current.delete(note.id);
      }}
      className={top === undefined ? undefined : "absolute inset-x-0 z-10"}
      style={top === undefined ? undefined : { top }}
    >
      <NoteCard note={note} at={top === undefined ? said(note) : null} onRemove={() => onRemove(note.id)} />
    </div>
  );
  return (
    <>
      {notes.filter((note) => tops[note.id] === undefined).map((note) => card(note, undefined))}
      <div ref={box} data-lined-diff className="relative" onClick={press}>
        <Diff {...diff} />
        {notes.filter((note) => tops[note.id] !== undefined).map((note) => card(note, tops[note.id]))}
      </div>
    </>
  );
}
