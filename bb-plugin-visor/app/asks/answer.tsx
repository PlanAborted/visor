// The interview's question, and the intent written back for the user's yes, on the sheet. Nothing is picked beforehand,
// and the user's own words are one press away on both. What they typed or picked stays on this device until it is sent.
import { useState, type ReactNode } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../../server";
import { count, type Branch, type Interview, type Task } from "../../model";
import { restsOf } from "../../read/grounding";
import { awaitsAgreement, currentOf, interviewCounts } from "../../read/interview";
import { agreeInput, answerWords } from "../../read/presses";
import { DecidedBy, decidedOf, picksOf, questionPosition, uncheckedRests, type AnswerPick, type Decided } from "../../read/sheets";
import { ticketUrlOf } from "../../read/tickets";
import { CRITERIA_KEY, questionKey } from "../../read/workflow";
import { useMinute, useSay } from "../data";
import { useDraft } from "../draft";
import { ago } from "../frame";
import { picturedOf, SourcePicture, SourceProof } from "../Grounding";
import { ShowBack, useShowSend } from "../ShowAction";
import { Button, ClaimRow, Claims, Disclosure, NoteField, SendBox, Sheet, SheetBar, SheetChoice, SheetPart, sheetInk, sheetType, space, TextLink, TicketKey, useAct } from "../ui";
import type { AskSheet } from "./sheet";

const DECIDED_BY: Record<DecidedBy, string> = { user: "You said it", chief: "The chief answered for you", code: "Read in the code", dropped: "Claude dropped the question" };

/** One thing the interview decided. An answer, the user's or the chief's, can change: a new one sends what rests on it back to Claude. */
function DecidedRow({ threadId, row }: { threadId: string; row: Decided }) {
  const rpc = useRpc<typeof rpcContract>();
  const [changing, setChanging] = useState(false);
  const isAnswer = row.by === DecidedBy.user || row.by === DecidedBy.chief;
  const change = (words: string, showId?: string) =>
    rpc.call("intent_answer", { threadId, id: row.id, words, ...(showId ? { showId } : {}) }).then(() => setChanging(false));
  return (
    <ClaimRow
      state="said"
      claim={
        <div data-item={questionKey(row.id)} className={cn("flex flex-col", space.gap[1])}>
          <span className={cn(sheetType.aside, sheetInk[2])}>{row.title}</span>
          <span>{row.answer}</span>
          {changing ? (
            <SendBox
              placeholder="Your new answer"
              label={`Your new answer to: ${row.title}`}
              send={(words) => change(words.trim())}
              beside={(text, clear, square) => (
                <ShowBack threadId={threadId} note={text} clearNote={clear} sendBack={(words, showId) => change(words ?? "", showId)} disabled={false} square={square} />
              )}
            />
          ) : null}
        </div>
      }
      proof={
        <span className={cn("flex flex-wrap items-center", space.gapX[2])}>
          {DECIDED_BY[row.by]}
          {isAnswer ? (
            <TextLink aria-expanded={changing} aria-label={`Change ${row.title}`} onClick={() => setChanging(!changing)}>
              {changing ? "Cancel" : "Change"}
            </TextLink>
          ) : null}
        </span>
      }
    />
  );
}

/** What the interview decided so far; null before its first answer. */
function decidedPart(threadId: string, interview: Interview): ReactNode {
  const rows = decidedOf(interview);
  if (rows.length === 0) return null;
  return (
    <SheetPart label="Already decided">
      <Claims>
        {rows.map((row) => <DecidedRow key={row.id} threadId={threadId} row={row} />)}
      </Claims>
    </SheetPart>
  );
}

/** The field for the user's own words, with Show beside it on the Mac. */
function OwnWords({ value, onChange, onSend, placeholder, label, disabled, show }: {
  value: string;
  onChange: (text: string) => void;
  onSend: () => void;
  placeholder: string;
  label: string;
  disabled: boolean;
  show: ReactNode;
}) {
  return (
    <div className={cn("flex items-start", space.gap[2])}>
      <NoteField
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) onSend();
        }}
        placeholder={placeholder}
        aria-label={label}
        disabled={disabled}
      />
      {show}
    </div>
  );
}

