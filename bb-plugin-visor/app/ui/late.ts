// The late sign: a wait says that it runs only once it lasts, so a short one flashes nothing.
import { useEffect, useState } from "react";

/** How long a wait lasts before it says so, and how long the sign then stays (docs/research/ui-redesign/craft.md). DIM_LATE (components/ui/motion.ts) waits as long. */
const SHOWS_AFTER_MS = 300;
const STAYS_MS = 300;

/** quiet: it waits and says nothing yet. waiting: the sign shows. ready: nothing waits. */
export type LateSign = "quiet" | "waiting" | "ready";

/** Whether a wait says so. A sign that shows stays its while, also when the wait ends right after it came. */
export function useLateSign(waits: boolean): LateSign {
  const [sign, setSign] = useState<"hidden" | "new" | "seen">("hidden");
  useEffect(() => {
    if (!waits || sign !== "hidden") return;
    const timer = setTimeout(() => setSign("new"), SHOWS_AFTER_MS);
    return () => clearTimeout(timer);
  }, [waits, sign]);
  useEffect(() => {
    if (sign !== "new") return;
    const timer = setTimeout(() => setSign("seen"), STAYS_MS);
    return () => clearTimeout(timer);
  }, [sign]);
  if (sign === "seen" && !waits) setSign("hidden");
  else if (sign !== "hidden") return "waiting";
  return waits ? "quiet" : "ready";
}

/** Whether a view still draws its sign of a read in place of what it read. The view asks and not the sign, which leaves with the last read and could not stay its while. */
export const useHeldSign = (waits: boolean): boolean => useLateSign(waits) !== "ready";
