// The frames an artifact is read and decided in, built from the design system (app/ui): the pane's frame,
// the two questions of danger, and a read that failed.
import { useContext, type ReactNode } from "react";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import type { Read } from "./data";
import { agoAt } from "../read/time";
import { Button, EmptyState, frame, ink, Line, line, Markdown, OnSheet, radius, space, surface, Text, tone, type } from "./ui";

export function Diagram({ source }: { source: string }) {
  return (
    <div className={cn("overflow-hidden", space.mt[1], space.px[2], radius.box, line.all, surface.box)}>
      <Markdown content={`\`\`\`mermaid\n${source}\n\`\`\``} />
    </div>
  );
}

/** Whether a revert undoes it, and who a mistake reaches: the two questions of danger. */
export function Danger({
  reversible,
  undo,
  reach,
}: {
  reversible: boolean;
  undo: string;
  reach: string;
}) {
  return (
    <>
      <Line
        mark={
          reversible ? (
            <Icon name="RotateCcw" aria-hidden="true" className={cn("size-3.5", tone.ok)} />
          ) : (
            <Icon name="AlertTriangle" aria-hidden="true" className={cn("size-3.5", tone.warn)} />
          )
        }
      >
        <span className={cn("font-medium", ink[1])}>
          {reversible ? "A revert undoes it. " : "A revert does not undo all of it. "}
        </span>
        {undo}
      </Line>
      <Line mark={<Icon name="Target" aria-hidden="true" className={cn("size-3.5", ink[3])} />}>
        <span className={ink[2]}>Reaches: </span>
        {reach}
      </Line>
    </>
  );
}

/**
 * A task's pane, as its tab and the chief's pane draw it: its body scrolling, with no bar of the task's, as the task's
 * list says where it stands. The decision is the pane's last numbered ask.
 */
export function PaneFrame({ className, children }: { className?: string; children: ReactNode }) {
  // In a fold of a sheet the pane is as tall as what it holds, and the sheet scrolls.
  const inFold = useContext(OnSheet);
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className={cn("min-h-0 flex-1 overflow-y-auto", !inFold && frame.around, space.pane, className)}>{children}</div>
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
  return (
    <div role="alert" className={cn("flex items-start", space.gap[2], space.row, radius.box, line.bad, type.body, tone.bad, className)}>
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


/** How long ago, in the fewest characters (20m, 3h, 12d), for a line that keeps its room for words. */
export function agoShort(at: number): string {
  return ago(at).replace(/ (min|h|d)$/, (_, unit: string) => unit.charAt(0));
}

export function EmptyPane({ children }: { children: ReactNode }) {
  return <EmptyState className={space.pane}>{children}</EmptyState>;
}

/** The quiet line drawn in place of what a closed task refuses: bb sends nothing to an archived thread. */
export function ClosedLine({ className }: { className?: string }) {
  return <Text as="p" role="label" ink={2} className={className}>This task is closed. Unarchive the thread to open it again.</Text>;
}
