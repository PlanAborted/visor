// What stands around a task's sheet, from the mockup the user approved: its facts, its stages, the small presses under
// them, and the box that tells Claude something. A stage is one mark, its name and one short line; the stage on the
// sheet is on the chosen ground. The small rows under the stage in hand have the same mark, a size smaller.
import { useEffect, useRef, useState, type ComponentProps, type KeyboardEvent, type ReactNode } from "react";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import { useAct } from "./Button";
import { Mark, type MarkName } from "./Mark";
import { control, corner, fill, frame, sheetInk, sheetType, surface, tone } from "./tokens";
import { RowCover, TaskRow } from "./TaskRow";
import type { Part, PartRow } from "../../read/parts";

/** A quiet word that is a press or a link: underlined, and as tall as a finger on a phone. */
export const QUIET_LINK = cn(frame.link, control.focus, "inline-flex min-h-6 min-w-0 items-center max-md:min-h-11 disabled:cursor-default disabled:opacity-50");
/** A link that is part of a row's own words: plain until the pointer is on it, as tall as a finger on a phone without moving its line. */
export const ROW_LINK = cn(control.focus, "hover:underline max-md:-my-[11px] max-md:inline-block max-md:py-[11px]");
/** A row's own words as a press that opens them: underlined, in the row's ink. */
export function RowPress(props: ComponentProps<"button">) {
  return <button type="button" className={cn(frame.link, control.focus, "text-left max-md:-my-[11px] max-md:py-[11px]", sheetInk[1])} {...props} />;
}
export function QuietPress({ className, ...props }: ComponentProps<"button">) {
  return <button type="button" className={cn(QUIET_LINK, className)} {...props} />;
}

/** The facts over what a task is for: short words on one wrapping line. */
export function FactLine({ children, ...props }: ComponentProps<"p">) {
  return <p className={cn("mb-6 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 empty:hidden md:[&_:is(a,button)]:min-h-0", sheetType.small, sheetInk[2])} {...props}>{children}</p>;
}

/** What the task is for, under its small heading. */
export function Purpose({ children }: { children: ReactNode }) {
  return (
    <section>
      <h2 data-quiet-heading className={cn("mb-2 font-semibold", sheetType.small, sheetInk[2])}>What it is for</h2>
      <p className={cn("[overflow-wrap:anywhere]", sheetType.body, sheetInk[1])}>{children}</p>
    </section>
  );
}

/** The small presses at the end of the column. */
export function PartActs({ children }: { children: ReactNode }) {
  return <div className={cn("mt-5 flex flex-wrap gap-4 max-md:mt-2 max-md:gap-6", sheetType.small, sheetInk[2])}>{children}</div>;
}

/** A quiet line under the stages, with presses among its words. */
export function PartLine({ children }: { children: ReactNode }) {
  return <p className={cn("mt-5 flex flex-wrap items-center gap-x-1.5", sheetType.small, sheetInk[2])}>{children}</p>;
}

/** The quiet press of three dots that opens a menu. */
export function MenuPress({ label, open, ...props }: ComponentProps<"button"> & { label: string; open: boolean }) {
  return (
    <button type="button" aria-label={label} aria-haspopup="menu" aria-expanded={open} className={cn("-my-1.5 ml-auto grid size-7 shrink-0 cursor-pointer place-items-center rounded-md max-md:my-0 max-md:size-11", frame.hover, control.focus, sheetInk[2])} {...props}>
      <Icon name="MoreHorizontal" aria-hidden="true" className="size-4 max-md:size-5" />
    </button>
  );
}

/** A short list of presses that a press opens, under one quiet line: the arrows walk it, and Escape shuts it. */
export function PartMenu({ label, shut, children }: { label: string; shut: () => void; children: ReactNode }) {
  const list = useRef<HTMLDivElement>(null);
  // The menu took the place of the press under the finger or the pointer: the keyboard goes on from its first row.
  useEffect(() => {
    const before = document.activeElement;
    list.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus({ preventScroll: true });
    return () => {
      if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
    };
  }, []);
  const walk = (event: KeyboardEvent) => {
    // Tab leaves a menu, and never walks on to what the menu covers.
    if (event.key === "Escape" || event.key === "Tab") {
      event.preventDefault();
      return shut();
    }
    const by = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!by) return;
    event.preventDefault();
    const rows = [...(list.current?.querySelectorAll<HTMLElement>("[role=menuitem]:not(:disabled)") ?? [])];
    rows.at((rows.indexOf(document.activeElement as HTMLElement) + by) % rows.length)?.focus();
  };
  return (
    <div ref={list} role="menu" aria-label={label} onKeyDown={walk} className={cn("mb-5 grid border p-1.5 max-md:mb-0 max-md:border-0 max-md:p-0", corner.press, frame.edge)}>
      <p className={cn("px-2 py-1.5", sheetType.small, sheetInk[2])}>{label}</p>
      {children}
    </div>
  );
}
export function PartMenuPress({ className, ...props }: ComponentProps<"button">) {
  return <button type="button" role="menuitem" className={cn("cursor-pointer rounded-md p-2 text-left disabled:opacity-50 max-md:min-h-12", frame.hover, control.focus, sheetType.body, sheetInk[1], className)} {...props} />;
}

