// What a view draws around what it read, built from the design system (app/ui): a read under way or failed, a diagram,
// how long ago, and a pane with nothing in it.
import { useContext, type ReactNode } from "react";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import type { Read } from "./data";
import { agoAt } from "../read/time";
import { Button, EmptyState, ink, line, Markdown, OnSheet, radius, sheetType, space, surface, Text, tone, type } from "./ui";

export function Diagram({ source }: { source: string }) {
  return (
    <div className={cn("overflow-hidden", space.mt[1], space.px[2], radius.box, line.all, surface.box)}>
      <Markdown content={`\`\`\`mermaid\n${source}\n\`\`\``} />
    </div>
  );
}

/** A read as a pane draws it: a spinner while it is under way, ReadFailed with its retry, then what it read. */
export function Reading<T>({ read, what, children }: { read: Read<T>; what: string; children: (data: T) => ReactNode }) {
  if (read.at === "loading") return <Icon name="Spinner" aria-label="Loading" className={cn("size-3.5 animate-spin", ink[2])} />;
  if (read.at === "failed") return <ReadFailed what={what} why={read.why} onRetry={read.retry} />;
  return <>{children(read.data)}</>;
}

/**
 * A read that failed, with its reason in full and the press that reads again: never drawn as an empty list.
 * The reason is text, not a hover title, as a phone shows no hover.
 */
export function ReadFailed({ what, why, onRetry, className }: { what: string; why: string; onRetry: () => void; className?: string }) {
  const onSheet = useContext(OnSheet);
  return (
    <div role="alert" className={cn("flex items-start", space.gap[2], space.row, radius.box, line.bad, onSheet ? sheetType.aside : type.body, tone.bad, className)}>
      <span className="flex min-w-0 flex-1 flex-col">
        <span>{what} did not load.</span>
        <span className={cn("break-words", ink[2])}>{why}</span>
      </span>
      <Button kind="quiet" className="shrink-0" onClick={onRetry}>
        Read again
      </Button>
    </div>
  );
}

/** How long ago, in the largest whole unit: 4 min, 3 h, 2 d. */
export const ago = (at: number): string => agoAt(at, Date.now());


export function EmptyPane({ children }: { children: ReactNode }) {
  return <EmptyState className={space.pane}>{children}</EmptyState>;
}

/** The quiet line drawn in place of what a closed task refuses: bb sends nothing to an archived thread. */
export function ClosedLine({ className }: { className?: string }) {
  return <Text as="p" role="label" ink={2} className={className}>This task is closed. Unarchive the thread to open it again.</Text>;
}
