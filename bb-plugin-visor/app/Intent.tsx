// The intent a pane opens on, and the interview that finds it. The user
// answers one question after the other here, and the pane moves on at once:
// the answer is recorded when the user presses Answer, and the session hears of it and
// keeps the rest of the tree right behind them. A question it rewrites while
// the user reads it is marked, one it drops says why, and a draft of an
// answer stays on this device until it is sent.
import { useMemo, useState, type ReactNode } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../server";
import type { Branch, Grounding, Interview, Task, Ticket } from "../model";
import { ticketUrlOf } from "../read/tickets";
import { awaitsAgreement, checkingOf, currentOf, interviewCounts, restsOn } from "../read/interview";
import { agreeInput, answerWords } from "../read/presses";
import { questionKey, UNDERSTANDING_KEY } from "../read/workflow";
import { useSay, useTaskClosed } from "./data";
import { ClosedLine } from "./frame";
import { ShowBack, useShowSend } from "./ShowAction";
import { GroundedOn, picturedOf, SourceLines, SourcePicture } from "./Grounding";
import type { Ask } from "./Pane";
import { Button, ButtonBar, Chip, Choice, Disclosure, Failed, ink, Line, Lines, NoteField, reasonOf, SendBox, Section, space, Text, TextLink, TicketKey, tone, type, useArming } from "./ui";

/** The ask in the user's own words, as body text: its line breaks and paragraphs kept. */
export function AskWords({ className, children }: { className?: string; children: ReactNode }) {
  return <Text as="p" className={cn("whitespace-pre-wrap [overflow-wrap:anywhere]", className)}>{children}</Text>;
}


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

/** A draft of the user's answer, kept on this device until it is sent: they can leave and come back to it. */
function useDraft(key: string): [string, (text: string) => void] {
  const [text, setText] = useState(() => window.localStorage.getItem(key) ?? "");
  return [
    text,
    (next) => {
      setText(next);
      if (next === "") window.localStorage.removeItem(key);
      else window.localStorage.setItem(key, next);
    },
  ];
}

/** Where the user answers: their own words, or one press that says yes. What a send does is the caller's. */
function AnswerBox({
  draftKey,
  yes,
  yesOff = false,
  placeholder,
  onYes,
  onSend,
  show = null,
}: {
  draftKey: string;
  /** The press that says yes. */
  yes: string;
  /** The yes press is off: the yes is on its way. */
  yesOff?: boolean;
  placeholder: string;
  onYes: () => void;
  /** Settles once the words are kept; a refusal leaves the draft, so the user loses nothing. */
  onSend: (words: string) => Promise<unknown>;
  /** Show beside Send: the thread a show is recorded for, and how it sends the words typed with it. */
  show?: { threadId: string; send: (words: string | null, showId: string) => Promise<unknown> } | null;
}) {
  const [draft, setDraft] = useDraft(draftKey);
  const send = () => {
    if (draft.trim() === "") return;
    onSend(draft.trim()).then(
      () => setDraft(""),
      () => undefined,
    );
  };
  return (
    <div className={cn("flex flex-col", space.gap[2])}>
      <NoteField
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) send();
        }}
        placeholder={placeholder}
        aria-label="Your answer"
      />
      <ButtonBar>
        <Button disabled={yesOff || draft.trim() !== ""} onClick={onYes}>
          {yes}
        </Button>
        {show ? <ShowBack threadId={show.threadId} note={draft.trim()} clearNote={() => setDraft("")} sendBack={show.send} disabled={false} /> : null}
        <Button kind="primary" disabled={draft.trim() === ""} onClick={send}>
          Send
        </Button>
      </ButtonBar>
    </div>
  );
}

/** One answer the user can pick: what it reads, what it changes, its pictures, and the words it sends (null: a yes to the take). */
interface AnswerPick {
  label: string;
  effect?: string;
  below?: ReactNode;
  answer: string;
  words: string | null;
}

/**
 * Where the user answers a question: a press picks one of its answers (Claude's take marked), the field under it takes
 * details or, with nothing picked, their own answer, and Answer sends them (read/presses.ts's answerWords). Nothing
 * goes on a press alone. The pick is kept by its answer's text beside the draft: a question that comes back after a
 * refusal shows both again, and a rewrite that drops the answer drops the pick.
 */
