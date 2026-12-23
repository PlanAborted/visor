// A text that goes out in the user's name, on a sheet: what it answers over it, and beside it, or under it where the
// sheet is narrow, what shows it is right.
import { type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { line, sheetInk, sheetType } from "./tokens";

/** A list of letters, each under a hairline. */
export function Letters({ children }: { children: ReactNode }) {
  return <ul className={cn("flex flex-col divide-y divide-border", line.top)}>{children}</ul>;
}

/** One letter. */
export function Letter({ head = null, answers = null, side = null, shows = null, action = null, out = false, children }: {
  /** Who it answers, and where. */
  head?: ReactNode;
  /** The words it answers, or takes the place of. */
  answers?: ReactNode;
  /** What stands beside it, in a few words, then in full. */
  side?: ReactNode;
  shows?: ReactNode;
  /** The press that leaves it out, or puts it back. */
  action?: ReactNode;
  /** It is left out: it does not go. */
  out?: boolean;
  /** The text itself. */
  children: ReactNode;
}) {
  const beside = side !== null || shows !== null || action !== null;
  return (
    <li className={cn("grid items-start gap-x-6 gap-y-2 py-3.5", beside && "@md:grid-cols-[minmax(0,1fr)_minmax(0,34%)]")}>
      <div className="flex min-w-0 flex-col gap-1.5 [overflow-wrap:anywhere]">
        {head ? <div className={cn("flex flex-wrap items-center gap-x-2 gap-y-1", sheetType.aside, sheetInk[2])}>{head}</div> : null}
        {answers ? <div className={cn("whitespace-pre-wrap", sheetType.body, sheetInk[2])}>{answers}</div> : null}
        <div className={cn("whitespace-pre-wrap", sheetType.body, out ? cn("line-through", sheetInk[2]) : sheetInk[1])}>{children}</div>
      </div>
      {beside ? (
        <div className={cn("flex min-w-0 flex-col items-start gap-1 [overflow-wrap:anywhere]", sheetType.aside, sheetInk[2])}>
          {side ? <span className={cn("font-semibold", sheetInk[1])}>{side}</span> : null}
          {shows ? <span>{shows}</span> : null}
          {out ? <span>Left out: it is not posted.</span> : null}
          {action}
        </div>
      ) : null}
    </li>
  );
}
