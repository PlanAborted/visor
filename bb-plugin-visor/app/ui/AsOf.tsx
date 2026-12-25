// The quiet line of a view whose words are not known to stand now: what is shown stays as it was, and one line at the foot
// of what scrolls says since when. It takes no room, so nothing moves as it comes and goes.
import { createContext, useContext } from "react";
import { cn } from "@/lib/utils";
import { frame, sheetInk, sheetType } from "./tokens";

/** What the line says; null while what is shown is known. */
export const AsOf = createContext<string | null>(null);

/** The ground the line stands on, with its words on the edge of the words over it. */
const ON = {
  list: "bg-sidebar px-4",
  sheet: cn(frame.sheet, "pr-8 pl-[60px] max-md:pr-4 max-md:pl-11"),
  page: "bg-background pr-4 pl-11",
  pane: cn("bg-sidebar px-4", frame.phone),
} as const;

/** The line's place, after the box that scrolls. */
export function AsOfLine({ on }: { on: keyof typeof ON }) {
  const said = useContext(AsOf);
  return (
    <div data-as-of role="status" className="relative z-10 h-0 shrink-0">
      {said === null ? null : <p className={cn("absolute inset-x-0 bottom-0 truncate py-1.5", frame.letters, sheetType.small, sheetInk[2], ON[on])}>{said}</p>}
    </div>
  );
}
