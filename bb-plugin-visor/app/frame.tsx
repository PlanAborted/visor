// What a view draws around what it read, built from the design system (app/ui): a read under way or failed, a diagram,
// how long ago, and a pane with nothing in it.
import { useContext, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useMinute, useStands, type Read } from "./data";
import { NO_ANSWER_YET, RECONNECTING, reconnectingSaid } from "../read/blind";
import { agoAt } from "../read/time";
import { AsOf, Button, Cause, EmptyState, ink, line, Loading, Markdown, OnSheet, radius, sheetInk, sheetType, space, surface, Text, tone, type, useArming, useCause, useLateSign } from "./ui";

export function Diagram({ source }: { source: string }) {
  return (
    <div className={cn("overflow-hidden", space.mt[1], space.px[2], radius.box, line.all, surface.box)}>
      <Markdown content={`\`\`\`mermaid\n${source}\n\`\`\``} />
    </div>
  );
}

export function Reading<T>({ read, what, children }: { read: Read<T>; what: string; children: (data: T) => ReactNode }) {
  // Held here too: a sign that showed stays its while, also when the read lands right after it.
  const sign = useLateSign(read.at === "loading");
  if (sign !== "ready" || read.at === "loading") return <Loading />;
  if (read.at === "failed") return <ReadFailed what={what} why={read.why} onRetry={read.retry} />;
  return <>{children(read.data)}</>;
}

/** How long Read again says that it reads: long enough to be seen. */
const TAKEN_MS = 500;

/**
 * A read that failed, with its reason in full and the press that reads again: never drawn as an empty list.
 * The reason is text, not a hover title, as a phone shows no hover. A sheet says one reason once (ui/cause.ts), so
 * `onRetry` is the same function each time one read is drawn. `again`: what a later place of the same part says, where
 * its press stands above already.
 */
export function ReadFailed({ what, said = `${what} did not load.`, why, onRetry, again = null, className }: { what: string; /** What the reader sees meanwhile, where something read before still stands. */ said?: string; why: string; onRetry: () => void; again?: string | null; className?: string }) {
  const onSheet = useContext(OnSheet);
  // The window's shared reads say nothing while they run again: the press shows that it was taken.
  const [taken, setTaken] = useArming(false, TAKEN_MS);
  const [cause, at] = useCause<HTMLDivElement>(said, onRetry, why);
  if (cause === Cause.said && again) return <div ref={at} className={cn("[overflow-wrap:anywhere]", sheetType.aside, sheetInk[2])}>{again}</div>;
  return (
    <div ref={at} role="alert" className={cn("flex items-start", space.gap[2], space.row, radius.box, line.bad, onSheet ? sheetType.aside : type.body, tone.bad, className)}>
      <span className="flex min-w-0 flex-1 flex-col">
        <span>{cause === Cause.whole ? said : `${said.replace(/\.$/, "")}, for the same reason.`}</span>
        {cause === Cause.whole ? <span className={cn("break-words", ink[2])}>{why}</span> : null}
      </span>
      <Button kind="quiet" className="shrink-0" pending={taken} disabled={taken} onClick={() => { setTaken(true); onRetry(); }}>
        Read again
      </Button>
    </div>
  );
}

export function FirstRead({ what, failed, onRetry, className }: { what: string; failed: string | null; onRetry: () => void; className?: string }) {
  const { stands, retry } = useStands();
  const quiet = useLateSign(failed === null && stands.at === "known") === "quiet";
  if (failed !== null) return <ReadFailed what={what} why={failed} onRetry={onRetry} className={className} />;
  if (stands.at === "lost") return <ReadFailed what={what} why={stands.why ?? NO_ANSWER_YET} onRetry={retry} className={className} />;
  // The words keep their room until they show, and data-waits tells the gallery that the page is not drawn yet.
  return (
    <div data-waits={quiet ? "" : undefined} className={quiet ? "invisible" : undefined}>
      <Text as="p" role="label" ink={3} className={className}>{stands.at === "reconnecting" ? RECONNECTING : `Reading ${what.charAt(0).toLowerCase()}${what.slice(1)}…`}</Text>
    </div>
  );
}

/** Gives a page the quiet line it says while bb reconnects; its sheet or its list has the place for it. */
export function WithAsOf({ children }: { children: ReactNode }) {
  const { stands } = useStands();
  const now = useMinute();
  return <AsOf.Provider value={stands.at === "reconnecting" ? reconnectingSaid(stands.asOf, now) : null}>{children}</AsOf.Provider>;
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
