// A usage window as a bar: what is used, in its tone; a needle where the time passed stands; and a hatched stretch to
// where the window ends at the pace so far. Used left of the needle is under the pace, right of it over.
import { cn } from "@/lib/utils";
import { fill, radius, sheetInk } from "./tokens";

export type UsageTone = "ok" | "warn" | "bad";

const WHOLE = 100;
const pct = (value: number) => `${Math.max(0, Math.min(WHOLE, value))}%`;

/** The hatch of the stretch the pace still takes: the third ink in thin stripes. */
const HATCH = "bg-[repeating-linear-gradient(135deg,currentColor_0_2px,transparent_2px_5px)] opacity-60";

export function UsageBar({ used, passed, paceEnd, tone, label }: { used: number; passed: number | null; paceEnd: number | null; tone: UsageTone; label: string }) {
  return (
    <div role="img" aria-label={label} className={cn("relative h-2.5", radius.dot, "bg-surface-raised")}>
      <span className={cn("absolute inset-y-0 left-0", radius.dot, fill[tone])} style={{ width: pct(used) }} />
      {paceEnd !== null && paceEnd > used ? (
        <span className={cn("absolute inset-y-0", radius.dot, HATCH, sheetInk[3])} style={{ left: pct(used), width: pct(Math.min(paceEnd, WHOLE) - used) }} />
      ) : null}
      {passed !== null ? <span className={cn("absolute -inset-y-1 w-0.5", radius.box, fill.ink)} style={{ left: pct(passed * WHOLE) }} /> : null}
    </div>
  );
}

/** The marks of the bar, for its legend: used, the time passed, where the pace ends. */
export function UsageMarks({ mark }: { mark: "used" | "passed" | "pace" }) {
  if (mark === "used") return <span aria-hidden="true" className={cn("inline-block size-2.5", radius.box, fill.ok)} />;
  if (mark === "passed") return <span aria-hidden="true" className={cn("inline-block h-3 w-0.5", fill.ink)} />;
  return <span aria-hidden="true" className={cn("inline-block h-2.5 w-3.5", radius.box, HATCH, sheetInk[3])} />;
}
