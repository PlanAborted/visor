// What more than one kind of ask draws on its sheet: the field for the user's own words, the facts a question rests on,
// and the question as Claude wrote it.
import { useContext, useId, useState, type ReactNode } from "react";
import { experimental_useSidebarThreads as useSidebarThreads } from "@get-bb/plugin-sdk/app";
import { cn } from "@/lib/utils";
import { count, type DecisionRecord, type Task } from "../../model";
import { askedSaid } from "../../read/decided";
import { DECIDER } from "../../read/decider";
import type { Rest } from "../../read/grounding";
import { replacedBy } from "../../read/stands";
import { plainWords } from "../../read/spoken";
import { whenSaid } from "../../read/time";
import { useMinute, useOpenDecided, useRecords } from "../data";
import { ago } from "../frame";
import { titleKeysOf } from "../../read/tickets";
import { SourceProof } from "../Grounding";
import { RowSelector } from "../panel";
import { ClaimRow, Claims, Late, NoteField, NotRead, SheetLink, SheetPart, space, useHeldSign, Written, type FoldPart, type Loud } from "../ui";

/**
 * The quiet line a sheet opens with: the kind of ask, since when, then what the kind adds. `since` is when a question was
 * asked, or for an artifact when its task began to wait on the user, which an earlier ask can have started. A null part
 * draws nothing. The time is counted again each minute.
 */
export function useQuietLine(kind: string, since: number | null, ...rest: (ReactNode | Loud)[]): (ReactNode | Loud)[] {
  useMinute();
  return [kind, since === null ? null : ago(since), ...rest].filter((part) => part !== null);
}

/** What a revert does not undo, with its warning mark, as bright as the question. */
export const warned = (loud = "Cannot be undone"): Loud => ({ loud, sign: "lock" });
/** What takes the act back, in quiet words. */
export const undone = (loud: string): Loud => ({ loud });
export const othersSee = (many = false): Loud => ({ loud: `Others see ${many ? "them" : "it"} at once`, sign: "seen" });

/** The field of own words that a press elsewhere on the sheet opens. `pressed`: the press opened it, so it takes the focus. */
export interface WordsField {
  id: string;
  open: boolean;
  pressed: boolean;
  toggle: () => void;
  shut: () => void;
}

export function useWordsField(hasDraft: boolean): WordsField {
  const id = useId();
  const [shown, setShown] = useState<"shut" | "kept" | "pressed">(hasDraft ? "kept" : "shut");
  const open = shown !== "shut";
  return { id, open, pressed: shown === "pressed", toggle: () => setShown(open ? "shut" : "pressed"), shut: () => setShown("shut") };
}

/** The field for the user's own words, with what stands beside it (Show, on the Mac). Command and Enter sends. */
export function OwnWords({ field, value, onChange, onSend, placeholder, label, disabled, beside }: {
  field?: Pick<WordsField, "id" | "pressed">;
  value: string;
  onChange: (text: string) => void;
  onSend: () => void;
  placeholder: string;
  label: string;
  disabled: boolean;
  beside: ReactNode;
}) {
  return (
    <div id={field?.id} className={cn("flex items-start", space.gap[2])}>
      <NoteField
        autoFocus={field?.pressed}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) onSend();
        }}
        placeholder={placeholder}
        aria-label={label}
        disabled={disabled}
      />
      {beside}
    </div>
  );
}

/**
 * The earlier decision the user must know of to answer a question, read from the decision record: what was asked, what
 * was chosen, and who settled it, when and on which task. Nothing when the question names none.
 */
export function EarlierDecision({ id }: { id: string | null }) {
  return id === null ? null : <NamedDecision id={id} />;
}

