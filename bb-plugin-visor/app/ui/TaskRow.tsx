// The task list's parts: a row of a task, a group's heading, the chief's row and the box that writes to the chief. A
// row that asks takes two lines, its name with its age and one sentence; any other takes one, its name and one fact.
// Each size is the mockup's the user approved.
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Icon } from "@/components/ui/icon";
import { Mark, type MarkName } from "./Mark";
import { corner, frame, sheetInk, sheetType } from "./tokens";
import { useLongPress } from "./useLongPress";

/** How a row stands in the list: it asks (two lines), it goes on without the user (one), or it stands under the row above it. */
export type RowShape = "asks" | "line" | "under";

const SHAPE: Record<RowShape, string> = {
  asks: "grid min-h-[52px] grid-cols-[16px_minmax(0,1fr)_auto] content-center items-start gap-x-[9px] gap-y-0.5 px-2 py-1.5 max-md:min-h-[60px] max-md:grid-cols-[18px_minmax(0,1fr)_auto] max-md:py-2",
  line: "flex h-8 items-center gap-x-[9px] px-2 max-md:h-11",
  under: "flex h-7 items-center gap-x-[9px] pr-2 pb-0.5 pl-[29px] max-md:h-11 max-md:pb-0 max-md:pl-[35px]",
};
const NAME: Record<RowShape, string> = {
  // A name past its line wraps: visor_begin refuses one that does, but bb's own title is measured by no one.
  asks: cn("min-w-0 break-words", sheetType.part, sheetInk[1]),
  line: cn("max-w-full truncate text-[13px] leading-[22px] max-md:text-[16px]", sheetInk[1]),
  under: cn("max-w-full truncate text-[13px] leading-[22px] max-md:text-[15px]", sheetInk[2]),
};
const FACT = cn("shrink-0 text-right whitespace-nowrap tabular-nums", sheetInk[2]);

/** One row. `link` is what the press opens, laid over the whole row; `say` is the sentence of a row that asks. */
export function TaskRow({ mark, name, say, fact, shape, chosen, strong = false, link, onHold = null }: {
  mark: MarkName;
  name: ReactNode;
  say?: string;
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
  const asks = shape === "asks";
  return (
    <div data-task-row={shape} {...hold} className={cn("relative", onHold && "select-none [-webkit-touch-callout:none]", SHAPE[shape], corner.row, frame.letters, chosen ? frame.chosen : frame.hover)}>
      {link}
      {asks ? (
        <>
          <span className={cn("pointer-events-none relative flex h-[1lh] items-center", sheetType.part)}><Mark name={mark} /></span>
          <span data-row-name="" className={cn("pointer-events-none relative", NAME.asks)}>{name}</span>
          <span data-row-fact="" className={cn("pointer-events-none relative", FACT, sheetType.small, "leading-[20px] max-md:leading-[22px]")}>{fact}</span>
          <span data-row-say="" className={cn("pointer-events-none relative col-span-2 col-start-2 truncate", sheetType.small, sheetInk[1])}>{say}</span>
        </>
      ) : (
        <>
          <Mark name={mark} className="pointer-events-none relative" />
          {/* One line high: a fact that does not fit whole beside the name wraps out of sight, so it is never read cut. */}
          <span className="pointer-events-none relative flex h-[22px] min-w-0 flex-1 flex-wrap gap-x-[9px] gap-y-3 overflow-hidden">
            <span data-row-name="" className={cn(NAME[shape], strong && "font-semibold")}>{name}</span>
            <span data-row-fact="" className={cn(FACT, "ml-auto text-[12px] leading-[22px] max-md:text-[14px]")}>{fact}</span>
          </span>
        </>
      )}
    </div>
  );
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
