// The shapes of a messaging screen, as chat apps draw them: a person's initials in a circle, a list row that opens a
// conversation, one message in a stream as a bubble, the end a stream opens at, and a drop-down of choices under a field.
import { useEffect, useRef, useState, type ComponentProps, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import { Text } from "./Box";
import { Button, useAct } from "./Button";
import { NoteField } from "./Field";
import { bubble, control, ink, line, mark, radius, space, surface, type } from "./tokens";

/** How many words of a name its initials take: a first and a last name, as chat apps show them. */
const INITIALS = 2;

/** The first letters of a name's first two words, as a chat list shows someone with no picture. */
export const initialsOf = (name: string) =>
  name
    .replace(/\(.*?\)/g, "")
    .split(/[\s,]+/)
    .filter(Boolean)
    .slice(0, INITIALS)
    .map((word) => word[0]!.toUpperCase())
    .join("");

/** A person as a circle of their initials, under their picture when there is one. small sits in a one-line row. */
export function Avatar({ name, src, small = false }: { name: string; src?: string | null; small?: boolean }) {
  const [broken, setBroken] = useState(false);
  return (
    <span
      aria-hidden="true"
      className={cn("relative inline-grid shrink-0 place-items-center overflow-hidden font-semibold", radius.dot, surface.chosen, ink[1], small ? "size-6" : "size-8 max-md:size-10", type.label)}
    >
      {initialsOf(name) || "?"}
      {/* A picture that does not load leaves the initials. */}
      {src && !broken ? <img src={src} alt="" className="absolute inset-0 size-full object-cover" onError={() => setBroken(true)} /> : null}
    </span>
  );
}

/** A row of a list that opens what it names: no frame, the hover's ground, and the chosen ground while it is open. */
export function ListRow({ chosen = false, className, ...props }: ComponentProps<"button"> & { chosen?: boolean }) {
  return (
    <button
      type="button"
      aria-current={chosen || undefined}
      className={cn("flex w-full cursor-pointer items-start text-left max-md:min-h-11", space.gap[3], space.row, radius.box, control.focus, chosen ? surface.chosen : surface.hover, className)}
      {...props}
    />
  );
}

/**
 * One message of a stream, as a chat app draws it: its text in a bubble, the user's own on the right with no name, a
 * colleague's on the left beside their initials, under who wrote it, when, and what more it offers. below sits under
 * the bubble, on the pane. A quiet one is context around the messages that matter, in the dim ink.
 */
/** How much of a stream's width a message takes at most: the far side stays open, so who wrote it reads from its side. */
const BUBBLE_WIDTH = "max-w-[80%]";

export function Message({ author, role, time, extra, below, mine = false, quiet = false, children }: { author: string; role?: string | null; time: string; extra?: ReactNode; below?: ReactNode; mine?: boolean; quiet?: boolean; children: ReactNode }) {
  return (
    <li className={cn("flex", space.gap[3], mine && "justify-end")}>
      {mine ? null : <Avatar name={author} />}
      <div className={cn("flex min-w-0 flex-col", BUBBLE_WIDTH, space.gap[1], mine ? "items-end" : "items-start")}>
        <div className={cn("flex flex-wrap items-baseline", space.gapX[2], mine && "justify-end")}>
          {mine ? null : (
            <span className={cn(type.ask, quiet ? ink[3] : ink[1])}>
              {author}
              {role ? <span className={cn("font-normal", ink[3])}> · {role}</span> : null}
            </span>
          )}
          <span className={cn(type.label, ink[3])}>{time}</span>
          {extra}
        </div>
        <div className={cn("w-fit max-w-full whitespace-pre-wrap [overflow-wrap:anywhere]", space.row, radius.bubble, type.body, quiet ? bubble.quiet : mine ? bubble.mine : bubble.theirs)}>{children}</div>
        {below}
      </div>
    </li>
  );
}

/** The last item of a stream's list, which the pane scrolls to once it draws: a conversation opens at its newest message. */
export function StreamEnd() {
  const end = useRef<HTMLLIElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, []);
  return <li ref={end} aria-hidden="true" />;
}

