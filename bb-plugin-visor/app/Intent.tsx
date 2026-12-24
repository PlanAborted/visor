// The intent a pane opens on, and the interview that finds it: the ask of the moment, on its sheet (asks/answer.tsx),
// where the interview stands while none waits, and what it settled so far.
import { useId, useState, type ReactNode } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../server";
import type { Branch, Interview, Task, Ticket } from "../model";
import { ticketUrlOf } from "../read/tickets";
import { awaitsAgreement, checkingOf, currentOf, interviewCounts } from "../read/interview";
import { questionKey, UNDERSTANDING_KEY } from "../read/workflow";
import { useTaskClosed } from "./data";
import { askSheet } from "./asks";
import { ClosedLine } from "./frame";
import { ShowBack } from "./ShowAction";
import type { Ask } from "./Pane";
import { Chip, ink, Line, Lines, SendBox, Section, space, Text, TextLink, TicketKey, type } from "./ui";

function Part({ label, lines }: { label: string; lines: readonly string[] }) {
  if (lines.length === 0) return null;
  return (
    <Section label={label}>
      <Lines>
        {lines.map((line, index) => (
          <Line key={index}>{line}</Line>
        ))}
      </Lines>
    </Section>
  );
}

/** The parts of the intent as it was written back: how it is judged done, what is not wanted, who else it touches. */
export function Understanding({ interview }: { interview: Interview }) {
  const understanding = interview.understanding;
  if (!understanding) return null;
  return (
    <div className={cn("flex flex-col", space.gap[4])}>
      <Part label="Done when" lines={understanding.done} />
      <Part label="Not wanted" lines={understanding.notWanted} />
      <Part label="Also touches" lines={understanding.touches} />
    </div>
  );
}

/** Where the interview stands while no question waits on the user: what is answered, and how many come after. */
function Standing({ interview }: { interview: Interview }) {
  const { answered, ready, waiting } = interviewCounts(interview);
  const more = ready + waiting;
  const parts = [answered > 0 ? `${answered} answered` : null, more > 0 ? `${more} more to come` : null].filter(Boolean);
  if (parts.length === 0) return null;
  return <Text as="p" role="label" ink={2} className={type.mono}>{parts.join(" · ")}</Text>;
}

/**
 * One answered question, which the user can answer again: a quiet Change press beside its title opens a send box
 * under the answer, and a sent answer sends the questions that rest on it back to Claude.
 */