function AnswerForm({
  draftKey,
  picks,
  onAnswer,
  showIn = null,
}: {
  draftKey: string;
  picks: readonly AnswerPick[];
  onAnswer: (words: string | null, showId?: string) => Promise<unknown>;
  /** The thread a show is recorded for: Show then answers with the pick, the details and the show. */
  showIn?: string | null;
}) {
  const [draft, setDraft] = useDraft(draftKey);
  const [pickedText, setPickedText] = useDraft(`${draftKey}.pick`);
  const picked = picks.findIndex((pick) => pick.answer === pickedText);
  const take = picks.findIndex((pick) => pick.words === null);
  const sent = answerWords(picked >= 0 ? picks[picked]! : null, draft);
  const send = () => {
    if (!sent) return;
    // The pane's status says why an answer was refused; the pick and the draft stay for another try.
    onAnswer(sent.words).then(
      () => {
        setDraft("");
        setPickedText("");
      },
      () => undefined,
    );
  };
  return (
    <div className={cn("flex flex-col", space.gap[2])}>
      <Choice
        label="Your answer"
        options={picks}
        recommended={take >= 0 ? take : null}
        recommendedLabel="Claude's take"
        choice={picked}
        locked={false}
        onChoose={(index) => setPickedText(index === picked ? "" : picks[index]!.answer)}
      />
      <NoteField
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) send();
        }}
        placeholder={picked >= 0 ? "Details, if you want to add any" : "Or your own answer"}
        aria-label={picked >= 0 ? "Details" : "Your answer"}
      />
      <ButtonBar>
        <Button kind="primary" disabled={!sent} onClick={send}>
          Answer
        </Button>
        {showIn ? (
          <ShowBack
            threadId={showIn}
            note={sent?.words ?? (picked >= 0 ? picks[picked]!.answer : "")}
            clearNote={() => {
              setDraft("");
              setPickedText("");
            }}
            sendBack={(words, showId) => onAnswer(words, showId)}
            disabled={false}
          />
        ) : null}
      </ButtonBar>
    </div>
  );
}

/**
 * Under the question the user answers now: Claude's take, its answers to pick (or the take as the one pick), the
 * field for details or the user's own words, Answer, the pictures it rests on, and one fold with Claude's own wording,
 * why it asks, and what else it rests on.
 */
