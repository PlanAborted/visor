// What the chief's page draws around the ask in view: where it stands among those that wait, and the way to a page of
// what the chief decided. All of it scrolls with the ask, so the ask has the whole page.
import type { ReactNode } from "react";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import { Mark } from "./Mark";
import { control, corner, frame, line, sheetInk, sheetType } from "./tokens";

export function SheetRoom({ children }: { children: ReactNode }) {
  return <div className={cn("h-full min-h-0 md:p-4 md:pt-1", frame.letters, frame.phone, frame.phoneTop)}>{children}</div>;
}

/** The place in the queue, the task by its name, which opens its page, and the two ways to step: one line. `why` is what the chief says of it, `stale` that it is as it was when it was last read. */
export function Pager({ place, name, onName, onStep, why = null, stale = null }: { place: string; name: string; onName: () => void; onStep: ((by: 1 | -1) => void) | null; why?: ReactNode; stale?: string | null }) {
  return (
    <div data-pager className={cn("mb-3 max-md:mb-2", sheetType.aside, sheetInk[2])}>
      <div className="flex h-5 items-center gap-1.5">
        <span className="shrink-0 tabular-nums">{place}</span>
        <span aria-hidden="true" className={sheetInk[3]}>·</span>
        <button type="button" onClick={onName} className={cn("min-w-0 cursor-pointer truncate font-semibold hover:underline max-md:h-11", control.focus, sheetInk[1])}>{name}</button>
        {onStep ? (
          <span className="-mr-1.5 ml-auto flex shrink-0 max-md:-mr-3">
            {([-1, 1] as const).map((by) => (
              <button key={by} type="button" aria-label={by < 0 ? "Previous" : "Next"} onClick={() => onStep(by)} className={cn("grid size-7 cursor-pointer place-items-center hover:text-foreground max-md:size-11", corner.row, control.focus, frame.hover)}>
                <Icon name={by < 0 ? "ChevronLeft" : "ChevronRight"} aria-hidden="true" className="size-4" />
              </button>
            ))}
          </span>
        ) : null}
      </div>
      {stale ? <p className={cn("relative mt-1 text-pretty", sheetInk[1])}><span className="absolute top-0 -left-7 flex h-[1lh] items-center"><Mark name="bad" /></span>{stale}</p> : null}
      {why ? <p className="mt-1 text-pretty">{why}</p> : null}
    </div>
  );
}

/** `children` is null while the name of the page it leads to is not read: its arrow stands alone. */
export function BackRow({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" aria-label={children === null ? "Back" : undefined} onClick={onClick} className={cn("-ml-7 inline-flex min-h-7 min-w-0 cursor-pointer items-center self-start hover:text-foreground max-md:min-h-11", control.focus, sheetType.aside, sheetInk[2])}>
      <span className="w-7 shrink-0"><Icon name="ChevronLeft" aria-hidden="true" className="size-4 max-md:size-[18px]" /></span>
      <span className="truncate">{children}</span>
    </button>
  );
}

/** The way back over what scrolls on a phone's page, so it stays in view, on a sheet's own edges: with bb's bar it is one head, over one hairline. `children` stands at its end. */
export function BackBar({ name, onBack, children }: { name: string | null; onBack: () => void; children: ReactNode }) {
  return (
    <nav aria-label="Back" className={cn("flex h-11 shrink-0 items-center justify-between gap-3 pr-4 pl-11 [&>:last-child:not(:first-child)]:-mr-1.5 [&>:last-child:not(:first-child)]:shrink-0 [&>:last-child:not(:first-child)]:pr-1.5", line.bottom, frame.letters, frame.phone)}>
      <BackRow onClick={onBack}>{name}</BackRow>
      {children}
    </nav>
  );
}