/** The choices that drop down under a field, in sections, over what follows it. */
export function DropDown({ children }: { children: ReactNode }) {
  return <div className={cn("absolute inset-x-0 top-full z-10 mt-1 flex max-h-72 flex-col overflow-y-auto shadow-md [&>*]:shrink-0", radius.box, line.all, surface.boxSolid, space.py[1])}>{children}</div>;
}

/** A section's name inside a drop-down. */
export function DropDownLabel({ children }: { children: ReactNode }) {
  return <span className={cn(space.px[3], space.pt[2], type.label, ink[3])}>{children}</span>;
}

/** The frame of a composer: what is written over its bar of where it goes and its press, pinned under a stream. */
export function ComposerFrame({ children }: { children: ReactNode }) {
  return <div className={cn("flex flex-col", space.gap[2], space.row, radius.box, line.all, surface.pane)}>{children}</div>;
}

/** bb's prompt box, which SendBox copies: its rounded frame, its lifted shadow, its text's padding and its square press. */
const PROMPT_BOX = {
  frame: "rounded-xl shadow-lift",
  text: "px-4 pt-3",
  bar: "pb-2 pl-4 pr-2",
  press: "size-8 min-w-0 rounded-md max-md:size-11",
} as const;

/**
 * A composer, drawn as bb's own prompt box: one rounded frame, the text in it, and under the text a line that says
 * where the text goes (note, read from what is typed) or why the last send failed, beside a square Send press of a
 * return arrow, which turns while a send is under way. The text stays when a send fails, for another try.
 */
export function SendBox({
  placeholder,
  label,
  send,
  note = () => "",
  ready = true,
  beside,
}: {
  placeholder: string;
  label: string;
  send: (text: string) => Promise<unknown>;
  note?: (text: string) => ReactNode;
  /** Whether there is somewhere to send to: off, the press stays off whatever is typed. */
  ready?: boolean;
  /** A press beside Send that sends what is typed its own way (Show): given the text, a way to clear it, and Send's square. */
  beside?: (text: string, clear: () => void, square: string) => ReactNode;
}) {
  const act = useAct();
  const [text, setText] = useState("");
  const press = () =>
    act.run(async () => {
      await send(text);
      setText("");
    });
  return (
    <div className={cn("flex flex-col", PROMPT_BOX.frame, line.all, surface.pane)}>
      <NoteField value={text} onChange={(event) => setText(event.target.value)} placeholder={placeholder} aria-label={label} disabled={act.pending} className={cn("border-0 bg-transparent focus-visible:ring-0", PROMPT_BOX.text)} />
      <div className={cn("flex items-center", space.gap[2], PROMPT_BOX.bar)}>
        <Text as="p" role="label" className={cn("min-w-0 flex-1", ink[3])}>
          {act.error ?? note(text)}
        </Text>
        {beside?.(text.trim(), () => setText(""), PROMPT_BOX.press)}
        <Button kind="primary" iconOnly aria-label={act.pending ? "Sending" : "Send"} disabled={act.pending || text.trim() === "" || !ready} onClick={press} className={PROMPT_BOX.press}>
          <Icon name={act.pending ? "Spinner" : "CornerDownLeft"} aria-hidden="true" className={act.pending ? "animate-spin" : undefined} />
        </Button>
      </div>
    </div>
  );
}

/** The list's width where it is not dragged: a screen with no `widthKey`, or one with no width kept yet. */
const LIST_COLUMNS = "minmax(240px,320px) 1fr";
/** The narrowest a dragged list gets: the narrowest LIST_COLUMNS draws it. */
const LIST_MIN_PX = 240;
/** What the open pane keeps beside a dragged list, so a done-when line or a message still reads at about 60 characters. */
const OPEN_MIN_PX = 480;
/** How far one arrow key moves the list's edge: four steps of the 4 px spacing scale. */
const KEY_STEP_PX = 16;

