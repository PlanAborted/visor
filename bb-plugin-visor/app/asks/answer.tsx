// The interview's question, and the intent written back for the user's yes, on the sheet. Nothing is picked beforehand,
// and the user's own words are one press away on both. What they typed or picked stays on this device until it is sent.
import { useId, useState } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../../server";
import { count, type Branch, type Interview, type Task } from "../../model";
import { standsOf, type Stands } from "../../read/brainstorm";
import { restsOf } from "../../read/grounding";
import { awaitsAgreement, currentOf, interviewCounts } from "../../read/interview";
import { lowerFirst } from "../../read/move";
import { agreeInput, answerWords, intentYes } from "../../read/presses";
import { DecidedBy, decidedOf, picksOf, questionPosition, sentence, takeReason, uncheckedRests, type AnswerPick, type Decided } from "../../read/sheets";
import { plainWords } from "../../read/spoken";
import { ticketUrlOf } from "../../read/tickets";
import { BRIEF_KEY, CRITERIA_KEY, questionKey } from "../../read/workflow";
import { useMinute, useSay, useTaskClosed } from "../data";
import { useDraft } from "../draft";
import { ago } from "../frame";
import { briefOf } from "../Brief";
import { groundingOf, picturedOf, SourceProof } from "../Grounding";
import { ShowBack, useShowSend } from "../ShowAction";
import { Button, ClaimRow, Claims, Failed, OwnWordsPress, Sheet, SheetBar, SheetChoice, SheetPart, SheetQuestion, rhythm, sheetInk, sheetType, space, QuietPress, TicketKey, useAct, Words, type FoldPart } from "../ui";
import { goesOn } from "../ui/Sheet";
import { asClaudeAsked, EarlierDecision, OwnWords, restsPart, undone, useHoldsRow, useWordsField } from "./parts";
import { roundParts } from "./react";
import type { AskSheet } from "./sheet";

const DECIDED_BY: Record<DecidedBy, string> = { user: "You said it", chief: "The chief answered for you", code: "Read in the code", dropped: "Claude dropped the question" };

/** The user's new answer to a question that was answered before. It stays on this device until it is sent. */
function NewAnswer({ threadId, row, draft, onSent }: { threadId: string; row: Decided; draft: ReturnType<typeof useDraft>; onSent: () => void }) {
  const rpc = useRpc<typeof rpcContract>();
  const press = useAct();
  const [text, setText, forget] = draft;
  const typed = text.trim();
  const change = (words: string | null, showId?: string) => {
    // The record can move on, and draw this row anew from what the device keeps, before the call answers.
    forget();
    return rpc.call("intent_answer", { threadId, id: row.id, words: words ?? "", ...(showId ? { showId } : {}) }).then(
      () => {
        setText("");
        onSent();
      },
      (cause: unknown) => {
        setText(text);
        throw cause;
      },
    );
  };
  const send = () => {
    if (typed !== "") press.run(() => change(typed));
  };
  return (
    <div className={cn("flex flex-col", space.gap[2])}>
      <OwnWords
        value={text}
        onChange={setText}
        onSend={send}
        placeholder="Your new answer"
        label={`Your new answer to: ${plainWords(row.title)}`}
        disabled={press.pending}
        beside={<ShowBack threadId={threadId} note={typed} clearNote={() => setText("")} sendBack={change} disabled={press.pending} />}
      />
      <div>
        <Button pending={press.pending} disabled={typed === "" || press.pending} onClick={send}>
          Send the new answer
        </Button>
      </div>
      <Failed reason={press.error} />
    </div>
  );
}

