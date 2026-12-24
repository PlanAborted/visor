// What stands around a task's sheet, from the mockup the user approved: its facts, its stages, the small presses under
// them, and the box that tells Claude something. A stage is one mark, its name and one short line; the stage on the
// sheet is on the chosen ground. The small rows under the stage in hand have the same mark, a size smaller.
import { useState, type ComponentProps, type ReactNode } from "react";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import { useAct } from "./Button";
import { Mark } from "./Mark";
import { control, corner, fill, frame, sheetInk, sheetType, tone } from "./tokens";
import type { Part, PartRow } from "../../read/parts";

/** A quiet word that is a press or a link: underlined, and as tall as a finger on a phone. */
export const QUIET_LINK = cn(frame.link, control.focus, "inline-flex min-w-0 items-center max-md:min-h-11 disabled:cursor-default disabled:opacity-50");
export function QuietPress({ className, ...props }: ComponentProps<"button">) {
  return <button type="button" className={cn(QUIET_LINK, className)} {...props} />;
}

/** The facts over what a task is for: short words on one wrapping line. */
export function FactLine({ children, ...props }: ComponentProps<"p">) {
  return <p className={cn("mb-4 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 empty:hidden max-md:mb-1", sheetType.small, sheetInk[2])} {...props}>{children}</p>;
}

/** What the task is for, under its small heading. */
export function Purpose({ children }: { children: ReactNode }) {
  return (
    <section>
      <h2 className={cn("mb-2 font-semibold", sheetType.small, sheetInk[2])}>What it is for</h2>
      <p className={cn("[overflow-wrap:anywhere]", sheetType.body, sheetInk[1])}>{children}</p>
    </section>
  );
}

/** The small presses at the end of the column. */
export function PartActs({ children }: { children: ReactNode }) {
  return <div className={cn("mt-5 flex flex-wrap gap-4 max-md:mt-2 max-md:gap-6", sheetType.small, sheetInk[2])}>{children}</div>;
}

/** A short list of presses that opens under a press of the column, under one quiet line. */
export function PartMenu({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className={cn("mt-4 grid border p-1.5", corner.press, frame.edge)}>
      <p className={cn("px-2 py-1.5", sheetType.small, sheetInk[2])}>{label}</p>
      {children}
    </div>
  );
}
export function PartMenuPress({ className, ...props }: ComponentProps<"button">) {
  return <button type="button" className={cn("cursor-pointer rounded-md p-2 text-left disabled:opacity-50 max-md:min-h-11", frame.hover, control.focus, sheetType.body, sheetInk[1], className)} {...props} />;
}

const ROW = cn("-mx-2 grid w-[calc(100%+16px)] cursor-pointer grid-cols-[16px_minmax(0,1fr)] items-start gap-x-2.5 text-left max-md:grid-cols-[18px_minmax(0,1fr)]", corner.row, control.focus);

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
            className={cn(ROW, "p-2 max-md:py-3", chosen === part.key ? frame.chosen : frame.hover)}
          >
            <Mark name={part.mark} className="mt-0.5" />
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
                    {...(row.folded ? { "data-fold": row.key } : { "data-row": row.key, "data-opens": row.opens ?? part.opens })}
                    aria-current={chosen === row.key || undefined}
                    onClick={() => (row.folded ? setOpened((keys) => new Set([...keys, row.key])) : open({ key: row.key, opens: row.opens ?? part.opens }))}
                    className={cn(ROW, "py-1 pr-2 pl-[34px] text-[13px] leading-[18px] hover:text-foreground max-md:py-2 max-md:pl-9 max-md:text-[15px] max-md:leading-5", sheetInk[2], chosen === row.key ? frame.chosen : frame.hover)}
                  >
                    <Mark name={row.mark} small className="mt-0.5" />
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

/** The box that tells Claude something: the text, then its presses and a return arrow. The text stays when a send fails. */
export function TellBox({ placeholder, send, children }: {
  placeholder: string;
  send: (text: string) => Promise<unknown>;
  /** The presses at the row's start, given the text typed and a way to clear it. */
  children?: (text: string, clear: () => void) => ReactNode;
}) {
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
  return (
    <div className={cn("mx-2 mt-2 flex shrink-0 flex-col gap-3.5 border bg-background pt-2.5 pr-2 pb-2 pl-3 focus-within:border-current max-md:mx-4 max-md:mb-[max(30px,env(safe-area-inset-bottom))]", "rounded-[10px]", frame.edge, sheetInk[2])}>
      <textarea
        rows={1}
        value={text}
        disabled={act.pending}
        placeholder={placeholder}
        aria-label={placeholder.replace(/\.+$/, "")}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          press();
        }}
        className={cn("field-sizing-content max-h-40 w-full resize-none bg-transparent outline-none placeholder:text-current max-md:text-base", sheetType.body, sheetInk[1], "placeholder:opacity-60")}
      />
      {act.error ? <p role="alert" className={cn(sheetType.small, tone.bad)}>{act.error}</p> : null}
      <div className="flex items-center justify-between">
        <span className="flex gap-2">{children?.(typed, () => setText(""))}</span>
        <TellPress aria-label={act.pending ? "Sending" : "Send"} disabled={act.pending || typed === ""} onClick={press} className="ml-0 max-md:pr-1.5">
          <Icon name={act.pending ? "Spinner" : "CornerDownLeft"} aria-hidden="true" className={cn("size-3.5", act.pending && "animate-spin")} />
        </TellPress>
      </div>
    </div>
  );
}

/**
 * The page of a task: what is around it at the start, its sheet beside it. Where the place is narrow only one shows:
 * the sheet, or the column when `side` asks for it. A `wide` column holds the chat.
 */
export function TaskFrame({ side, wide, column, children }: { side: boolean; wide: boolean; column: ReactNode; children: ReactNode }) {
  return (
    <div className="@container h-full min-h-0">
      <div className={cn("grid h-full min-h-0 grid-cols-1 grid-rows-[minmax(0,1fr)] md:pb-6 md:pl-4 md:pr-6 @2xl:pl-0", wide ? "@2xl:grid-cols-[min(452px,46%)_minmax(0,1fr)]" : "@2xl:grid-cols-[304px_minmax(0,1fr)]")}>
        <aside aria-label={wide ? "The chat" : "About the task"} className={cn("min-h-0 min-w-0 flex-col md:pt-1 @2xl:flex @2xl:pr-5 @2xl:pl-4", side ? "flex" : "hidden")}>{column}</aside>
        <div className={cn("min-h-0 min-w-0 flex-col @2xl:flex", side ? "hidden" : "flex")}>{children}</div>
      </div>
    </div>
  );
}

/** The part of the column that scrolls, over the box. */
export function ColumnBody({ children }: { children: ReactNode }) {
  return <div className="min-h-0 flex-1 overflow-y-auto p-2 [scrollbar-width:none] max-md:p-4">{children}</div>;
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