/** A menu at the foot of a phone's screen, over the dimmed page: a press outside it shuts it, on the click, so the tap reaches nothing under it. */
export function MenuSheet({ shut, children }: { shut: () => void; children: ReactNode }) {
  return (
    <div className={cn("fixed inset-0 z-50 flex items-end", surface.scrim, frame.letters)} onClick={shut}>
      <div className={cn("w-full rounded-t-2xl px-2.5 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] transition-[translate,opacity] duration-[180ms] motion-reduce:transition-none starting:translate-y-6 starting:opacity-0", frame.menu)} onClick={(event) => event.stopPropagation()}>
        {children}
      </div>
    </div>
  );
}

const ROW = cn("-mx-2 grid w-[calc(100%+16px)] cursor-pointer grid-cols-[16px_minmax(0,1fr)] items-start gap-x-2.5 text-left max-md:grid-cols-[18px_minmax(0,1fr)] max-md:gap-x-2", corner.row, control.focus);

/**
 * The stages. `chosen` is the key of the row whose sheet shows: a stage's own, or a small row's. `open` takes a press on
 * a row, with the stage it opens.
 */
export function Stages({ parts, chosen, open }: { parts: readonly Part[]; chosen: string | null; open: (row: { key: string; opens: Part["opens"] }) => void }) {
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const shown = (rows: readonly PartRow[]): PartRow[] =>
    rows.flatMap((row) => (row.folded && (opened.has(row.key) || row.folded.some((each) => each.key === chosen)) ? row.folded : [row]));
  return (
    <ol className="mt-5">
      {parts.map((part) => (
        <li key={part.key}>
          <button
            type="button"
            data-opens={part.opens}
            data-state={part.mark}
            aria-current={chosen === part.key || undefined}
            onClick={() => open(part)}
            className={cn(ROW, "p-2 max-md:py-3", sheetType.body, chosen === part.key ? frame.chosen : frame.hover)}
          >
            <Mark name={part.mark} />
            <span className="flex min-w-0 flex-col [overflow-wrap:anywhere]">
              <span className={cn(sheetType.body, part.mark === "todo" ? cn("font-medium", sheetInk[2]) : cn("font-semibold", sheetInk[1]))}>{part.name}</span>
              {part.say ? <span className={cn(sheetType.small, sheetInk[2])}>{part.say}</span> : null}
            </span>
          </button>
          {part.subs.length > 0 ? (
            <ol>
              {shown(part.subs).map((row) => (
                <li key={row.key}>
                  <button
                    type="button"
                    data-small-row
                    {...(row.folded ? { "data-fold": row.key } : { "data-row": row.key, "data-opens": row.opens ?? part.opens })}
                    aria-current={chosen === row.key || undefined}
                    onClick={() => (row.folded ? setOpened((keys) => new Set([...keys, row.key])) : open({ key: row.key, opens: row.opens ?? part.opens }))}
                    className={cn(ROW, "py-1 pr-2 pl-[34px] text-[13px] leading-[18px] hover:text-foreground max-md:py-2 max-md:pl-9 max-md:text-[15px] max-md:leading-5", sheetInk[2], chosen === row.key ? frame.chosen : frame.hover)}
                  >
                    <span className="flex h-[1lh] items-center"><Mark name={row.mark} small /></span>
                    <span className="min-w-0 [overflow-wrap:anywhere]">{row.text}</span>
                  </button>
                </li>
              ))}
            </ol>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

/** A press of the box: a small mark and its word, or the return arrow alone. */
export function TellPress({ className, ...props }: ComponentProps<"button">) {
  return <button type="button" className={cn("-ml-1.5 inline-flex min-h-7 cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-1 hover:text-foreground disabled:cursor-default disabled:opacity-60 max-md:min-h-11 max-md:min-w-11 max-md:pr-3.5", frame.hover, control.focus, sheetType.small, sheetInk[2], className)} {...props} />;
}

/** What the user types to Claude, and its send: the text stays when a send fails. */
function useTell(send: (text: string) => Promise<unknown>) {
  const act = useAct();
  const [text, setText] = useState("");
  const typed = text.trim();
  const press = () => {
    if (typed !== "")
      act.run(async () => {
        await send(typed);
        setText("");
      });
  };
  return { act, text, setText, typed, press };
}

function TellText({ tell, placeholder, className }: { tell: ReturnType<typeof useTell>; placeholder: string; className?: string }) {
  return (
    <textarea
      rows={1}
      value={tell.text}
      disabled={tell.act.pending}
      placeholder={placeholder}
      aria-label={placeholder.replace(/\.+$/, "")}
      onChange={(event) => tell.setText(event.target.value)}
      onKeyDown={(event) => {
        if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
        event.preventDefault();
        tell.press();
      }}
      className={cn("field-sizing-content max-h-40 w-full resize-none bg-transparent outline-none placeholder:text-current", sheetType.body, sheetInk[1], "pointer-coarse:text-[16px] placeholder:truncate placeholder:opacity-60", className)}
    />
  );
}

function TellSend({ tell, className }: { tell: ReturnType<typeof useTell>; className?: string }) {
  return (
    <TellPress aria-label={tell.act.pending ? "Sending" : "Send"} disabled={tell.act.pending || tell.typed === ""} onClick={tell.press} className={cn("ml-0", className)}>
      <Icon name={tell.act.pending ? "Spinner" : "CornerDownLeft"} aria-hidden="true" className={cn("size-3.5", tell.act.pending && "animate-spin")} />
    </TellPress>
  );
}

/** The box that tells Claude something: the text, then its presses and a return arrow. */
export function TellBox({ placeholder, send, children }: {
  placeholder: string;
  send: (text: string) => Promise<unknown>;
  /** The presses at the row's start, given the text typed and a way to clear it. */
  children?: (text: string, clear: () => void) => ReactNode;
}) {
  const tell = useTell(send);
  return (
    <div className={cn("mx-2 mt-2 flex shrink-0 flex-col gap-3.5 border bg-background pt-2.5 pr-2 pb-2 pl-3 max-md:gap-0.5 max-md:pt-0 focus-within:border-current max-md:mx-4 max-md:mb-[max(12px,env(safe-area-inset-bottom))]", "rounded-[10px]", frame.edge, sheetInk[2])}>
      <TellText tell={tell} placeholder={placeholder} className="max-md:py-[11px]" />
      {tell.act.error ? <p role="alert" className={cn(sheetType.small, tone.bad)}>{tell.act.error}</p> : null}
      <div className="flex items-center justify-between">
        <span className="flex gap-2">{children?.(tell.typed, () => tell.setText(""))}</span>
        <TellSend tell={tell} />
      </div>
    </div>
  );
}

/** The same on one line, the text and the return arrow: at the foot of a phone's calm sheet, or `small` in the task list. */
export function TellLine({ placeholder, send, small = false }: { placeholder: string; small?: boolean; send: (text: string) => Promise<unknown> }) {
  const tell = useTell(send);
  return (
    <div className="flex w-full flex-col gap-1">
      {tell.act.error ? <p role="alert" className={cn(sheetType.small, tone.bad)}>{tell.act.error}</p> : null}
      <div className={cn("flex items-center gap-2 border pr-1 focus-within:border-current", small ? "min-h-8 pl-2.5 max-md:min-h-11" : "min-h-12 pl-3.5", small ? corner.row : "rounded-[12px]", frame.edge, sheetInk[2])}>
        <TellText tell={tell} placeholder={placeholder} className={small ? "py-[5px] text-[13px] leading-[20px] max-md:py-[11px]" : "py-3"} />
        <TellSend tell={tell} className="justify-center max-md:p-0" />
      </div>
    </div>
  );
}

/** The room of a page that holds a TaskFrame. */
export function PageRoom({ children }: { children: ReactNode }) {
  return <div className={cn("flex h-full min-h-0 flex-col", frame.letters, frame.phoneTop)}>{children}</div>;
}

/**
 * The page of a task: what is around it at the start, its sheet beside it. Where the place is narrow only one shows:
 * the sheet, or the column when `side` asks for it. A `wide` column holds the chat.
 */
export function TaskFrame({ label = "About the task", side, wide, column, children }: { label?: string; side: boolean; wide: boolean; column: ReactNode; children: ReactNode }) {
  return (
    <div className="@container h-full min-h-0">
      <div className={cn("grid h-full min-h-0 grid-cols-1 grid-rows-[minmax(0,1fr)] md:pb-6 md:pl-4 md:pr-6 @2xl:pl-0", wide ? "@2xl:grid-cols-[min(452px,46%)_minmax(0,1fr)]" : "@2xl:grid-cols-[304px_minmax(0,1fr)]")}>
        <aside aria-label={wide ? "The chat" : label} className={cn("min-h-0 min-w-0 flex-col md:pt-1 @2xl:flex @2xl:pr-5 @2xl:pl-4", side ? "flex" : "hidden")}>{column}</aside>
        <div className={cn("min-h-0 min-w-0 flex-col @2xl:flex", side ? "hidden" : "flex")}>{children}</div>
      </div>
    </div>
  );
}

/** The part of the column that scrolls, over the box. */
export function ColumnBody({ children }: { children: ReactNode }) {
  return <div className="min-h-0 flex-1 overflow-y-auto p-2 [scrollbar-width:none] max-md:p-4">{children}</div>;
}

/** The head of a page's list: what it lists, and the press that changes that. */
export function ColumnHead({ children, side = null }: { children: string; side?: ReactNode }) {
  return <div className={cn("mb-2 flex items-baseline justify-between gap-3", sheetType.aside, sheetInk[2])}><h2 data-quiet-heading="" className="min-w-0 font-semibold">{children}</h2>{side ? <span className="shrink-0">{side}</span> : null}</div>;
}

/** What stands under a page's list, in quiet words: how old it is, and the press that reads it again. */
export function ColumnNote({ children }: { children: ReactNode }) {
  return <div className={cn("mt-3 flex flex-col items-start gap-2 [overflow-wrap:anywhere]", sheetType.aside, sheetInk[2])}>{children}</div>;
}

/** One row of a page's list, as the task list draws a task: it opens `label` on the sheet beside it. `loud`: it waits on the user. */
export function ColumnRow({ mark, name, aside = null, say, fact, loud, chosen, label, onOpen }: { mark: MarkName; name: string; /** Who they are, after the name. */ aside?: string | null; say: string; fact: string; loud: boolean; chosen: boolean; label: string; onOpen: () => void }) {
  return (
    <li className="-mx-2">
      <TaskRow mark={mark} name={aside ? <>{name} <span className={cn("ml-1 font-normal", sheetType.small, sheetInk[2])}>{aside}</span></> : name} say={say} fact={fact} shape={loud ? "asks" : "goes"} chosen={chosen} link={<RowCover label={label} chosen={chosen} onClick={onOpen} />} />
    </li>
  );
}

/** The presses over a narrow page at a desk, where the column and the sheet take turns. */
export function PageWord({ children }: { children: ReactNode }) {
  return <div className="@container shrink-0"><div className="flex gap-3 px-6 pb-1 @2xl:hidden">{children}</div></div>;
}

/** The name of what a page shows, in bb's title bar: with `press`, a press that opens what is around it. */
export function PageName({ press, open = false, children }: { press?: () => void; open?: boolean; children: string }) {
  if (!press) return <span className={cn("truncate font-semibold", frame.letters, sheetType.body, sheetInk[1])}>{children}</span>;
  return (
    <button type="button" aria-expanded={open} onClick={press} className={cn("flex h-11 min-w-0 cursor-pointer items-center gap-1 text-[15px] leading-5 font-semibold", frame.letters, control.focus, sheetInk[1])}>
      <span className="truncate">{children}</span>
      <Icon name={open ? "ChevronUp" : "ChevronDown"} aria-hidden="true" className="size-4 shrink-0" />
    </button>
  );
}

/** A switch that says its state in words, with a dot: filled in Claude's colour when it is on. */
export function SwitchWord({ on, children, ...props }: ComponentProps<"button"> & { on: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} className={cn("inline-flex min-h-7 cursor-pointer items-center gap-1.5 whitespace-nowrap hover:text-foreground disabled:opacity-60", control.focus)} {...props}>
      <span aria-hidden="true" className={cn("size-2 rounded-full", on ? fill.claude : "border-[1.5px] border-current")} />
      {children}
    </button>
  );
}

/** A quiet press of one icon, with a word beside it when its state needs one. */
export function QuietIcon(props: ComponentProps<"button">) {
  return <button type="button" className={cn("inline-flex min-h-7 cursor-pointer items-center gap-1.5 hover:text-foreground disabled:opacity-60", control.focus)} {...props} />;
}