/** One thing the interview decided. An answer, the user's or the chief's, can change: a new one sends what rests on it back to Claude. */
function DecidedRow({ threadId, row }: { threadId: string; row: Decided }) {
  const draft = useDraft(`work.answer.${threadId}.${row.id}.change`);
  const [changing, setChanging] = useState(draft[0] !== "");
  const field = useId();
  // A closed task's session takes no new answer: the answer stays to read.
  const closed = useTaskClosed(threadId);
  const isAnswer = !closed && (row.by === DecidedBy.user || row.by === DecidedBy.chief);
  return (
    <ClaimRow
      state="known"
      item={questionKey(row.id)}
      claim={
        <div className={cn("flex flex-col", space.gap[1])}>
          <span>{plainWords(row.title)}</span>
          {changing && isAnswer ? <div id={field}><NewAnswer threadId={threadId} row={row} draft={draft} onSent={() => setChanging(false)} /></div> : null}
        </div>
      }
      proof={
        <>
          <p>{DECIDED_BY[row.by]}: {plainWords(row.answer)}</p>
          {isAnswer ? (
            <QuietPress aria-expanded={changing} aria-controls={field} aria-label={`Change ${plainWords(row.title)}`} onClick={() => setChanging(!changing)}>
              {changing ? "Cancel" : "Change"}
            </QuietPress>
          ) : null}
        </>
      }
    />
  );
}

export function SettledPart({ threadId, interview }: { threadId: string; interview: Interview }) {
  const rows = decidedOf(interview);
  if (rows.length === 0) return null;
  return (
    <SheetPart label="Already settled">
      <DecidedRows threadId={threadId} rows={rows} />
    </SheetPart>
  );
}

function DecidedRows({ threadId, rows }: { threadId: string; rows: readonly Decided[] }) {
  return (
    <Claims>
      {rows.map((row) => <DecidedRow key={row.id} threadId={threadId} row={row} />)}
    </Claims>
  );
}

/** The pictures of a question's answers, each under its answer's name with where it was read: a pick has no room for one. */
function AnswerPictures({ threadId, task, picks }: { threadId: string; task: Task; picks: readonly AnswerPick[] }) {
  const pictured = picks.map((pick) => ({ pick, sources: picturedOf(task.grounding, pick.rests) })).filter(({ sources }) => sources.length > 0);
  if (pictured.length === 0) return null;
  return (
    <SheetPart label="How each answer looks">
      {pictured.map(({ pick, sources }) => (
        <figure key={pick.answer}>
          <figcaption className={cn(sheetType.body, sheetInk[1])}>{plainWords(pick.label)}</figcaption>
          <div className={cn(sheetType.aside, sheetInk[2])}>
            <SourceProof threadId={threadId} claim={pick.label} sources={sources.map((source) => ({ ...source, again: false }))} />
          </div>
        </figure>
      ))}
    </SheetPart>
  );
}

/** What the question rests on, but the pictures its answers show already. */
function QuestionProof({ threadId, task, branch, picks }: { threadId: string; task: Task; branch: Branch; picks: readonly AnswerPick[] }) {
  return (
    <>
      <AnswerPictures threadId={threadId} task={task} picks={picks} />
      {typeof branch.changes === "string" ? (
        <SheetPart label="What your answer changes">
          <Words>{branch.changes}</Words>
        </SheetPart>
      ) : null}
    </>
  );
}