function Answered({ threadId, branch }: { threadId: string; branch: Branch }) {
  const rpc = useRpc<typeof rpcContract>();
  const [changing, setChanging] = useState(false);
  const field = useId();
  // A closed task's session takes no new answer: the answer stays to read, with no Change.
  const closed = useTaskClosed(threadId);
  const title = branch.title ?? branch.question;
  return (
    <li data-item={questionKey(branch.id)} className={cn("flex flex-col", space.gap[1])}>
      <div className={cn("flex items-center justify-between", space.gap[2])}>
        <Text role="label" ink={2} className="min-w-0 break-words">
          {title}
          {branch.answeredBy === "chief" ? <span className={cn("whitespace-nowrap", ink[3])}> · the chief's answer</span> : null}
        </Text>
        {closed ? null : (
          <TextLink aria-expanded={changing} aria-controls={field} aria-label={`Change ${title}`} onClick={() => setChanging(!changing)} className={cn("shrink-0", type.label, ink[2])}>
            {changing ? "Cancel" : "Change"}
          </TextLink>
        )}
      </div>
      <Text className="break-words">{branch.answer}</Text>
      {changing && !closed ? (
        <div id={field}><SendBox
          placeholder="Your new answer"
          label="Your new answer"
          send={(words) => rpc.call("intent_answer", { threadId, id: branch.id, words: words.trim() }).then(() => setChanging(false))}
          beside={(text, clear, square) => (
            <ShowBack
              threadId={threadId}
              note={text}
              clearNote={clear}
              sendBack={(words, showId) => rpc.call("intent_answer", { threadId, id: branch.id, words, showId }).then(() => setChanging(false))}
              disabled={false}
              square={square}
            />
          )}
        /></div>
      ) : null}
    </li>
  );
}

/** What the interview settled: each answer of the user's, which they can change, each fact with where it was read, and each question Claude dropped, with why. */
export function SettledList({ threadId, interview }: { threadId: string; interview: Interview }) {
  return (
    <ul className={cn("flex flex-col", space.gap[2])}>
      {interview.branches.map((branch) =>
        branch.state === "dropped" && branch.whose === "user" ? (
          <li key={branch.id} className={cn("flex flex-col", space.gap[1])}>
            <Text role="label" ink={2} className="line-through">{branch.title ?? branch.question}</Text>
            <Text>Dropped by Claude: {branch.answer}</Text>
          </li>
        ) : branch.state === "answered" ? (
          <Answered key={branch.id} threadId={threadId} branch={branch} />
        ) : branch.state === "settled" ? (
          <li key={branch.id} className={cn("flex flex-col", space.gap[1])}>
            <Text role="label" ink={2}>{branch.title ?? branch.question}</Text>
            <Text>
              {branch.answer}
              <Text role="label" ink={2} className={space.ml[2]}>from the code</Text>
            </Text>
          </li>
        ) : null,
      )}
    </ul>
  );
}

/** The ticket's criteria as Claude restated them, each over the ticket's own words it comes from. */
export function CriteriaList({ criteria, tickets }: { criteria: Interview["criteria"]; tickets: readonly Ticket[] }) {
  return (
    <ul className={cn("flex flex-col", space.gap[2])}>
      {criteria.map((criterion, index) => (
        <li key={index} className={cn("flex flex-col", space.gap[1])}>
          <Text>{criterion.line}</Text>
          <Text role="label" ink={2} className="[overflow-wrap:anywhere]">
            <Chip><TicketKey ticketKey={criterion.key} url={ticketUrlOf(tickets, criterion.key)} dense /></Chip> “{criterion.quote}”
          </Text>
        </li>
      ))}
    </ul>
  );
}

/** A task's intent in the pane's frame: the user's ask of the moment, and where the interview stands. The goal is the task's list's. */
export interface IntentParts {
  /** The question the user answers now, or the intent written back for their yes; null when neither waits. */
  ask: Ask | null;
  /** The interview's standing, a dropped question, what comes next. */
  status: ReactNode;
}

/** The question dropped from under the user: the one last on screen, once Claude drops it. */
function useDropped(interview: Interview | null, current: Branch | null): Branch | null {
  const [seen, setSeen] = useState<string | null>(null);
  const [dropped, setDropped] = useState<Branch | null>(null);
  if (interview && (current?.id ?? null) !== seen) {
    const gone = interview.branches.find((branch) => branch.id === seen);
    setDropped(gone?.state === "dropped" ? gone : null);
    setSeen(current?.id ?? null);
  }
  return dropped;
}

/** Where the interview stands while no question waits, and a dropped question. A waiting question carries its own count. What Claude does is the task's list's. */
function IntentStatus({
  interview,
  current,
  dropped,
}: {
  interview: Interview;
  current: Branch | null;
  dropped: Branch | null;
}) {
  const anyOpen = interview.branches.some((branch) => branch.state === "open");
  const checking = current === null ? (checkingOf(interview)[0] ?? null) : null;
  return (
    <>
      {anyOpen && current === null ? <Standing interview={interview} /> : null}
      {checking ? (
        <p className={cn("flex items-center", space.gap[2], type.body, ink[3])}>
          <Icon name="Spinner" aria-hidden="true" className="size-3.5 animate-spin" />
          Next: {checking.plain ?? checking.question} Claude checks it against your last answer first.
        </p>
      ) : null}
      {dropped && dropped.id !== current?.id ? (
        <Text as="p" role="label" ink={2}>
          Claude dropped "{dropped.title ?? dropped.question}": {dropped.answer}
        </Text>
      ) : null}
    </>
  );
}

/**
 * The intent of a task, for the top of its pane: the question the user answers now as their ask, then the intent
 * written back, which their yes agrees. A question can open again while the session plans or
 * builds. What the interview settled is the Intent tab's Questions and answers (sections.ts).
 */
export function useIntent(task: Task | null | undefined, threadId: string): IntentParts {
  const interview = task?.interview ?? null;
  const current = currentOf(interview);
  const dropped = useDropped(interview, current);
  const closed = useTaskClosed(threadId);
  if (!task || !interview || interview.branches.length === 0) return { ask: null, status: null };
  const toAgree = awaitsAgreement(interview);
  // A closed task's session takes no answer and no agreement: the intent stays to read, and one line says why nothing is asked.
  if (closed && (toAgree || current)) {
    return {
      ask: null,
      status: (
        <>
          <ClosedLine />
          {/* The open question stays to read, as the item of its row in the task's list. */}
          {current && !toAgree ? (
            <div data-item={questionKey(current.id)}>
              <Text as="p" role="label" ink={2}>Left open: {current.plain ?? current.question}</Text>
            </div>
          ) : null}
          <IntentStatus interview={interview} current={current} dropped={dropped} />
        </>
      ),
    };
  }
  const waits = toAgree ? { key: `agree-${interview.statedAt}`, item: UNDERSTANDING_KEY } : current ? { key: current.id, item: questionKey(current.id) } : null;
  return {
    ask: waits && { ...waits, sheet: askSheet("answer", threadId, task) },
    status: <IntentStatus interview={interview} current={current} dropped={dropped} />,
  };
}