/** The list's width for a drag to `wanted` px in a screen `room` px wide: never under its narrowest, and the open pane keeps its own. */
export const listWidthIn = (wanted: number, room: number) => Math.round(Math.max(LIST_MIN_PX, Math.min(wanted, room - OPEN_MIN_PX)));

/** A width the user dragged, kept in localStorage under `key`, so every screen that reads that key opens at it. */
function useKeptWidth(key: string | undefined): [number | null, (width: number, keep: boolean) => void] {
  const [width, setWidth] = useState<number | null>(() => {
    const kept = key ? Number(window.localStorage.getItem(key)) : NaN;
    return Number.isFinite(kept) && kept > 0 ? kept : null;
  });
  const set = (next: number, keep: boolean) => {
    setWidth(next);
    if (keep && key) window.localStorage.setItem(key, String(next));
  };
  return [width, set];
}

/**
 * The two panes of a messaging screen: the list beside what is open where they have room (a page at a desk); in a
 * narrow place (a phone, a thread's side panel) the list alone, or what is open alone, with its back press
 * (NARROW_ONLY hides that press where both show). The width is the screen's own place, not the window's. With
 * `widthKey`, the list's edge drags where both show, and the width it is left at is kept under that key.
 */
export function TwoPanes({ list, open, showOpen, widthKey }: { list: ReactNode; open: ReactNode; showOpen: boolean; widthKey?: string }) {
  const [width, setWidth] = useKeptWidth(widthKey);
  const grid = useRef<HTMLDivElement>(null);
  const column = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  // The browser keeps a kept width inside the room the screen has now, as listWidthIn does for a drag.
  const columns = width === null ? LIST_COLUMNS : `minmax(${LIST_MIN_PX}px,min(${width}px,calc(100% - ${OPEN_MIN_PX}px))) 1fr`;
  const dragTo = (x: number, keep: boolean) => {
    const box = grid.current?.getBoundingClientRect();
    if (box) setWidth(listWidthIn(x - box.left, box.width), keep);
  };
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (dragging) dragTo(event.clientX, false);
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    setDragging(false);
    dragTo(event.clientX, true);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.key === "ArrowRight" ? KEY_STEP_PX : event.key === "ArrowLeft" ? -KEY_STEP_PX : 0;
    const box = grid.current?.getBoundingClientRect();
    if (step === 0 || !box || !column.current) return;
    event.preventDefault();
    setWidth(listWidthIn(column.current.offsetWidth + step, box.width), true);
  };
  return (
    <div className="@container h-full min-h-0">
      <div ref={grid} style={{ "--list-columns": columns } as CSSProperties} className="grid h-full min-h-0 grid-cols-1 divide-border @2xl:grid-cols-[var(--list-columns)] @2xl:divide-x">
        <div ref={column} className={cn("relative min-h-0 min-w-0 flex-col @2xl:flex", showOpen ? "hidden" : "flex")}>
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">{list}</div>
          {widthKey ? (
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Drag to resize the list"
              aria-valuenow={width ?? undefined}
              aria-valuemin={LIST_MIN_PX}
              tabIndex={0}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={() => setDragging(false)}
              onKeyDown={onKeyDown}
              data-dragging={dragging || undefined}
              className="group absolute inset-y-0 -right-1 z-10 hidden w-2 cursor-col-resize touch-none outline-none @2xl:block"
            >
              <div className={cn("mx-auto h-full w-0.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 group-data-[dragging]:opacity-100", mark.dot)} />
            </div>
          ) : null}
        </div>
        <div className={cn("min-h-0 min-w-0 flex-col", showOpen ? "flex" : "hidden @2xl:flex")}>{open}</div>
      </div>
    </div>
  );
}

/** What shows only where TwoPanes shows one pane at a time: the press back to the list. */
export const NARROW_ONLY = "@2xl:hidden";