function InterviewSheet({ threadId, task, interview, branch }: { threadId: string; task: Task; interview: Interview; branch: Branch }) {
  useMinute();
  const rpc = useRpc<typeof rpcContract>();
  const press = useAct();
  const draftKey = `work.answer.${threadId}.${branch.id}`;
  const [draft, setDraft, forgetDraft] = useDraft(draftKey);
  // A pick is kept by its answer's text: a rewrite that drops the answer drops the pick.
  const [pickedText, setPickedText, forgetPick] = useDraft(`${draftKey}.pick`);
  const field = useWordsField(draft.trim() !== "");
  const [shownAt] = useState(branch.at);
  // Which writing of the question was answered: Claude can ask it again under the same id, as a later writing.
  const [answeredAt, setAnsweredAt] = useState<number | null>(null);
  if (answeredAt !== null && answeredAt !== branch.at) {
    setAnsweredAt(null);
    setDraft("");
    setPickedText("");
    field.shut();
  }
  const picks = picksOf(branch);
  const index = picks.findIndex((pick) => pick.answer === pickedText);
  const picked = index < 0 ? null : picks[index]!;
  const sent = answerWords(picked, draft);
  // Typed words are sent with the pick, so the press that closes their field is off while it holds any.
  const typed = draft.trim() !== "";
  // Once an answer is taken, the sheet stays as it was sent until the record moves on.
  const taken = press.pending || answeredAt === branch.at;
  const { ready, waiting } = interviewCounts(interview);
  const after = ready + waiting - 1;
  const [next] = interview.branches.filter((each) => each.whose === "user" && each.state === "open" && each.id !== branch.id);
  const last = next ? lowerFirst(next.plain ?? next.question) : null;
  const answer = (words: string | null, showId?: string) => {
    // As in NewAnswer: the page can go before the call answers, and the device would keep what was sent.
    forgetDraft();
    forgetPick();
    return rpc.call("intent_answer", { threadId, id: branch.id, at: branch.at, words, ...(showId ? { showId } : {}) }).then(
      () => setAnsweredAt(branch.at),
      (cause: unknown) => {
        setDraft(draft);
        setPickedText(pickedText);
        throw cause;
      },
    );
  };
  const send = () => {
    if (!sent || taken) return;
    goesOn();
    press.run(() => answer(sent.words));
  };
  const question = branch.plain ?? branch.question;
  const rewritten = branch.at !== shownAt;
  const unchecked = uncheckedRests(task.grounding, branch.rests);
  const byAnswer = picks.flatMap((pick) => pick.rests);
  // A fact that cites a picture shown under an answer names it, and does not show it again.
  const rests = restsOf(task.grounding, branch.rests.filter((id) => !byAnswer.includes(id))).map((rest) => ({
    ...rest,
    sources: rest.sources.map((source) => ({ ...source, again: source.again || byAnswer.includes(source.id) })),
  }));
  return (
    <Sheet
      quiet={[questionPosition(interview), ago(branch.at), undone("You can change it later")]}
      question={question}
      why={branch.why}
      unchecked={
        rewritten || unchecked ? (
          <Claims>
            {rewritten ? <ClaimRow state="said" claim="Claude updated this question while you read it." /> : null}
            {unchecked ? <ClaimRow state="unchecked" claim={unchecked} /> : null}
          </Claims>
        ) : null
      }
      choice={
        <SheetQuestion>
          <SheetChoice
            label={question}
            options={picks}
            recommended={picks.findIndex((pick) => pick.words === null)}
            reason={takeReason(branch, picks)}
            choice={picked ? index : null}
            locked={taken}
            onChoose={(chosen) => setPickedText(chosen === index ? "" : picks[chosen]!.answer)}
          />
          {field.open ? (
            <OwnWords
              field={field}
              value={draft}
              onChange={setDraft}
              onSend={send}
              placeholder={picked ? "Details that go with your pick" : "Your own answer"}
              label={picked ? "Details" : "Your own answer"}
              disabled={taken}
              beside={
                <ShowBack
                  threadId={threadId}
                  note={sent?.words ?? picked?.answer ?? ""}
                  clearNote={() => {
                    setDraft("");
                    setPickedText("");
                  }}
                  sendBack={answer}
                  disabled={taken}
                />
              }
            />
          ) : null}
          {typed ? null : <OwnWordsPress disabled={taken} onClick={field.toggle}>{field.open ? "Never mind" : "Say it in your own words"}</OwnWordsPress>}
        </SheetQuestion>
      }
      proof={
        <>
          <EarlierDecision id={branch.precedent} />
          <SettledPart threadId={threadId} interview={interview} />
          <QuestionProof threadId={threadId} task={task} branch={branch} picks={picks} />
        </>
      }
      behind={[restsPart(threadId, rests), branch.plain ? asClaudeAsked(branch.question) : null]}
      bar={
        <SheetBar
          lines={[after === 1 && last ? `The last question follows: ${plainWords(last)}` : after > 0 ? `${count(after, "more question")} after this one.` : "The last question. Claude then writes back what you want, for your yes."]}
          error={press.error}
        >
          {sent ? (
            <Button kind="primary" pending={taken} disabled={taken} onClick={send}>
              {picked ? `Answer: ${picked.label}` : "Answer in your own words"}
            </Button>
          ) : (
            // Not faded: it says what the press waits for, so it must read.
            <Button aria-disabled="true">Pick one first</Button>
          )}
        </SheetBar>
      }
    />
  );
}