/** The pictures of a question's answers, each named by its answer: a pick has no room for one. */
function AnswerPictures({ threadId, task, picks }: { threadId: string; task: Task; picks: readonly AnswerPick[] }) {
  const pictured = picks.map((pick) => ({ pick, sources: picturedOf(task.grounding, pick.rests) })).filter(({ sources }) => sources.length > 0);
  if (pictured.length === 0) return null;
  return (
    <SheetPart label="How each answer looks">
      {pictured.map(({ pick, sources }) => (
        <figure key={pick.answer}>
          <figcaption className={cn("font-semibold", sheetType.body, sheetInk[1])}>{pick.label}</figcaption>
          {sources.map((source) => <SourcePicture key={source.id} threadId={threadId} source={source} />)}
        </figure>
      ))}
    </SheetPart>
  );
}

/** What the question rests on, but the pictures its answers show already. */
function QuestionProof({ threadId, task, branch, picks }: { threadId: string; task: Task; branch: Branch; picks: readonly AnswerPick[] }) {
  const byAnswer = picks.flatMap((pick) => pick.rests);
  const rests = restsOf(task.grounding, branch.rests.filter((id) => !byAnswer.includes(id)));
  const takeSaysMore = !picks.some((pick) => pick.answer === branch.take);
  return (
    <>
      <AnswerPictures threadId={threadId} task={task} picks={picks} />
      {takeSaysMore ? (
        <SheetPart label="Why Claude recommends it">
          <p className={cn("[overflow-wrap:anywhere]", sheetType.body, sheetInk[1])}>{branch.take}</p>
        </SheetPart>
      ) : null}
      {typeof branch.changes === "string" ? (
        <SheetPart label="What your answer changes">
          <p className={cn("[overflow-wrap:anywhere]", sheetType.body, sheetInk[1])}>{branch.changes}</p>
        </SheetPart>
      ) : null}
      {rests.length > 0 ? (
        <SheetPart label="What it rests on">
          <Claims>
            {rests.map((each) => (
              <ClaimRow key={each.id} claim={each.claim} proof={<SourceProof threadId={threadId} claim={each.claim} sources={each.sources} />} />
            ))}
          </Claims>
        </SheetPart>
      ) : null}
      {branch.plain ? (
        <Disclosure label={<span className={cn(sheetType.aside, sheetInk[2])}>The question in Claude's exact words</span>}>
          <p className={cn("whitespace-pre-wrap [overflow-wrap:anywhere]", sheetType.body, sheetInk[1])}>{branch.question}</p>
        </Disclosure>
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
  const [writing, setWriting] = useState(false);
  const [shownAt] = useState(branch.at);
  const picks = picksOf(branch);
  const index = picks.findIndex((pick) => pick.answer === pickedText);
  const picked = index < 0 ? null : picks[index]!;
  const sent = answerWords(picked, draft);
  // Typed words are sent with the pick, so the field that holds them never closes over them.
  const typed = draft.trim() !== "";
  const open = writing || typed;
  // Once an answer is taken, the sheet stays as it was sent until the record moves on.
  const taken = press.pending || press.doneOn();
  const { ready, waiting } = interviewCounts(interview);
  const after = ready + waiting - 1;
  const answer = (words: string | null, showId?: string) =>
    rpc.call("intent_answer", { threadId, id: branch.id, words, ...(showId ? { showId } : {}) }).then(() => {
      forgetDraft();
      forgetPick();
    });
  const send = () => {
    if (sent && !taken) press.run(() => answer(sent.words), { keep: true });
  };
  const question = branch.plain ?? branch.question;
  const rewritten = branch.at !== shownAt;
  const unchecked = uncheckedRests(task.grounding, branch.rests);
  return (
    <Sheet
      quiet={[questionPosition(interview), `${ago(branch.at)} ago`, "You can change it later"]}
      question={question}
      why={branch.why}
      unchecked={
        rewritten || unchecked ? (
          <>
            {rewritten ? <p>Claude updated this question while you read it.</p> : null}
            {unchecked ? <p>{unchecked}</p> : null}
          </>
        ) : null
      }
      choice={
        <div className={cn("flex flex-col", space.gap[3])}>
          <SheetChoice
            label={question}
            options={picks}
            recommended={picks.findIndex((pick) => pick.words === null)}
            choice={picked ? index : null}
            locked={taken}
            // A second press on the picked answer takes the pick back.
            onChoose={(chosen) => setPickedText(chosen === index ? "" : picks[chosen]!.answer)}
          />
          {open ? (
            <OwnWords
              value={draft}
              onChange={setDraft}
              onSend={send}
              placeholder={picked ? "Details that go with your pick" : "Your own answer"}
              label={picked ? "Details" : "Your own answer"}
              disabled={taken}
              show={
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
        </div>
      }
      proof={<QuestionProof threadId={threadId} task={task} branch={branch} picks={picks} />}
      decided={decidedPart(threadId, interview)}
      bar={
        <SheetBar
          lines={[after > 0 ? `${count(after, "more question")} after this one.` : "The last question. Claude then writes back what you want, for your yes."]}
          error={press.error}
          quiet={
            <Button aria-expanded={open} disabled={taken || typed} onClick={() => setWriting(!writing)}>
              In your own words
            </Button>
          }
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

const SEND = "send";
const PLANS = "Claude plans it and starts. You read a plan first only when it holds a choice of yours or a revert cannot undo it.";
const REWRITES = "Claude changes the intent and writes it back for your yes.";
const SENT = "Claude has your change. It writes the intent back here for your yes.";

function IntentSheet({ threadId, task, interview }: { threadId: string; task: Task; interview: Interview }) {
  useMinute();
  const rpc = useRpc<typeof rpcContract>();
  const say = useSay(threadId, "steer-if-active");
  const showSend = useShowSend(threadId);
  const press = useAct();
  const [draft, setDraft] = useDraft(`work.answer.${threadId}.intent`);
  const [writing, setWriting] = useState(false);
  const typed = draft.trim();
  const open = writing || typed !== "";
  const agreed = press.pendingOn() || press.doneOn();
  const busy = press.pending || agreed;
  const { understanding, criteria, statedAt } = interview;
  if (!understanding) return null;
  const end = task.grounding?.end ?? null;
  const clear = () => {
    setDraft("");
    setWriting(false);
  };
  const send = () => {
    if (typed !== "" && !busy) press.run(() => say(typed).then(clear), { key: SEND, keep: true });
  };
  const line = typed !== "" ? REWRITES : press.doneOn(SEND) ? SENT : PLANS;
  const lines = [PLANS, REWRITES, SENT];
  return (
    <Sheet
      quiet={["What you want, in Claude's words", ...(statedAt === null ? [] : [`${ago(statedAt)} ago`]), "You can change it later"]}
      question={understanding.purpose}
      why="Is this what you want?"
      choice={
        open ? (
          <OwnWords
            value={draft}
            onChange={setDraft}
            onSend={send}
            placeholder="What to change, in your own words"
            label="What to change"
            disabled={busy}
            show={<ShowBack threadId={threadId} note={typed} clearNote={clear} sendBack={showSend} disabled={busy} />}
          />
        ) : null
      }
      proof={
        <>
          {end ? (
            <SheetPart label="What changes">
              <Claims>
                <ClaimRow state="said" claim={<>Today: {end.today}</>} proof={<>After: {end.after}</>} />
              </Claims>
            </SheetPart>
          ) : null}
          <SaidPart label="It is done when" lines={understanding.done} />
          <SaidPart label="Not wanted" lines={understanding.notWanted} />
          <SaidPart label="It also touches" lines={understanding.touches} />
          {criteria.length > 0 ? (
            <div data-item={CRITERIA_KEY}>
              <SheetPart label="What the ticket asks">
                <Claims>
                  {criteria.map((each, index) => (
                    <ClaimRow
                      key={index}
                      state="said"
                      claim={each.line}
                      proof={<><TicketKey ticketKey={each.key} url={ticketUrlOf(task.tickets, each.key)} dense /> “{each.quote}”</>}
                    />
                  ))}
                </Claims>
              </SheetPart>
            </div>
          ) : null}
        </>
      }
      decided={decidedPart(threadId, interview)}
      bar={
        <SheetBar
          lines={lines}
          shown={lines.indexOf(line)}
          error={press.error}
          quiet={
            <Button aria-expanded={open} disabled={busy || typed !== ""} onClick={() => setWriting(!writing)}>
              Change something
            </Button>
          }
        >
          {typed !== "" ? (
            <Button kind="primary" pending={press.pendingOn(SEND)} disabled={busy} onClick={send}>
              Send the change
            </Button>
          ) : (
            <Button kind="primary" pending={agreed} disabled={busy} onClick={() => press.run(() => rpc.call("intent_agree", agreeInput(threadId, interview)), { keep: true })}>
              Yes, plan it
            </Button>
          )}
        </SheetBar>
      }
    />
  );
}

/** The intent once it waits for a yes, else the question the user can answer now. Each is mounted anew, so nothing typed or pressed carries to the next. */
export const answer: AskSheet = ({ threadId, task }) => {
  const { interview } = task;
  if (!interview) return null;
  if (awaitsAgreement(interview)) return <IntentSheet key={interview.statedAt} threadId={threadId} task={task} interview={interview} />;
  const branch = currentOf(interview);
  return branch ? <InterviewSheet key={branch.id} threadId={threadId} task={task} interview={interview} branch={branch} /> : null;
};
