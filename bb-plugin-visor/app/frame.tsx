// The frames an artifact is read and decided in, built from the design system (app/ui): the pane's frame, its
// decision bar, the two questions of danger, and a read that failed.
import { useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import type { Read } from "./data";
import { agoAt } from "../read/time";
import { ShowBack } from "./ShowAction";
import { Button, ButtonBar, ConfirmHint, EmptyState, ink, Line, line, Markdown, NoteField, radius, space, surface, Text, tone, type, useAct } from "./ui";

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
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className={cn("min-h-0 flex-1 overflow-y-auto", space.pane, className)}>{children}</div>
    </div>
  );
}

/**
 * The decision on an artifact: a note, Send back, which carries it, and the one primary act, off while the note holds text.
 * `confirm` asks for a second press, for an act that leaves the laptop.
 */
/** The key of DecideBar's second act, so its press alone shows it under way. */
const ALSO_KEY = "also";

export function DecideBar({
  approveLabel,
  backLabel = "Send back",
  placeholder = "What to change",
  approveBlocked = null,
  confirm = null,
  armKey = "",
  also = null,
  showIn = null,
  onDecide,
}: {
  approveLabel: string;
  /** The press that sends it back with the note: Reply, on an answer. */
  backLabel?: string;
  placeholder?: string;
  /** Why the primary act is not available; shown in place of silence. */
  approveBlocked?: string | null;
  confirm?: string | null;
  /** What the confirm commits to beyond its text, such as the options picked: a change to it disarms the press. */
  armKey?: string;
  /** A second act beside the primary one, such as Build this on an answer: the line says what it does, and like the primary act it takes no note. */
  also?: { label: string; line: string; onPress: () => Promise<unknown> } | null;
  /** The thread a show is recorded for: Show then sends back with the note and the show, on the Mac. */
  showIn?: string | null;
  onDecide: (decision: "approve" | "send-back", note: string | null, showId?: string) => Promise<unknown>;
}) {
  const [note, setNote] = useState("");
  const press = useAct();
  const { pending, error } = press;
  const armed = press.armedOn();
  const trimmed = note.trim();
  // A note only ever goes back to the session: the primary act closes, lands or posts at once, and no session would read it.
  const blocked = trimmed === "" ? approveBlocked : `The note goes with ${backLabel}. Clear it to press ${also ? `${approveLabel} or ${also.label}` : approveLabel}.`;
  // A press armed on one confirm never commits another: a changed choice or confirm asks for its first press again.
  const armedOn = `${confirm ?? ""}\n${armKey}`;
  const [seenArm, setSeenArm] = useState(armedOn);
  if (seenArm !== armedOn) {
    setSeenArm(armedOn);
    if (armed) press.reset();
  }
  const decide = (decision: "approve" | "send-back") => {
    const take = () => onDecide(decision, trimmed === "" ? null : trimmed).then(() => setNote(""));
    if (decision === "approve" && confirm) press.confirm(take);
    else press.run(take);
  };
  // Nothing is said when nothing is wrong: the note's placeholder says what Send back needs. A two-press act's
  // line lies over the evidence just above the bar for the few seconds it is armed, so it takes no room at rest and
  // its first press moves nothing. An error, which stays, takes its own row instead of hiding the evidence.
  // It stays at the foot of its ask's card, on the card's ground, while the evidence above it scrolls: the decision is never a scroll away.
  return (
    <div className={cn("sticky -bottom-4 z-10 flex flex-col", space.foot, space.gap[2], space.pt[2], surface.boxSolid)}>
      {error ? <ConfirmHint armed={armed} text={confirm} error={error} /> : blocked ? <p className={cn(type.body, ink[2])}>{blocked}</p> : null}
      {!error && armed && confirm ? (
        <div className={cn("absolute inset-x-0 bottom-full", space.px[3], space.pt[2], surface.boxSolid)}>
          <ConfirmHint armed text={confirm} />
        </div>
      ) : null}
      {/* The note gets the full width and grows with what is typed: a send-back says what to change, in as many words as it takes. */}
      {also ? <p className={cn(type.body, ink[2])}>{also.line}</p> : null}
      <NoteField value={note} onChange={(event) => setNote(event.target.value)} placeholder={placeholder} aria-label="Note" />
      <ButtonBar>
        <Button disabled={pending || trimmed === ""} onClick={() => decide("send-back")}>
          {backLabel}
        </Button>
        {showIn ? (
          <ShowBack
            threadId={showIn}
            note={trimmed}
            clearNote={() => setNote("")}
            sendBack={(typed, showId) => onDecide("send-back", typed, showId)}
            disabled={pending}
          />
        ) : null}
        {also ? (
          <Button pending={press.pendingOn(ALSO_KEY)} disabled={pending || trimmed !== ""} onClick={() => press.run(also.onPress, { key: ALSO_KEY })}>
            {also.label}
          </Button>
        ) : null}
        <Button kind="primary" armed={armed} pending={press.pendingOn()} disabled={pending || blocked !== null} onClick={() => decide("approve")}>
          {approveLabel}
        </Button>
      </ButtonBar>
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
