// A ledger of who owes whom: a row per person, what they owe the user on the left, reaching left from the middle, and
// what the user owes them on the right, reaching right; each bar's length is its wait's age on a log axis.
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { fill, ink, line, radius, space, type } from "./tokens";

const GRID = "grid min-w-0 grid-cols-[minmax(0,1fr)_8.5rem_minmax(0,1fr)] items-center";
const PERCENT = 100;

export interface LedgerItem {
  what: string;
  age: string;
  /** How far along the axis its age reaches, 0 to 1. */
  share: number;
  /** A wait past what reads as long: its bar in the warning tone. */
  long: boolean;
}

/** One side's items, each a line of words over its bar, aligned to the middle. */
function Side({ items, side }: { items: readonly LedgerItem[]; side: "left" | "right" }) {
  return (
    <div className={cn("flex min-w-0 flex-col", space.gap[1], side === "left" ? "items-end text-right" : "items-start")}>
      {items.map((item, index) => (
        <div key={index} className={cn("flex w-full min-w-0 flex-col", side === "left" ? "items-end" : "items-start")}>
          <span className={cn("max-w-full truncate", type.label, ink[3])}>
            {item.what} · <span className={ink[1]}>{item.age}</span>
          </span>
          <span className={cn("block h-[7px]", radius.dot, side === "right" ? fill.you : item.long ? fill.warn : fill.other)} style={{ width: `${item.share * PERCENT}%` }} />
        </div>
      ))}
    </div>
  );
}

/** The head: how many owe the user, and how many the user owes, over the two sides. */
export function LedgerHead({ left, right }: { left: ReactNode; right: ReactNode }) {
  return (
    <div className={cn(GRID, space.gap[2])}>
      <div className="flex min-w-0 justify-end">{left}</div>
      <div />
      <div className="flex min-w-0 justify-start">{right}</div>
    </div>
  );
}

/** A person's row: what they owe the user, who they are, what the user owes them. */
export function LedgerLine({ left, who, right }: { left: readonly LedgerItem[]; who: ReactNode; right: readonly LedgerItem[] }) {
  return (
    <div className={cn(GRID, space.gap[2])}>
      <Side items={left} side="left" />
      <div className={cn("flex min-w-0 items-center justify-center", space.gap[2], type.body)}>{who}</div>
      <Side items={right} side="right" />
    </div>
  );
}

/** The axis under the sides: a week at the far ends, an hour beside the middle. */
export function LedgerAxis({ marks }: { marks: readonly string[] }) {
  const words = (list: readonly string[]) => list.map((mark) => <span key={mark}>{mark}</span>);
  return (
    <div className={cn(GRID, space.gap[2], type.code, ink[3])}>
      <div className={cn("flex justify-between", line.top)}>{words(marks)}</div>
      <div />
      <div className={cn("flex justify-between", line.top)}>{words([...marks].reverse())}</div>
    </div>
  );
}