/** Lines of the intent under their heading: nothing is built yet, so none is seen to be so. */
function SaidPart({ label, lines }: { label: string; lines: readonly string[] }) {
  if (lines.length === 0) return null;
  return (
    <SheetPart label={label}>
      <Claims>
        {lines.map((each, index) => <ClaimRow key={index} state="said" claim={each} />)}
      </Claims>
    </SheetPart>
  );
}

/** How the user judges it done: nothing is built yet, so each line is still to do, beside the ticket's own words where it restates them. */
function DonePart({ task, interview }: { task: Task; interview: Interview }) {
  const lines = (interview.understanding?.done ?? []).map((line) => ({ line, from: interview.criteria.find((each) => each.line === line) }));
  return (
    <SheetPart label="It is done when" seen={lines.some((each) => each.from) ? "Where it comes from" : null}>
      <Claims>
        {lines.map(({ line, from }, index) => (
          <ClaimRow key={index} state="said" claim={line} proof={from ? <><TicketKey ticketKey={from.key} url={ticketUrlOf(task.tickets, from.key)} dense /> “{from.quote}”</> : null} />
        ))}
      </Claims>
    </SheetPart>
  );
}

/**
 * What the intent was written from, behind the sheet. `shown` says what the sheet holds itself, which no part says
 * again: the requirements beside the ticket's words, what the interview settled, what the user at the end sees, and
 * what they want, which the rounds of a brainstorm then leave out.
 */
export function useIntentParts(threadId: string, task: Task, shown: { quotes?: boolean; settled?: boolean; end?: boolean; stands: Stands }): readonly (FoldPart | null)[] {
  const holdsRow = useHoldsRow();
  const { interview, brief } = task;
  const stated = interview?.understanding?.done ?? [];
  const criteria = (interview?.criteria ?? []).filter((each) => !(shown.quotes && stated.includes(each.line)));
  const settled = interview && !shown.settled ? decidedOf(interview) : [];
  return [
    ...roundParts(threadId, interview, null, shown.stands, (key) => holdsRow([key])),
    settled.length > 0
      ? { title: "Already settled", holds: count(settled.length, "answer"), open: holdsRow(settled.map((row) => questionKey(row.id))), body: <DecidedRows threadId={threadId} rows={settled} /> }
      : null,
    criteria.length > 0
      ? {
          title: "What the ticket asks",
          holds: count(criteria.length, "requirement"),
          open: holdsRow([CRITERIA_KEY]),
          body: (
            <div data-item={CRITERIA_KEY}>
              <Claims>
                {criteria.map((each, index) => (
                  <ClaimRow key={index} state="said" claim={stated.includes(each.line) ? `“${each.quote}”` : each.line} proof={<>In <TicketKey ticketKey={each.key} url={ticketUrlOf(task.tickets, each.key)} dense />{stated.includes(each.line) ? null : <>: “{each.quote}”</>}</>} />
                ))}
              </Claims>
            </div>
          ),
        }
      : null,
    task.grounding ? { title: "What Claude read first", body: groundingOf(threadId, task.grounding, task.tickets, brief === null) } : null,
    brief ? { title: `The problem, and ${lowerFirst(intentYes(task.kind).work)}`, holds: brief.version > 1 ? `Version ${brief.version}` : null, open: holdsRow([BRIEF_KEY]), body: <div data-item={BRIEF_KEY} className={cn("flex flex-col", rhythm.inner)}>{briefOf(task, shown.end ? null : (task.grounding?.end ?? null))}</div> } : null,
  ];
}

const SEND = "send";
const AGREE = "agree";
const READS_PLAN = "A heavy plan or a choice waits for you first.";
const REWRITES = "Claude changes the intent and writes it back for your yes.";
const SENT = "Claude has your change. It writes the intent back here for your yes.";

const NOTHING_STATED = { purpose: null, done: [], notWanted: [], touches: [] };

