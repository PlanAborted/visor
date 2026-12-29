// A read under way, where its result will stand.
import type { ReactNode } from "react";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import { useLateSign } from "./late";
import { ink } from "./tokens";

/** The spinner of a read that lasts. Until it shows it keeps its room, and data-waits tells the gallery that the page is not drawn yet. */
export function Loading() {
  if (useLateSign(true) !== "waiting") return <span data-waits aria-hidden="true" className="block size-3.5" />;
  return <Icon name="Spinner" aria-label="Loading" className={cn("size-3.5 animate-spin", ink[2])} />;
}

/** What says in words that a read is under way: it keeps its room, and shows once the read lasts. */
export function Late({ children }: { children: ReactNode }) {
  const quiet = useLateSign(true) !== "waiting";
  return <div data-waits={quiet ? "" : undefined} className={cn("contents", quiet && "invisible")}>{children}</div>;
}