function NamedDecision({ id }: { id: string }) {
  const now = useMinute();
  const openOf = useOpenDecided();
  const { records, failed } = useRecords();
  const record = records?.find((each) => each.id === id);
  const reading = useHeldSign(records === null && failed === null);
  return (
    <SheetPart label="Decided before">
      {/* The room of the shortest one, so what stands under it hardly moves as it lands. */}
      {reading ? <Late><Claims><ClaimRow mark={<></>} claim="Reading it…" proof={<>&nbsp;</>} /></Claims></Late> : <Claims>
        {record ? <DecidedRow record={record} replaced={replacedBy(record, records ?? [])} open={openOf(record)} now={now} /> : <ClaimRow state="unchecked" claim={failed ? <NotRead said="The earlier decision could not be read" why={failed} /> : "Claude named an earlier decision that the record does not hold."} />}
      </Claims>}
    </SheetPart>
  );
}

/** What took an earlier decision's place, in the words of that answer. Nothing while it stands. */
export function ReplacedBy({ by }: { by: DecisionRecord | null }) {
  return by === null ? null : <p>Replaced since: {plainWords(`${askedSaid(by)} ${by.choice}`)}</p>;
}

function DecidedRow({ record, replaced, open, now }: { record: DecisionRecord; replaced: DecisionRecord | null; open: (() => void) | null; now: number }) {
  const task = titleKeysOf(record.task, record.keys).rest || record.keys.join(", ") || (open ? "its task" : "");
  // An answer that picks no option is kept as the choice and as the note, both the same words.
  const inOwnWords = record.note === record.choice;
  return (
    <ClaimRow
      state="known"
      claim={<>{plainWords(askedSaid(record))} {inOwnWords ? `“${record.choice}”` : <b>{plainWords(record.choice)}</b>}</>}
      proof={
        <>
          <p>
            {DECIDER[record.by]} settled it {whenSaid(record.at, now)}{task ? <>, in {open ? <SheetLink onClick={open}>{task}</SheetLink> : task}</> : null}.
          </p>
          {record.note && !inOwnWords ? <p>“{record.note}”</p> : null}
          {record.overruled ? <p>You took it back since.</p> : null}
          <ReplacedBy by={replaced} />
        </>
      }
    />
  );
}

export function restsPart(threadId: string, rests: readonly Rest[]): FoldPart | null {
  if (rests.length === 0) return null;
  return {
    title: "What Claude read",
    holds: count(rests.length, "fact"),
    body: (
      <Claims>
        {rests.map((each) => (
          <ClaimRow key={each.id} state="known" claim={each.claim} proof={<SourceProof threadId={threadId} claim={each.claim} sources={each.sources} />} />
        ))}
      </Claims>
    ),
  };
}

export function wordForWord(title: string, text: string): FoldPart {
  return { title, body: <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{text}</p> };
}

export const asClaudeAsked = (question: string): FoldPart => ({ title: "The question in Claude's exact words", body: <Written>{question}</Written> });

/** The task's title without its keys; null while bb has not given it. */
export function useTitle(threadId: string, task: Task): string | null {
  const { threads } = useSidebarThreads({ experimental_lifecycles: ["active", "archived"] });
  const named = threads.find((each) => each.id === threadId)?.displayTitle ?? null;
  const [last, setLast] = useState(named);
  if (named !== null && named !== last) setLast(named);
  // bb's list lacks a thread for a moment as it closes: what is on view keeps its name.
  const title = named ?? last;
  return title ? titleKeysOf(title, task.keys).rest : null;
}

/** The work by the words its report gives it, "the double booking fix", or by the task's own title. */
export function useWorkName(threadId: string, task: Task): string {
  const title = useTitle(threadId, task);
  return task.built?.body.names?.replace(/[.?]$/, "") ?? (title ? `“${title}”` : "this work");
}

/** Whether the row selected in the task's list is one of a part's own: the part then opens, so the sheet can show it. */
export function useHoldsRow(): (keys: readonly string[]) => boolean {
  const selected = useContext(RowSelector)?.selected ?? null;
  return (keys) => selected !== null && keys.includes(selected);
}
