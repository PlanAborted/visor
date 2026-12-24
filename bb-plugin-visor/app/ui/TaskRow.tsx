// The task list's parts: a row of a task, a group's heading, the chief's row and the box that writes to the chief. A
// row that asks takes two lines, its name with its age and one sentence; any other takes one, its name and one fact.
// Each size is the mockup's the user approved.
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Icon } from "@/components/ui/icon";
import { Mark, type MarkName } from "./Mark";
import { corner, frame, sheetInk, sheetType } from "./tokens";

/** How a row stands in the list: it asks (two lines), it goes on without the user (one), or it stands under the row above it. */
export type RowShape = "asks" | "line" | "under";

const SHAPE: Record<RowShape, string> = {
  asks: "grid min-h-[52px] grid-cols-[16px_minmax(0,1fr)_auto] items-center gap-x-[9px] gap-y-0.5 px-2 py-1.5 max-md:min-h-[60px] max-md:grid-cols-[18px_minmax(0,1fr)_auto] max-md:py-2",
  // The fact wraps out of sight when it does not fit whole beside the name, so it is never read cut.
  line: "flex h-8 flex-wrap content-start items-center gap-x-[9px] gap-y-3 overflow-hidden px-2 py-[5px] max-md:h-11 max-md:py-[11px]",
  under: "flex h-7 items-center gap-x-[9px] overflow-hidden pt-[3px] pr-2 pb-[5px] pl-[29px] max-md:h-11 max-md:py-[11px] max-md:pl-[35px]",
};
const NAME: Record<RowShape, string> = {
  // A name past its line wraps: visor_begin refuses one that does, but bb's own title is measured by no one.
  asks: cn("min-w-0 break-words", sheetType.part, sheetInk[1]),
  line: cn("min-w-0 truncate text-[13px] leading-[22px] max-md:text-[16px]", sheetInk[1]),
  under: cn("min-w-0 truncate text-[13px] leading-[22px] max-md:text-[15px]", sheetInk[2]),
};
const FACT = cn("shrink-0 text-right whitespace-nowrap tabular-nums", sheetInk[2]);

/** One row. `link` is what the press opens, laid over the whole row; `say` is the sentence of a row that asks. */
export function TaskRow({ mark, name, say, fact, shape, chosen, strong = false, link }: {
  mark: MarkName;
  name: ReactNode;
  say?: string;
  fact: string;
  shape: RowShape;
  chosen: boolean;
  /** A thread with words the user has not read. */
  strong?: boolean;
  link: ReactNode;
}) {
  const asks = shape === "asks";
  return (
    <div data-task-row={shape} className={cn("relative", SHAPE[shape], corner.row, frame.letters, chosen ? frame.chosen : frame.hover)}>
      {link}
      <Mark name={mark} className="pointer-events-none relative" />
      <span data-row-name="" className={cn("pointer-events-none relative", NAME[shape], strong && "font-semibold")}>{name}</span>
      <span data-row-fact="" className={cn("pointer-events-none relative", FACT, asks ? sheetType.small : "ml-auto text-[12px] leading-[22px] max-md:text-[14px]")}>{fact}</span>
      {asks ? <span data-row-say="" className={cn("pointer-events-none relative col-span-2 col-start-2 truncate", sheetType.small, sheetInk[1])}>{say}</span> : null}
    </div>
  );
}

const HEAD = cn("flex w-full items-center justify-between px-2 text-[12px] leading-4 font-semibold max-md:min-h-11 max-md:pt-3.5 max-md:text-[14px] max-md:leading-[19px]", frame.letters, sheetInk[2]);

/** A group's heading, its count at the right. With `onToggle` it is a press that opens what is under it; two in a row stand close. */
export function GroupHead({ label, count, open, onToggle }: { label: string; count: ReactNode; open?: boolean; onToggle?: () => void }) {
  const says = (
    <>
      <span>{label}</span>
      <span className="font-medium tabular-nums">{count}</span>
    </>
  );
  if (!onToggle) return <h2 className={cn(HEAD, "pt-4 pb-1.5 first:pt-0")}>{says}</h2>;
  return (
    <h2 data-fold="" className="pt-4 max-md:pt-0 [[data-fold]+&]:pt-0">
      <button type="button" aria-expanded={open} onClick={onToggle} className={cn(HEAD, "cursor-pointer rounded-md pb-2.5 outline-none focus-visible:ring-1 focus-visible:ring-ring")}>{says}</button>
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
