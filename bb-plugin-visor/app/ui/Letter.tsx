// A text that goes out in the user's name, on a sheet: whom it answers over it, and beside it, or under it where the
// sheet is narrow, what shows it is right.
import { useContext, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { COLUMNS, HANG } from "./columns";
import { FoldDepth } from "./Fold";
import { Mark } from "./Mark";
import { sheetInk, sheetType } from "./tokens";

/** A list of letters. */
export function Letters({ children }: { children: ReactNode }) {
  return <ul data-letters className="flex flex-col divide-y divide-border">{children}</ul>;
}

/** One letter. */
export function Letter({ head = null, title = null, answers = null, side = null, shows = null, gap = null, action = null, out = false, large = false, children }: {
  /** Who it answers, and where, or the repo it opens in. */
  head?: ReactNode;
  title?: string | null;
  /** The words it answers, or takes the place of. */
  answers?: ReactNode;
  /** What stands beside it, in a few words, then in full. */
  side?: ReactNode;
  shows?: ReactNode;
  /** What nothing shows. */
  gap?: ReactNode;
  /** The press that leaves it out, or puts it back. */
  action?: ReactNode;
  /** It is left out: it does not go. */
  out?: boolean;
  /** The one text of its sheet, read as its reader will. */
  large?: boolean;
  /** The text itself. */
  children: ReactNode;
}) {
  const folded = useContext(FoldDepth) > 0;
  const beside = [side, shows, gap, action].some((each) => each !== null);
  return (
    <li className={cn("grid items-start gap-x-3 gap-y-1 py-4 first:pt-0 last:pb-0", beside && "@xl:grid-cols-[minmax(0,1fr)_min(288px,46%)]")}>
      <div className={cn("min-w-0 [overflow-wrap:anywhere]", folded ? sheetType.aside : sheetType.body, out ? cn("line-through", sheetInk[2]) : sheetInk[1])}>
        {head ? <p className={cn("mb-1", sheetType.aside, sheetInk[2])}>{head}</p> : null}
        {title ? <h4 className="mb-1 font-semibold">{title}</h4> : null}
        {answers ? <div className={cn("mb-1 whitespace-pre-wrap", sheetInk[2])}>{answers}</div> : null}
        <div className={cn(large && "text-[16px] leading-[24px]")}>{children}</div>
      </div>
      {beside ? (
        <div className={cn("flex min-w-0 flex-col items-start gap-1 [overflow-wrap:anywhere] @xl:pl-5", sheetType.aside, sheetInk[2])}>
          {side ? <span className={cn("font-semibold", sheetInk[1])}>{side}</span> : null}
          {shows ? <span>{shows}</span> : null}
          {gap ? (
            <span className={cn(HANG, COLUMNS, "@xl:ml-0 @xl:w-full @xl:grid-cols-[14px_minmax(0,1fr)] @xl:gap-x-[7px]", sheetInk[1])}>
              <span className="flex h-[1lh] items-center"><Mark name="gap" small /></span>
              <span>{gap}</span>
            </span>
          ) : null}
          {action ? <span>{action}</span> : null}
        </div>
      ) : null}
    </li>
  );
}
