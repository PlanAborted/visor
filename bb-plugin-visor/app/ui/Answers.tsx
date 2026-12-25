// The answers beside the Decisions page's sheet, one under the other with space alone between two: the task and the time,
// the question, what was offered, and the answer after who gave it. The search stands at the column's foot, in reach of a thumb.
import type { ReactNode } from "react";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import { control, corner, frame, rhythm, sheetInk, sheetType } from "./tokens";

/** The head of the column: what it lists, and the press that lists everything again. */
export function AnswersHead({ children, side = null }: { children: string; side?: ReactNode }) {
  return <div className={cn("mb-2 flex items-baseline justify-between gap-3", sheetType.aside, sheetInk[2])}><h2 data-quiet-heading="" className="min-w-0 font-semibold">{children}</h2>{side ? <span className="shrink-0">{side}</span> : null}</div>;
}

export function Answers({ children }: { children: ReactNode }) {
  return <ul className="flex min-w-0 flex-col gap-4">{children}</ul>;
}

/** One answer. `from` is its task and when, `after` what follows it in the quiet ink: the reason, the guess, the way back. */
export function Answer({ from, question, offered, by, answer, note, after }: { from: ReactNode; question: string; offered: string | null; by: string; answer: string; note: string | null; after: ReactNode }) {
  return (
    <li data-answer className={cn("flex min-w-0 flex-col [overflow-wrap:anywhere]", sheetType.aside, sheetInk[2], "gap-0.5")}>
      <p className="[&_*]:!font-[inherit] [&_*]:!text-inherit">{from}</p>
      <p className={cn(sheetType.body, sheetInk[1])}>{question}</p>
      {offered ? <p>{offered}</p> : null}
      <p className={cn(sheetType.body, sheetInk[1])}><b className="font-semibold">{by}:</b> {answer}{note ? `${/[.?!]$/.test(answer) ? "" : "."} ${note}` : null}</p>
      {after}
    </li>
  );
}

/** One line to search a list by, over the list's foot. */
export function SearchBox({ label, value, onType }: { label: string; value: string; onType: (value: string) => void }) {
  return (
    <div className="mx-2 mt-2 shrink-0 max-md:mx-4 max-md:mb-[max(12px,env(safe-area-inset-bottom))]">
      <div className={cn("flex min-h-10 items-center border bg-background pr-1 pl-3 focus-within:border-current max-md:min-h-12", "rounded-[10px]", frame.edge, sheetInk[2])}>
        <input type="search" value={value} aria-label={label.replace(/\.+$/, "")} placeholder={label} onChange={(event) => onType(event.target.value)} className={cn("min-w-0 flex-1 bg-transparent py-1.5 max-md:min-h-11 outline-none [&::-webkit-search-cancel-button]:hidden placeholder:text-current placeholder:opacity-60 pointer-coarse:text-[16px]", sheetType.body, sheetInk[1])} />
        {value ? <button type="button" aria-label="Clear the search" onClick={() => onType("")} className={cn("grid size-7 cursor-pointer place-items-center hover:text-foreground max-md:size-11", corner.row, control.focus)}><Icon name="X" aria-hidden="true" className="size-4" /></button> : null}
      </div>
    </div>
  );
}

/** A name in such a line that opens what it names: plain until the pointer is on it. */
export function NameLink({ children, onClick }: { children: string; onClick: () => void }) {
  return <button type="button" onClick={onClick} className={cn("inline cursor-pointer text-left hover:underline max-md:-my-3 max-md:py-3", control.focus)}>{children}</button>;
}

/** One kind of ask in a sheet's row: its name, and who decides it under it. */
export function KindName({ name, said }: { name: ReactNode; said: string }) {
  return <div className={cn("flex min-w-0 flex-col items-start", rhythm.detail)}><span className={sheetType.part}>{name}</span><span data-row-state className={cn(sheetType.aside, sheetInk[2])}>{said}</span></div>;
}
/** Words a sheet's narrow form needs before a value, where no heading names its column. */
export function NarrowWords({ children }: { children: string }) {
  return <span className="@xl:hidden">{children} </span>;
}