function IntentSheet({ threadId, task, interview }: { threadId: string; task: Task; interview: Interview }) {
  useMinute();
  const rpc = useRpc<typeof rpcContract>();
  const say = useSay(threadId, "steer-if-active");
  const showSend = useShowSend(threadId);
  const press = useAct();
  const [draft, setDraft] = useDraft(`work.answer.${threadId}.intent`);
  const field = useWordsField(draft.trim() !== "");
  const typed = draft.trim();
  const agreed = press.pendingOn(AGREE) || press.doneOn(AGREE);
  const armed = press.armedOn(AGREE);
  const busy = press.pending || agreed;
  const parts = useIntentParts(threadId, task, { quotes: true, end: true, stands: standsOf(interview.understanding ?? NOTHING_STATED) });
  const { understanding, statedAt } = interview;
  // A change went to Claude, which has not written the intent back yet: a yes now would agree the intent without it. The
  // device keeps which intent it was on: Claude takes the sheet away while it works, and can rest before it wrote.
  const [changedIntent, setChangedIntent] = useDraft(`work.answer.${threadId}.intent.changed`);
  const changeSent = changedIntent === String(statedAt);
  const keepChange = () => setChangedIntent(String(statedAt));
  if (!understanding) return null;
  const end = task.grounding?.end ?? null;
  const send = () => {
    if (typed === "" || busy) return;
    const sending = async () => {
      await say(typed);
      setDraft("");
      field.shut();
      keepChange();
    };
    press.run(sending, { key: SEND });
  };
  const agree = () => {
    const take = () => rpc.call("intent_agree", agreeInput(threadId, interview));
    if (changeSent) press.confirm(take, { key: AGREE, keep: true });
    else press.run(take, { key: AGREE, keep: true });
  };
  const yes = intentYes(task.kind);
  const follows = `${yes.follows} ${READS_PLAN}`;
  const lines = [follows, REWRITES, SENT, yes.without];
  const line = typed !== "" ? REWRITES : armed ? yes.without : changeSent ? SENT : follows;
  return (
    <Sheet
      quiet={["What you want, in Claude's words", ...(statedAt === null ? [] : [ago(statedAt)]), undone("You can change it later")]}
      question={understanding.purpose.replace(/\.$/, "")}
      why={yes.why}
      choice={
        field.open ? (
          <OwnWords
            field={field}
            value={draft}
            onChange={setDraft}
            onSend={send}
            placeholder="What to change, in your own words"
            label="What to change"
            disabled={busy}
            beside={<ShowBack threadId={threadId} note={typed} clearNote={() => setDraft("")} sendBack={(words, showId) => showSend(words, showId).then(keepChange)} disabled={busy} />}
          />
        ) : null
      }
      proof={
        <>
          {end ? (
            <SheetPart label="What changes">
              <Claims>
                <ClaimRow state="said" claim={`Today: ${sentence(end.today)}`} proof={`After: ${sentence(end.after)}.`} />
              </Claims>
            </SheetPart>
          ) : null}
          <DonePart task={task} interview={interview} />
          <SaidPart label="Not wanted" lines={understanding.notWanted} />
          <SaidPart label="It also touches" lines={understanding.touches} />
        </>
      }
      behind={parts}
      bar={
        <SheetBar
          lines={lines}
          shown={lines.indexOf(line)}
          error={press.error}
          quiet={
            <Button kind="quiet" aria-expanded={field.open} aria-controls={field.id} disabled={busy || typed !== ""} onClick={field.toggle}>
              Change something
            </Button>
          }
        >
          {typed !== "" ? (
            <Button kind="primary" pending={press.pendingOn(SEND)} disabled={busy} onClick={send}>
              Send the change
            </Button>
          ) : (
            <Button kind="primary" armed={armed} pending={agreed} disabled={busy} onClick={agree}>
              {yes.press}
            </Button>
          )}
        </SheetBar>
      }
    />
  );
}

/** The intent once it waits for a yes, else the question the user can answer now. Each is mounted anew, so no press carries to the next; words not sent yet stay on this device. */
export const answer: AskSheet = ({ threadId, task }) => {
  const { interview } = task;
  if (!interview) return null;
  if (awaitsAgreement(interview)) return <IntentSheet key={interview.statedAt} threadId={threadId} task={task} interview={interview} />;
  const branch = currentOf(interview);
  return branch ? <InterviewSheet key={branch.id} threadId={threadId} task={task} interview={interview} branch={branch} /> : null;
};
