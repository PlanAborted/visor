// What a sheet's drawings share: the figure, its legend, and the bar that splits a time by whose move it was.
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { fill, rhythm, sheetInk, sheetType, space } from "./tokens";

/** A time by whose move it was; `stop` is a stopped landing. Only the parts' ratio is drawn. */
export interface SplitParts {
  claude: number;
  you: number;
  other: number;
  stop?: number;
}

/** The colour of each part, in the bar and its legend. */
export const SPLIT_FILL: Record<keyof SplitParts, string> = { claude: fill.claude, you: fill.you, other: fill.other, stop: fill.bad };

export function Split({ parts, className }: { parts: SplitParts; className: string }) {
  return (
    <span className={cn("flex overflow-hidden", className)}>
      <i className={cn("block", SPLIT_FILL.claude)} style={{ flexGrow: parts.claude }} />
      <i className={cn("block", SPLIT_FILL.you)} style={{ flexGrow: parts.you }} />
      <i className={cn("block", SPLIT_FILL.other)} style={{ flexGrow: parts.other }} />
      {parts.stop ? <i className={cn("block", SPLIT_FILL.stop)} style={{ flexGrow: parts.stop }} /> : null}
    </span>
  );
}

/** One project's week: its name and what it holds, its time at the end of the line, the bar of its split, and the split in words. */
export function ProjectWeek({ name, holds, time, parts, said, children }: { name: string; holds: string; time: string; parts: SplitParts | null; said: string; children: ReactNode }) {
  return (
    <section className={cn("flex min-w-0 flex-col", rhythm.item)}>
      <div className={cn("flex min-w-0 flex-col", rhythm.detail)}>
        <div className={cn("flex min-w-0 items-baseline", space.gap[3], sheetType.body, sheetInk[1])}>
          <h5 className="min-w-0 truncate font-semibold" title={name}>{name}</h5>
          <span className={cn("shrink-0", sheetType.aside, sheetInk[2])}>{holds}</span>
          <span className={cn("ml-auto shrink-0 tabular-nums", sheetType.aside, sheetInk[2])}>{time}</span>
        </div>
        {parts ? <Split parts={parts} className="h-2 w-full rounded-[2px]" /> : null}
        {said ? <p className={cn(sheetType.aside, sheetInk[2])}>{said}</p> : null}
      </div>
      {children}
    </section>
  );
}

export function Legend({ items }: { items: readonly { mark: ReactNode; label: string }[] }) {
  return (
    <figcaption className={cn("flex flex-wrap items-center", space.gapX[5], space.gapY[1], sheetType.aside, sheetInk[2])}>
      {items.map(({ mark, label }) => (
        <span key={label} className={cn("inline-flex items-center", space.gap[2])}>
          {mark}
          {label}
        </span>
      ))}
    </figcaption>
  );
}

export function Drawing({ children }: { children: ReactNode }) {
  return <figure className={cn("flex min-w-0 flex-col", rhythm.item)}>{children}</figure>;
}