function Question({
  threadId,
  interview,
  branch,
  grounding,
  updated,
  onAnswer,
}: {
  threadId: string;
  interview: Interview;
  branch: Branch;
  grounding: Grounding | null;
  updated: boolean;
  onAnswer: (words: string | null, showId?: string) => Promise<unknown>;
}) {
  const rests = restsOn(interview, branch);
  const rows = Array.isArray(branch.changes) ? branch.changes : null;
  // Claude's take is always one pick: a row of the answers, or a pick of its own after them when no row is the take.
  const picks: AnswerPick[] = (rows ?? []).map((row) => ({
    label: row.answer,
    effect: row.effect,
    below: picturedOf(grounding, row.rests).map((source) => <SourcePicture key={source.id} threadId={threadId} source={source} />),
    answer: row.answer,
    words: row.isTake ? null : row.answer,
  }));
  if (!picks.some((pick) => pick.words === null)) picks.push({ label: "Yes, take it", answer: branch.take, words: null });
  // The pictures the question rests on that no answer shows draw open under it, on their source lines; the fold
  // leaves those out, and draws each answer's picture source on its line alone.
  const byAnswer = [...new Set(rows?.flatMap((row) => row.rests) ?? [])];
  const loose = picturedOf(grounding, branch.rests.filter((id) => !byAnswer.includes(id)));
  return (
    <div className={cn("flex flex-col", space.gap[4])}>
      {updated ? <p className={cn(type.label, tone.warn)}>Claude updated this question while you read it.</p> : null}
      <Section label="Claude's take">
        <Text as="p">{branch.take}</Text>
      </Section>
      {/* The draft is the question's: a reworded question keeps it. */}
      <AnswerForm key={branch.id} draftKey={`work.answer.${threadId}.${branch.id}`} picks={picks} onAnswer={onAnswer} showIn={threadId} />
      {typeof branch.changes === "string" ? (
        <Section label="What your answer changes">
          <Text as="p">{branch.changes}</Text>
        </Section>
      ) : null}
      {loose.length > 0 ? (
        <Section label="What it shows">
          <SourceLines threadId={threadId} sources={loose} />
        </Section>
      ) : null}
      <Disclosure label={<Text role="label" ink={2}>Why, and what Claude read</Text>}>
        <div className={cn("flex flex-col", space.gap[3], space.pt[2])}>
          {/* The plain line heads the ask; the question as Claude wrote it is here, for the user who wants its exact terms. */}
          {branch.plain ? (
            <Section label="Claude's wording">
              <Text as="p">{branch.question}</Text>
            </Section>
          ) : null}
          {branch.why ? (
            <Section label="Why Claude asks">
              <Text as="p">{branch.why}</Text>
            </Section>
          ) : null}
          <GroundedOn threadId={threadId} grounding={grounding} rests={branch.rests} drawn={loose.map((source) => source.id)} pictured={byAnswer} />
          {rests.length > 0 ? (
            <Section label="What bears on it">
              <Lines>
                {rests.map((each) => (
                  <Line key={each.id}>
                    <span className={ink[2]}>{each.state === "answered" ? (each.answeredBy === "chief" ? "The chief said: " : "You said: ") : "Claude found: "}</span>
                    {each.answer}
                  </Line>
                ))}
              </Lines>
            </Section>
          ) : null}
        </div>
      </Disclosure>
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
          <TextLink aria-expanded={changing} aria-label={`Change ${title}`} onClick={() => setChanging(!changing)} className={cn("shrink-0", type.label, ink[2])}>
            {changing ? "Cancel" : "Change"}
          </TextLink>
        )}
      </div>
      <Text className="break-words">{branch.answer}</Text>
      {changing && !closed ? (
        <SendBox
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
        />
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

/** An answer pressed in the pane: the words, or null for the take, and when it was pressed. */
type Pressed = Readonly<Record<string, { words: string | null; at: number }>>;

/**
 * Whether a pressed answer still waits on the record: the branch is open and
 * was not written again after the press. Once the record shows the answer, or
 * the question asked again, the press is done.
 */
const stillPending = (interview: Interview, id: string, press: { at: number }) =>
  interview.branches.some((branch) => branch.id === id && branch.state === "open" && branch.at <= press.at);

/** The record with the user's answers it does not hold yet: what they pressed shows at once. */
function withPending(interview: Interview, pending: Pressed): Interview {
  return {
    ...interview,
    branches: interview.branches.map((branch) => {
      const press = pending[branch.id];
      return press && stillPending(interview, branch.id, press)
        ? { ...branch, state: "answered" as const, answer: press.words ?? branch.take, settledAt: press.at }
        : branch;
    }),
  };
}

/** A task's intent in the pane's frame: the user's ask of the moment, and where the interview stands. The goal is the task's list's. */
export interface IntentParts {
  /** The question the user answers now, or the intent written back for their yes; null when neither waits. */
  ask: Ask | null;
  /** The interview's standing, a dropped question, what comes next, an error. */
  status: ReactNode;
}

/**
 * The interview with the answers the user pressed and the record does not hold yet: the pane moves on before the
 * record catches up, and a reading of the record older than the press never shows the question again. answer
 * records a press; a refusal takes it back and says why through onError.
 */
function usePressedAnswers(recorded: Interview | null, threadId: string, onError: (reason: string | null) => void) {
  const rpc = useRpc<typeof rpcContract>();
  const [pending, setPending] = useState<Pressed>({});
  const done = recorded ? Object.keys(pending).filter((id) => !stillPending(recorded, id, pending[id] as { at: number })) : [];
  if (done.length > 0) setPending((held) => Object.fromEntries(Object.entries(held).filter(([id]) => !done.includes(id))));
  const interview = useMemo(() => (recorded ? withPending(recorded, pending) : null), [recorded, pending]);
  const answer = (id: string, words: string | null, showId?: string) => {
    onError(null);
    setPending((held) => ({ ...held, [id]: { words, at: Date.now() } }));
    // The press is done once the record shows it; a refusal takes it back, and says why.
    return rpc.call("intent_answer", { threadId, id, words, ...(showId ? { showId } : {}) }).catch((cause: unknown) => {
      setPending((held) => Object.fromEntries(Object.entries(held).filter(([key]) => key !== id)));
      onError(reasonOf(cause));
      throw cause;
    });
  };
  return { interview, answer };
}

/** The question on screen as it was first shown, so a rewrite of it is marked, and the one dropped from under the user. */
function useShownQuestion(interview: Interview | null, current: Branch | null) {
  const [seen, setSeen] = useState<{ id: string; at: number } | null>(null);
  const [dropped, setDropped] = useState<Branch | null>(null);
  if (interview && (current?.id ?? null) !== (seen?.id ?? null)) {
    const gone = seen ? interview.branches.find((branch) => branch.id === seen.id) : undefined;
    setDropped(gone?.state === "dropped" ? gone : null);
    setSeen(current ? { id: current.id, at: current.at } : null);
  }
  return { seen, dropped };
}

/** Where the question the user answers now stands among theirs, as "1 of 5". */
function positionOf(interview: Interview): string {
  const { answered, ready, waiting } = interviewCounts(interview);
  return `${answered + 1} of ${answered + ready + waiting}`;
}

/** The intent written back, for the user's yes, or their correction in their own words, which goes to Claude in the thread. */
function Agree({
  threadId,
  interview,
  agreeing,
  setAgreeing,
  onError,
}: {
  threadId: string;
  interview: Interview;
  agreeing: boolean;
  setAgreeing: (agreeing: boolean) => void;
  onError: (reason: string | null) => void;
}) {
  const rpc = useRpc<typeof rpcContract>();
  const say = useSay(threadId);
  const showSend = useShowSend(threadId);
  return (
    <>
      <Understanding interview={interview} />
      <AnswerBox
        key={`${threadId}.${interview.statedAt}`}
        draftKey={`work.answer.${threadId}.intent`}
        yes={agreeing ? "Agreed" : "Yes, that is right"}
        yesOff={agreeing}
        placeholder="Or correct it, in your own words"
        onYes={() => {
          setAgreeing(true);
          onError(null);
          rpc.call("intent_agree", agreeInput(threadId, interview)).catch((cause) => {
            setAgreeing(false);
            onError(reasonOf(cause));
          });
        }}
        show={{ threadId, send: showSend }}
        // A correction is a conversation: it goes to Claude in the thread, as the user's message.
        onSend={(words) =>
          say(words).catch((cause: unknown) => {
            onError(reasonOf(cause));
            throw cause;
          })
        }
      />
    </>
  );
}

/** Where the interview stands while no question waits, a dropped question, an error. A waiting question carries its own count. What Claude does is the task's list's. */
function IntentStatus({
  interview,
  current,
  dropped,
  error,
}: {
  interview: Interview;
  current: Branch | null;
  dropped: Branch | null;
  error: string | null;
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
      <Failed reason={error} />
    </>
  );
}

/**
 * The intent of a task, for the top of its pane. Agreed: the purpose, as the
 * goal. Before that: the task's name as the goal, the ask in the user's own words under it, and the
 * question they answer now as their ask; then the intent written back, which
 * their yes agrees. A question can open again while the session plans or
 * builds. What the interview settled is the Intent tab's Questions and answers (sections.ts).
 */
export function useIntent(task: Task | null | undefined, threadId: string): IntentParts {
  const [error, setError] = useState<string | null>(null);
  const { interview, answer } = usePressedAnswers(task?.interview ?? null, threadId, setError);
  const current = currentOf(interview);
  const { seen, dropped } = useShownQuestion(interview, current);
  const [agreeing, setAgreeing] = useArming(false);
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
          <IntentStatus interview={interview} current={current} dropped={dropped} error={error} />
        </>
      ),
    };
  }
  const ask: Ask | null = toAgree
    ? {
        key: `agree-${interview.statedAt}`,
        item: UNDERSTANDING_KEY,
        question: "Is this what you mean?",
        children: <Agree threadId={threadId} interview={interview} agreeing={agreeing} setAgreeing={setAgreeing} onError={setError} />,
      }
    : current
      ? {
          key: current.id,
          item: questionKey(current.id),
          // The plain line heads the ask, and Claude's own wording goes in the question's fold.
          question: current.plain ?? current.question,
          position: positionOf(interview),
          children: (
            <Question
              threadId={threadId}
              interview={interview}
              branch={current}
              grounding={task.grounding}
              updated={seen?.id === current.id && seen.at !== current.at}
              onAnswer={(words, showId) => answer(current.id, words, showId)}
            />
          ),
        }
      : null;
  return {
    ask,
    status: <IntentStatus interview={interview} current={current} dropped={dropped} error={error} />,
  };
}
