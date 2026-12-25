// The Overview's own parts, around the sheet of what waits first: the line of the day over it, and on a phone the
// question that opens the task, over the list. Its words stand on the edges of the list's rows and of a sheet.
import type { ReactNode } from "react";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import { AsOfLine } from "./AsOf";
import { Mark, type MarkName } from "./Mark";
import { control, corner, frame, line, sheetInk, sheetType } from "./tokens";

/** The Overview's frame: one column, as wide as a sheet reads well; on a phone the whole screen. */
export function HomeFrame({ children }: { children: ReactNode }) {
  return <div className={cn("mx-auto flex h-full min-h-0 w-full max-w-[1008px] flex-col md:px-6 md:pt-1 md:pb-6", frame.letters, frame.phone, frame.phoneTop)}>{children}</div>;
}

/** The page's sheet, which takes the room that is left. */
export function HomeSheet({ children }: { children: ReactNode }) {
  return <div className="min-h-0 flex-1">{children}</div>;
}

/** The day in one line: what holds work up in full ink, the rest quiet. It opens the page to catch up on. `side` is a second press at its end. */
export function DayLine({ loud, said, onOpen, side = null }: { loud: readonly string[]; said: string | null; onOpen: () => void; side?: ReactNode }) {
  const speaks = loud.length > 0 || said !== null;
  if (!speaks && !side) return null;
  return (
    <div data-day-line className={cn("flex shrink-0 items-center gap-4 md:min-h-9 md:pb-1", sheetType.aside, sheetInk[2], "max-md:border-b max-md:border-border", !speaks && "max-md:hidden")}>
      {speaks ? (
        <button type="button" onClick={onOpen} className={cn("group flex min-w-0 cursor-pointer items-center gap-2 text-left max-md:min-h-11 max-md:w-full max-md:justify-between max-md:py-2.5 max-md:pr-4 max-md:pl-11", control.focus)}>
          <span className="min-w-0 text-pretty group-hover:text-foreground">
            {loud.map((each) => <b key={each} className={cn("mr-1 font-semibold", sheetInk[1])}>{each}</b>)}
            {said}
          </span>
          <Icon name="ChevronRight" aria-hidden="true" className="size-3.5 shrink-0" />
        </button>
      ) : null}
      {side ? <span className="ml-auto flex shrink-0 max-md:hidden">{side}</span> : null}
    </div>
  );
}

/** What a phone's Overview scrolls: the question, then the list. */
export function HomeScroll({ children }: { children: ReactNode }) {
  return (
    <>
      <div data-home-scroll className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:thin]">{children}</div>
      <AsOfLine on="page" />
    </>
  );
}

const HERO = "block w-full pt-4 pr-4 pb-5 pl-11 text-left";

/** The first ask on a phone: its task, its question in the size of a sheet's, and why it is asked. The whole of it opens the task. */
export function Hero({ sign, line: said, question, why = null, onOpen }: { sign: MarkName; line: string; question: string; why?: ReactNode; onOpen: () => void }) {
  return (
    <h1>
      <button type="button" data-hero onClick={onOpen} className={cn(HERO, "cursor-pointer font-normal", control.focus, frame.hover)}>
        <span className={cn("mb-2 flex", sheetType.aside, sheetInk[2])}><span className="-ml-7 w-7 shrink-0"><Mark name={sign} /></span><span className="min-w-0 [overflow-wrap:anywhere]">{said}</span></span>
        <span className={cn("block text-balance [overflow-wrap:anywhere]", sheetType.question, sheetInk[1])}>{question}</span>
        {why ? <span className={cn("mt-2 block text-pretty [overflow-wrap:anywhere]", sheetType.body, sheetInk[2])}>{why}</span> : null}
      </button>
    </h1>
  );
}

/** The head of a phone's Overview when it has no ask to open: that nothing waits, or that it is not known. */
export function HeroCalm({ sign = null, question, why, children = null }: { sign?: MarkName | null; question: string; why: ReactNode; children?: ReactNode }) {
  return (
    <div data-hero="calm" className={HERO}>
      <h1 className={cn("relative text-balance", sheetType.question, sheetInk[1])}>{sign ? <span className="absolute top-0 -left-7 flex h-[1lh] items-center"><Mark name={sign} /></span> : null}{question}</h1>
      <div className={cn("mt-2 text-pretty", sheetType.body, sheetInk[2])}>{why}</div>
      {children ? <div className="mt-4 flex flex-col items-start gap-3">{children}</div> : null}
    </div>
  );
}

/** What will need the user next, and after what: an order, never a time. */
export function NextUp({ after, name, onOpen }: { after: string; name: string; onOpen: () => void }) {
  return (
    <button type="button" data-next-up onClick={onOpen} className={cn("w-full max-w-[600px] cursor-pointer border px-4 py-3 text-left", corner.press, control.focus, frame.edge, frame.hover)}>
      <span className={cn("block", sheetType.aside, sheetInk[2])}>{after}</span>
      <span className={cn("mt-1 block [overflow-wrap:anywhere]", sheetType.part, sheetInk[1])}>{name}</span>
    </button>
  );
}

/** The task list where a phone's Overview draws it: past the sheet's own edges, so its rows stand as in the sidebar. */
export function ListUnder({ children }: { children: ReactNode }) {
  return <div className={cn("-mr-4 -ml-11 pt-4", line.top)}>{children}</div>;
}

/** The line of the day where it stands on a sheet, from edge to edge over its first line. */
export function DayOver({ children }: { children: ReactNode }) {
  return <div className="-mt-4 -mr-4 mb-4 -ml-11">{children}</div>;
}

/** What is as it was when it was last read. */
export function Stale({ children }: { children: ReactNode }) {
  return <div className="pt-4 opacity-60">{children}</div>;
}

/** A line of the list that no press opens: what is not known. */
export function ListNote({ sign, children }: { sign: MarkName; children: ReactNode }) {
  return <p className={cn("flex min-h-8 items-center gap-x-[9px] px-2 max-md:min-h-11", sheetType.aside, sheetInk[1])}><Mark name={sign} />{children}</p>;
}
