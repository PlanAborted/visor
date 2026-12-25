// The task list's parts: a row of a task, a group's heading, the chief's row and the box that writes to the chief. A
// row that asks, works or waits takes two lines, its name with its time and one sentence; any other takes one, its name
// and one fact. Each size is the mockup's the user approved. The mockup gives a row at work or waiting one line: there a
// name of three words leaves no room for who has the task, which the user asked to read of each (24 December 2026).
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Icon } from "@/components/ui/icon";
import { Mark, type MarkName } from "./Mark";
import { control, corner, frame, sheetInk, sheetType } from "./tokens";
import { useLongPress } from "./useLongPress";

/** How a row stands in the list: it asks, it goes on without the user (both two lines), it is set aside or over (one), it stands under the row above it, or it is a part of a swarm, which stands there too and always shows its fact. */
export type RowShape = "asks" | "goes" | "line" | "under" | "part";

const TWO_LINES = "grid min-h-[52px] grid-cols-[16px_minmax(0,1fr)_auto] content-center items-start gap-x-[9px] gap-y-0.5 px-2 py-1.5 max-md:min-h-[60px] max-md:grid-cols-[18px_minmax(0,1fr)_auto] max-md:py-2";
const UNDER = "flex h-7 items-center gap-x-[9px] pr-2 pb-0.5 pl-[29px] max-md:h-11 max-md:pb-0 max-md:pl-[35px]";
const UNDER_NAME = cn("truncate text-[13px] leading-[22px] max-md:text-[15px]", sheetInk[2]);
const SHAPE: Record<RowShape, string> = {
  asks: TWO_LINES,
  goes: TWO_LINES,
  line: "flex h-8 items-center gap-x-[9px] px-2 max-md:h-11",
  under: UNDER,
  part: UNDER,
};
const NAME: Record<RowShape, string> = {
  // A name past its line wraps: visor_begin refuses one that does, but bb's own title is measured by no one.
  asks: cn("min-w-0 break-words", sheetType.part, sheetInk[1]),
  goes: cn("min-w-0 truncate text-[13px] leading-[20px] max-md:text-[16px] max-md:leading-[22px]", sheetInk[1]),
  line: cn("min-w-0 truncate text-[13px] leading-[22px] max-md:text-[16px]", sheetInk[1]),
  under: cn("max-w-full", UNDER_NAME),
  // A part keeps its whole name, up to most of the row: what it does now gives way, as its lead's page says it whole.
  part: cn("max-w-[75%] shrink-0", UNDER_NAME),
};
const FACT = cn("shrink-0 text-right whitespace-nowrap tabular-nums", sheetInk[2]);

/** One row. `link` is what the press opens, laid over the whole row; `say` is the sentence of a row of two lines. */
export function TaskRow({ mark, name, say, note = null, fact, shape, chosen, strong = false, link, onHold = null }: {
  mark: MarkName;
  name: ReactNode;
  say?: string;
  /** What is out of the ordinary about it, on a line of its own under a row of two lines. */
  note?: string | null;
  fact: string;
  shape: RowShape;
  chosen: boolean;
  /** A thread with words the user has not read. */
  strong?: boolean;
  link: ReactNode;
  /** What a finger held on the row opens. */
  onHold?: (() => void) | null;
}) {
  const hold = useLongPress(onHold);
  const twoLines = shape === "asks" || shape === "goes";
  return (
    <div data-task-row={shape} {...hold} className={cn("relative", onHold && "select-none [-webkit-touch-callout:none]", SHAPE[shape], corner.row, frame.letters, chosen ? frame.chosen : frame.hover)}>
      {link}
      {twoLines ? (
        <>
          <span className={cn("pointer-events-none relative flex h-[1lh] items-center", sheetType.part)}><Mark name={mark} /></span>
          <span data-row-name="" className={cn("pointer-events-none relative", NAME[shape])}>{name}</span>
          <span data-row-fact="" className={cn("pointer-events-none relative", FACT, sheetType.small, "leading-[20px] max-md:leading-[22px]")}>{fact}</span>
          <span data-row-say="" className={cn("pointer-events-none relative col-span-2 col-start-2 truncate", sheetType.small, shape === "asks" ? sheetInk[1] : sheetInk[2])}>{say}</span>
          {note ? <span data-row-note="" className={cn("pointer-events-none relative col-span-2 col-start-2 text-pretty", sheetType.small, sheetInk[1])}>{note}</span> : null}
        </>
      ) : (
        <>
          <Mark name={mark} className="pointer-events-none relative" />
          {/* A row of its own always shows its fact, and a long name gives it the room; a part's fact gives its name the room. Under another row, a fact that does not fit whole beside the name wraps out of sight, as the row over it says the rest. */}
          <span className={cn("pointer-events-none relative flex h-[22px] min-w-0 flex-1 gap-x-[9px] overflow-hidden", shape === "under" && "flex-wrap gap-y-3")}>
            <span data-row-name="" className={cn(NAME[shape], strong && "font-semibold")}>{name}</span>
            <span data-row-fact="" className={cn(FACT, shape === "part" && "min-w-0 shrink truncate", "ml-auto text-[12px] leading-[22px] max-md:text-[14px]")}>{fact}</span>
          </span>
        </>
      )}
    </div>
  );
}

/** The press of a row that opens a page of the plugin, over the whole of it. */
export function RowCover({ label, chosen, onClick }: { label: string; chosen: boolean; onClick: () => void }) {
  return <button type="button" aria-label={label} aria-current={chosen || undefined} onClick={onClick} className={cn("absolute inset-0 cursor-pointer", corner.row, control.focus)} />;
}

const HEAD = cn("flex w-full items-center justify-between px-2 text-[12px] leading-4 font-semibold max-md:min-h-11 max-md:pt-3.5 max-md:text-[14px] max-md:leading-[19px]", frame.letters, sheetInk[2]);

/** A live group's heading, its count at the right. A group that folds has its name at the foot (Dock.tsx). */
export function GroupHead({ label, count }: { label: string; count: ReactNode }) {
  return (
    <h2 className={cn(HEAD, "pt-4 pb-1.5 first:pt-0")}>
      <span>{label}</span>
      <span className="font-medium tabular-nums">{count}</span>
    </h2>
  );
}

/** The chief's own row: its name, when it last acted, and what that was. */
export function ChiefLine({ when, say, asks, chosen, link, children }: { when: string; say: string; asks: boolean; chosen: boolean; link: ReactNode; children?: ReactNode }) {
  return (
    <div className={cn("relative mb-1 grid grid-cols-[16px_minmax(0,1fr)_auto] gap-x-2.5 p-2", sheetType.body, corner.row, frame.letters, chosen ? frame.chosen : frame.hover)}>
      {link}
      {asks ? <Mark name="you" className="pointer-events-none relative" /> : <Icon name="Star" aria-hidden="true" className={cn("pointer-events-none relative h-[1lh] w-4", sheetInk[2])} />}
      <span className={cn("pointer-events-none relative", sheetType.part, sheetInk[1])}>Chief</span>
      <span className={cn("pointer-events-none relative tabular-nums", sheetType.small, sheetInk[2])}>{when}</span>
      <span className={cn("pointer-events-none relative col-span-2 col-start-2 truncate", sheetType.small, asks ? sheetInk[1] : sheetInk[2])}>{say}</span>
      {children}
    </div>
  );
}
