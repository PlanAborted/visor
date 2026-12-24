// The sheet beside a task's stages: what waits on the user in the stage shown, or, when nothing does, a calm sheet that
// says where the stage stands, each requirement or step beside what showed it, and what Claude does now. Everything
// else the stage's record holds stands at its end, one row for each part.
import { useContext, type ReactNode } from "react";
import { useBbNavigate, type ExperimentalThreadTabProps } from "@get-bb/plugin-sdk/app";
import { useIsCompactViewport } from "@/components/ui/hooks/use-compact-viewport";
import { CheckingState, count, type Branch, type Now, type Pull, type Step, type Task } from "../model";
import { headOf } from "../read/asked";
import { asksOf, type AskKind } from "../read/asks";
import { currentOf, provenLines } from "../read/interview";
import { landingStages, stageSaid, StageState, stopOf } from "../read/landing";
import { differsToSettle, mergeRefusal } from "../read/merge";
import { buildSteps, CARD_IN_THREAD, claudeDoes, HELD, hasLanded, isDeferredHold, LANDING_UNSET, lowerFirst, moveOf, progressOf, pullCardLine, pullName, pullWaitOf, SETUP_FAILED, shownPane, stageInHand, timedText, type Move, type ThreadState } from "../read/move";
import { PagePart, pagePath, readsReplaced, TASK_PAGE_PATH } from "../read/page";
import { landedHow, type Part } from "../read/parts";
import { stepProofOf } from "../read/proof";
import { agoAt, clockOf, clockStep } from "../read/time";
import { tookSaid } from "../read/timeline";
import { doneWhenKey, landingKey, MESSAGE_KEY, pullKey, questionKey, stepKey, tabOfPane, type ListTab } from "../read/workflow";
import { landWaitOf, pullRowSaid } from "../read/wait";
import { SettledPart } from "./asks/answer";
import { DiffersSheet, MergeSheet, ReadAgain } from "./asks/merge";
import { useTitle } from "./asks/parts";
import { AskedSheet, useAsked } from "./AskedSheet";
import { ChiefLines, chiefRecordsOf } from "./ChiefLine";
import { useClock, useNow, useParts, usePeople, useRecords, useSay, useThreadState } from "./data";
import { ago } from "./frame";
import { LIST_TAB_VIEWS } from "./ListTab";
import { RowSelector, StageOpener, TELL } from "./panel";
import { MoveAction, pausedSaid } from "./TaskMove";
import { TaskDiff, useDiffPart } from "./TaskDiff";
import { Button, ClaimRow, Claims, Mark, QUIET_LINK, QuietPress, ROW_LINK, RowPress, Sheet, SheetBar, SheetFoot, SheetPart, TellLine, Written, type FoldPart, type MarkName } from "./ui";

/** The kinds of record the chief decides that a calm sheet shows. */
const CHIEF_KINDS = ["question", "plan", "built", "intent"] as const;

/** What waits on the user, in a word or two, by the kind of its ask. */
const WAITS: Record<AskKind, string> = {
  question: "A question",
  go: "A command to run",
  answer: "What you want",
  plan: "Plan to approve",
  built: "Finished work",
  agree: "The answer",
  open: "Pull requests to open",
  post: "Replies to post",
  send: "A message to send",
  merge: "A pull request to merge",
};

/** The stage an ask shows in: a drafted message has a sheet of its own. */
const stageOfAsk = (task: Task, entry: { kind: AskKind; pane: Parameters<typeof shownPane>[1] }): ListTab => (entry.kind === "send" ? MESSAGE_KEY : tabOfPane(shownPane(task, entry.pane)));

/** The ask of the user's in a stage, by its kind: the first in the order they take them; null when it holds none. */
function askIn(task: Task, thread: ThreadState, stage: ListTab): AskKind | null {
  if (thread.archived || isDeferredHold(task.hold)) return null;
  const ask = asksOf(task, thread.working).find(({ entry }) => stageOfAsk(task, entry) === stage);
  if (ask) return ask.entry.kind;
  // A landing that stopped is no ask of the closed list, and is the user's all the same, unless it waits on another task's fix.
  return stage === "land" && task.land?.state === "stopped" && task.waits.length === 0 ? "built" : null;
}

/** All the stage's record holds, as the thread's side panel draws it; null where it holds nothing. */
function useWholeRecord(threadId: string, stage: ListTab): FoldPart | null {
  const { component: View, useVisible } = LIST_TAB_VIEWS[stage];
  const props = { threadId, environment: null } as ExperimentalThreadTabProps;
  if (!useVisible(props)) return null;
  return {
    title: "All that is recorded here",
    // With no row selected, the view draws its whole form.
    body: <RowSelector.Provider value={null}><View {...props} /></RowSelector.Provider>,
  };
}

/** What the user asked for, each line beside what was seen once the work was reported. */
function Requirements({ task, seen }: { task: Task; seen: boolean }) {
  const lines = provenLines(task);
  const answers = seen ? (task.built?.body.doneWhen ?? []) : [];
  if (lines.length === 0) return null;
  return (
    <SheetPart label={seen ? "What you asked for" : "It is done when"} seen={answers.length > 0 ? "What was seen" : null}>
      <Claims>
        {lines.map((line, index) => {
          const answer = answers.find((each) => each.line === index + 1);
          return <ClaimRow key={index} item={answer ? doneWhenKey(answer.line) : undefined} state={answer ? (answer.met ? "seen" : "unmet") : "said"} mark={answer ? null : <Mark name="todo" />} claim={line} proof={answer?.proof ?? null} />;
        })}
      </Claims>
    </SheetPart>
  );
}

const STEP_MARK: Record<Step["state"], MarkName> = { todo: "todo", doing: "work", waiting: "wait", done: "ok" };

/** The task's steps, each beside what showed it works, or what will. */
function StepRows({ task, done }: { task: Task; done: boolean }) {
  const selection = useContext(RowSelector);
  if (task.steps.length === 0) return null;
  return (
    <SheetPart label={task.steps.length === 1 ? "The step" : done ? "The steps" : `The ${task.steps.length} steps`} seen={done ? "What showed it works" : null}>
      <Claims>
        {task.steps.map((step, index) => (
          <ClaimRow
            key={index}
            mark={<Mark name={STEP_MARK[step.state]} />}
            claim={done && selection ? <RowPress onClick={() => selection.select(stepKey(index))}>{step.title}</RowPress> : step.title}
            proof={done && step.afterLanding && step.state !== "done" ? "After the merge." : step.state === "done" ? stepProofOf(step, task.kind === "answer").did : step.state === "waiting" ? (step.waitsOnName ?? step.note) : step.state === "doing" ? "Now" : null}
          />
        ))}
      </Claims>
    </SheetPart>
  );
}

function DecidedForYou({ threadId }: { threadId: string }) {
  const { records } = useRecords();
  if (chiefRecordsOf(records ?? [], threadId, CHIEF_KINDS, null).length === 0) return null;
  return (
    <SheetPart label="Decided for you">
      <ChiefLines threadId={threadId} kinds={CHIEF_KINDS} />
    </SheetPart>
  );
}

/** The ask of the user's that waits in another stage than the one shown, with a press that goes back to it; else that nothing does. */
function BackToAsk({ threadId, task, link = null }: { threadId: string; task: Task; link?: ReactNode }) {
  const thread = useThreadState(threadId);
  const open = useContext(StageOpener);
  const [ask] = thread.archived || isDeferredHold(task.hold) ? [] : asksOf(task, thread.working);
  if (!ask || !open) return <Rest threadId={threadId} task={task} link={link} still />;
  const back = <QuietPress onClick={() => open(stageOfAsk(task, ask.entry))}>Go back to it</QuietPress>;
  return <Rest threadId={threadId} task={task} link={back} still>{`${ask.entry.kind === "answer" && currentOf(task.interview) ? WAITS.question : WAITS[ask.entry.kind]}: it still waits on you.`}</Rest>;
}

/** One step on a sheet of its own: what it did, or what will prove it done, and what ran. */
function StepSheet({ threadId, task, index, step }: { threadId: string; task: Task; index: number; step: Step }) {
  const proof = stepProofOf(step, task.kind === "answer");
  const files = step.state === "todo" ? [] : (task.plan?.body.steps.find((planned) => planned.title === step.title)?.files ?? []);
  const how = { todo: "not begun", doing: "now", waiting: "waits", done: "done" }[step.state];
  const said = step.state === "done" ? proof.did : step.state === "waiting" ? step.note : step.check ? `It is done when: ${step.check}` : null;
  return (
    <Sheet
      calm
      quiet={[<><Mark name={step.state === "done" ? "past" : STEP_MARK[step.state]} small />Step {index + 1} of {task.steps.length}, {how}</>]}
      question={step.title}
      why={said ? <span data-item={stepKey(index)} data-alone="">{said}</span> : null}
      proof={
        step.state === "done" && proof.detail ? (
          <SheetPart label="What ran, and what it printed"><Written>{proof.detail}</Written></SheetPart>
        ) : null
      }
      behind={[files.length > 0 ? { title: "The diff of its files", holds: count(files.length, "file"), ahead: true, body: <TaskDiff threadId={threadId} only={files} /> } : null]}
      bar={<BackToAsk threadId={threadId} task={task} />}
    />
  );
}

/** A question of the interview that comes after the one the user answers now. */
function LaterQuestion({ threadId, task, branch }: { threadId: string; task: Task; branch: Branch }) {
  return (
    <Sheet
      calm
      quiet={[<><Mark name="todo" small />A question to come</>]}
      question={branch.plain ?? branch.question}
      why={<span data-item={questionKey(branch.id)} data-alone="">{branch.why}</span>}
      bar={<BackToAsk threadId={threadId} task={task} />}
    />
  );
}

/** A calm sheet's foot: nothing here needs the user, or where the thing that does stands. */
function Rest({ threadId, task, link = null, still = false, children = null }: {
  threadId: string;
  task: Task;
  link?: ReactNode;
  /** The sheet looks back or ahead: a phone keeps its words, with no line to type in. */
  still?: boolean;
  children?: ReactNode;
}) {
  const { archived } = useThreadState(threadId);
  const say = useSay(threadId, "steer-if-active");
  return <SheetFoot link={link} tell={archived || still ? null : <TellLine placeholder={TELL} send={say} />}>{children ?? (task.hold ? "It is set aside." : "Nothing here needs you.")}</SheetFoot>;
}

/** What Claude does now, as rows: what runs, then the lines it said before. */
function NowRows({ live }: { live: Now }) {
  const runs = [...(live.doing ? [live.doing] : []), ...live.jobs];
  const EARLIER = 3;
  if (runs.length + live.earlier.length === 0) return null;
  return (
    <SheetPart label="In this step">
      <Claims>
        {runs.map((each) => <ClaimRow key={`${each.since} ${each.label}`} mark={<Mark name="work" />} claim={each.label} proof={`Since ${clockOf(each.since)}`} />)}
        {live.earlier.slice(0, EARLIER).map((line) => <ClaimRow key={line.at} state="known" claim={line.text.replaceAll("`", "")} proof={clockOf(line.at)} />)}
      </Claims>
    </SheetPart>
  );
}

/** A stage Claude or the plugin works on. */
function WorkSheet({ threadId, task, part, move, stage }: { threadId: string; task: Task; part: Part; move: Move; stage: ListTab }) {
  const checking = task.checking?.state === CheckingState.running ? task.checking : null;
  const record = useWholeRecord(threadId, stage);
  const { now: live, failed } = useNow(threadId, checking === null);
  const now = useClock(clockStep(true));
  const { next } = progressOf(buildSteps(task), hasLanded(task));
  const step = stage === "build" ? next : null;
  const landing = stage === "land" && task.land ? landingStages(task) : [];
  const said = checking ? checking.line : (live?.said?.text ?? live?.doing?.label ?? null);
  const since = checking?.at ?? move.since;
  const question = step ? step.step.title : checking ? "The finished work is being checked" : stage === "land" ? (move.timed ? move.timed.before.replace(/,$/, "") : move.text) : claudeDoes(task, stageInHand(task, false));
  return (
    <Sheet
      calm
      quiet={[<><Mark name="work" small />{part.say ?? part.name}{since ? `, for ${agoAt(since, now)}` : ""}</>]}
      question={question.replace(/\.$/, "")}
      why={failed ? `What Claude does now is not read: ${failed}` : said ? `Now: ${said.replaceAll("`", "")}` : null}
      proof={
        <>
          {live && !checking ? <NowRows live={live} /> : null}
          {landing.length > 0 ? <LandingRows task={task} /> : null}
          {stage === "intent" && task.interview ? <SettledPart threadId={threadId} interview={task.interview} /> : null}
          <DecidedForYou threadId={threadId} />
          {/* The steps stand beside the sheet, under their stage, but on a phone, where the sheet has the whole screen. */}
          {stage === "build" ? <div className="md:hidden"><StepRows task={task} done={false} /></div> : <Requirements task={task} seen={stage !== "intent"} />}
        </>
      }
      behind={[record]}
      bar={<Rest threadId={threadId} task={task}>{stage === "build" ? `Nothing here needs you. The finished work comes to you after ${task.steps.length > 1 ? `step ${task.steps.length}` : "this step"}.` : null}</Rest>}
    />
  );
}

const LANDING_MARK: Record<StageState, MarkName> = { [StageState.done]: "ok", [StageState.now]: "work", [StageState.stopped]: "bad", [StageState.skipped]: "none", [StageState.toCome]: "todo" };

function LandingRows({ task }: { task: Task }) {
  return (
    <SheetPart label="How far it got">
      <Claims>
        {landingStages(task).map((row) => <ClaimRow key={row.stage} item={landingKey(row.stage)} mark={<Mark name={LANDING_MARK[row.state]} />} claim={row.label} proof={row.state === StageState.toCome ? null : stageSaid(row)} />)}
      </Claims>
    </SheetPart>
  );
}

/** The pull requests the task opened, the live ones first, each beside who has it, or how it ended. */
function PullRows({ task }: { task: Task }) {
  const { people } = usePeople();
  if (task.opened.length === 0) return null;
  const ended = (pull: Pull) => pull.state === "merged" || pull.state === "closed";
  return (
    <SheetPart label={task.opened.length === 1 ? "Its pull request" : `Its ${task.opened.length} pull requests`}>
      <Claims>
        {[...task.opened].sort((one, other) => Number(ended(one)) - Number(ended(other))).map((pull) => {
          const said = pullRowSaid(task, pull, people);
          return (
            <ClaimRow
              key={pull.url}
              item={pullKey(pull)}
              mark={<Mark name={pull.state === "merged" ? "past" : pull.state === "closed" ? "bad" : "wait"} />}
              claim={<><a href={pull.url} target="_blank" rel="noreferrer" className={ROW_LINK}>{said.name}</a>{said.about ? `: ${said.about}` : null}</>}
              proof={said.state ?? `${pullCardLine(pull).text}.`}
            />
          );
        })}
      </Claims>
    </SheetPart>
  );
}

/** The answer the research gave, on a change task made from it. */
function ReplacedSheet({ threadId, task }: { threadId: string; task: Task }) {
  const record = useWholeRecord(threadId, "answer");
  return (
    <Sheet
      calm
      quiet={[<><Mark name="past" small />The research before this change</>]}
      question={OVER.answer}
      why={task.replaced?.answer.body.answer}
      behind={[record]}
      bar={<BackToAsk threadId={threadId} task={task} />}
    />
  );
}

/** A stage in hand while the ask that holds it waits in another: where the stage stands, and the way to the ask. */
function HeldSheet({ threadId, task, part, stage, first }: { threadId: string; task: Task; part: Part; stage: ListTab; first: AskKind }) {
  const record = useWholeRecord(threadId, stage);
  const { people } = usePeople();
  const { next } = progressOf(task.steps, hasLanded(task));
  const waits = stage === "land" ? landWaitOf(task, people) : null;
  return (
    <Sheet
      calm
      quiet={[<><Mark name={waits ? "wait" : "aside"} small />{waits ? `Waits on ${waits.who}` : (part.say ?? part.name)}</>]}
      question={waits?.question ?? (stage === "build" && next ? next.step.title : `${WAITS[first]} comes first`)}
      why={waits ? waits.why : headOf(task)}
      proof={
        <>
          {stage === "land" ? <PullRows task={task} /> : null}
          {stage === "build" ? <StepRows task={task} done={false} /> : <Requirements task={task} seen />}
        </>
      }
      behind={[record]}
      bar={<BackToAsk threadId={threadId} task={task} />}
    />
  );
}

/** A stage that waits on someone or something else. */
function WaitSheet({ threadId, task, move, stage }: { threadId: string; task: Task; move: Move; stage: ListTab }) {
  const record = useWholeRecord(threadId, stage);
  const { people } = usePeople();
  const { next } = progressOf(task.steps, hasLanded(task));
  const [pull] = task.opened.filter((each) => each.state === "open" || each.state === "draft");
  const several = stage === "land" && task.opened.length > 1;
  const waits = stage === "land" && !task.hold ? landWaitOf(task, people) : null;
  // A rule of the branch holds the merge: only its page on GitHub names it.
  const barred = stage === "land" && !waits && pull && pullWaitOf(pull) === "blocked" ? mergeRefusal(pull) : null;
  const stopped = stage === "land" && task.land?.state === "stopped" ? stopOf(task.land.detail ?? "").cause : "";
  const line = waits
    ? `Waits on ${waits.who}${move.since ? ` for ${ago(move.since)}` : ""}`
    : move.timed && move.since ? timedText(move, ago(move.since)) : `${move.text}${move.since ? `, for ${ago(move.since)}` : ""}`;
  return (
    <Sheet
      calm
      quiet={[<><Mark name={task.hold ? "aside" : "wait"} small />{line}</>, ...(waits ? [<ReadAgain key="read" threadId={threadId} at={waits.pull.readAt} />] : [])]}
      question={waits ? waits.question : stage === "build" && next ? next.step.title : move.text}
      why={waits ? waits.why : (barred ?? (stopped ? `The landing stopped: ${stopped}. It tries again by itself once the fix lands.` : (next?.step.note ?? headOf(task))))}
      proof={
        <>
          {several ? <PullRows task={task} /> : null}
          {stage === "intent" && task.interview ? <SettledPart threadId={threadId} interview={task.interview} /> : null}
          <DecidedForYou threadId={threadId} />
          {stage === "build" ? <div className="md:hidden"><StepRows task={task} done={false} /></div> : several ? null : <Requirements task={task} seen />}
        </>
      }
      behind={[record]}
      bar={<Rest threadId={threadId} task={task} link={stage === "land" && pull ? <a href={pull.url} target="_blank" rel="noreferrer" className={QUIET_LINK}>Open {pullName(pull)}</a> : null}>{barred ? "Its page on GitHub names the rule." : null}</Rest>}
    />
  );
}

/** A move of the user's that is no ask of its own: a step of theirs, a pause, or Claude at rest with work left. */
function MoveSheet({ threadId, task, move, part, stage }: { threadId: string; task: Task; move: Move; part: Part; stage: ListTab }) {
  const record = useWholeRecord(threadId, stage);
  const { next } = progressOf(task.steps, hasLanded(task));
  const yours = next?.step.owner === "you" && move.ask === "do" && move.text !== SETUP_FAILED ? next.step : null;
  const navigate = useBbNavigate();
  const paused = task.hold && move.text === HELD ? pausedSaid(task.hold) : null;
  const stuck = move.text === CARD_IN_THREAD ? { kind: "Claude asks in the chat", why: "Its card waits in the chat.", foot: "Claude goes on once you answer it." }
    : move.text === SETUP_FAILED ? { kind: "Not started", why: task.setupFailed?.reason ?? null, foot: "bb could not set up the folder this task works in." }
    : null;
  // Two moves are taken outside the page, with no press here: what follows them is not Claude's going on.
  const outside = move.text === LANDING_UNSET ? "Nothing lands before that." : next?.step.state === "waiting" && next.step.onUser ? "Claude goes on once the chief has your word." : null;
  const kind = stuck?.kind ?? (move.text === HELD ? "Paused" : yours || outside ? "Yours to do" : "Claude rests");
  return (
    <Sheet
      quiet={part.say === move.text ? [kind] : [kind, part.say]}
      question={yours ? yours.title : move.text}
      why={stuck ? <span className="whitespace-pre-wrap">{stuck.why}</span> : yours ? yours.check && `Done when ${lowerFirst(yours.check)}` : paused ? [paused.by, paused.why].filter(Boolean).join(" ") : headOf(task)}
      proof={<>{stage === "intent" && task.interview ? <SettledPart threadId={threadId} interview={task.interview} /> : null}{stage === "land" ? <PullRows task={task} /> : null}{stage === "build" || yours ? <StepRows task={task} done={false} /> : <Requirements task={task} seen />}</>}
      behind={[record]}
      bar={<SheetBar lines={[stuck?.foot ?? outside ?? (yours ? "Claude goes on once you say it is done." : "Claude takes it up where it stopped.")]}>{stuck ? <Button kind="primary" onClick={() => navigate.toPluginPanel(TASK_PAGE_PATH, { subPath: pagePath(threadId, PagePart.chat) })}>Open the chat</Button> : <MoveAction threadId={threadId} task={task} move={move} pane={move.tab} bare />}</SheetBar>}
    />
  );
}

/** What a stage that did not begin waits for. */
const TO_COME: Record<Exclude<ListTab, "message" | "intent">, string> = {
  build: "The work starts once you agree what you want",
  built: "The result comes here once the work is done",
  answer: "The answer comes here once Claude found it",
  land: "It lands here once you accept the work",
};
/** A stage that is over, as its sheet's heading. */
const OVER: Record<Exclude<ListTab, "message">, string> = {
  intent: "What you asked for",
  build: "How it was done, step by step",
  built: "What was checked before it was accepted",
  answer: "What Claude found",
  land: "It is done",
};

/** A stage that is over, or one still to come. */
function PastSheet({ threadId, task, part, stage }: { threadId: string; task: Task; part: Part; stage: Exclude<ListTab, "message"> }) {
  const record = useWholeRecord(threadId, stage);
  const diff = useDiffPart(threadId);
  const understanding = task.interview?.understanding;
  const title = useTitle(threadId, task);
  const { archived } = useThreadState(threadId);
  // On a phone the column, which says what the task is for, is a press away: the sheet says it.
  const compact = useIsCompactViewport();
  const [pull] = task.opened;
  const how = landedHow(task);
  const took = stage === "land" && how !== null ? tookSaid(task.phases) : null;
  const toCome = part.mark === "todo" && stage !== "intent";
  const said = (label: string, lines: readonly string[]) =>
    lines.length > 0 ? <SheetPart label={label}><Claims>{lines.map((line, index) => <ClaimRow key={index} state="said" claim={line} />)}</Claims></SheetPart> : null;
  return (
    <Sheet
      calm
      quiet={[toCome ? "Not begun" : <><Mark name={part.mark} small />{part.say ?? part.name}</>, stage === "intent" ? "You can change it at any time" : took].filter((each) => each !== null)}
      question={toCome ? TO_COME[stage] : stage === "land" && title ? (how === null ? `${title} closed before it landed` : how === "Nothing to land" ? `${title} is done` : `${title} is ${lowerFirst(how)}`) : stage === "intent" && compact ? (headOf(task) ?? OVER.intent) : OVER[stage]}
      why={stage === "land" && !toCome ? task.built?.body.outcome : stage === "answer" ? task.answer?.body.answer : null}
      proof={
        toCome ? null : (
          <>
            {stage === "build" ? <StepRows task={task} done /> : <Requirements task={task} seen={stage !== "intent" || task.built !== null} />}
            {stage === "intent" ? said("Not wanted", understanding?.notWanted ?? []) : null}
            {stage === "intent" ? said("It also touches", understanding?.touches ?? []) : null}
            {stage === "land" && task.opened.length > 1 ? <PullRows task={task} /> : null}
            {stage === "land" ? null : <DecidedForYou threadId={threadId} />}
          </>
        )
      }
      behind={toCome ? [] : [stage === "build" || stage === "built" || (stage === "land" && how !== null && !archived) ? diff : null, record]}
      bar={<BackToAsk threadId={threadId} task={task} link={stage === "land" && !toCome && pull ? <a href={pull.url} target="_blank" rel="noreferrer" className={QUIET_LINK}>Open {pullName(pull)}</a> : null} />}
    />
  );
}

/** What a mechanic task did, and what it left undone. */
function FinishedSheet({ threadId, task, report, left }: { threadId: string; task: Task; report: string; left: readonly string[] }) {
  const record = useWholeRecord(threadId, "build");
  const done = left.length === 0;
  const acts = task.decisions.filter((each) => each.status !== "withdrawn");
  return (
    <Sheet
      calm
      quiet={[<><Mark name={done ? "past" : "you"} small />{done ? "Done" : "Finished in part"}</>]}
      question={done ? "It is done" : `${count(left.length, "thing")} left undone`}
      why={report}
      proof={
        <>
          {done ? null : <SheetPart label="Left undone"><Claims>{left.map((each) => <ClaimRow key={each} state="unmet" claim={each} proof="Start a task for it." />)}</Claims></SheetPart>}
          {acts.length > 0 ? <SheetPart label="What you decided"><Claims>{acts.map((each) => <ClaimRow key={each.id} state="known" claim={each.why ?? each.question} />)}</Claims></SheetPart> : null}
        </>
      }
      behind={[record]}
      bar={<Rest threadId={threadId} task={task} />}
    />
  );
}

/** The sheet of one stage of the task, or of the small row selected under it. `moves` counts the user's presses on the page's rows. */
export function StageSheet({ threadId, task, stage, moves }: { threadId: string; task: Task; stage: ListTab; moves: number }) {
  const thread = useThreadState(threadId);
  const selected = useContext(RowSelector)?.selected ?? null;
  const parts = useParts(threadId, task);
  const part = parts.find((each) => each.opens === stage || each.key === stage) ?? parts[0]!;
  const asked = useAsked(task, askIn(task, thread, stage), moves);
  const move = moveOf(task, thread);
  const pressed = task.steps.findIndex((_, index) => stepKey(index) === selected);
  const step = task.steps[pressed];
  const { next } = progressOf(task.steps, hasLanded(task));
  const row = parts.flatMap((each) => each.subs).find((each) => each.key === selected);
  // The step in hand is on its stage's own sheet: a press on it shows that one. The next step, not begun, has its own.
  if (step && (next?.number !== pressed + 1 || row?.mark === "todo")) return <StepSheet threadId={threadId} task={task} index={pressed} step={step} />;
  const later = task.interview?.branches.find((branch) => questionKey(branch.id) === selected && branch.state === "open" && branch.id !== currentOf(task.interview)?.id);
  if (later) return <LaterQuestion threadId={threadId} task={task} branch={later} />;
  if (asked) return <AskedSheet threadId={threadId} task={task} {...asked} />;
  // A pull request whose text differs from its draft is settled before anything else of the landing is read.
  const differs = stage === "land" && !thread.archived && !isDeferredHold(task.hold) ? task.opened.find((pull) => differsToSettle(pull)) : undefined;
  if (differs) return <DiffersSheet key={differs.url} threadId={threadId} task={task} pull={differs} differs={differsToSettle(differs)!} />;
  if (stage === "message") return null;
  if (stage === "answer" && readsReplaced(task)) return <ReplacedSheet threadId={threadId} task={task} />;
  if (task.kind === "mechanic" && task.finished) return <FinishedSheet threadId={threadId} task={task} report={task.finished.report} left={task.finished.left} />;
  const inHand = part.mark === "you" || part.mark === "work" || part.mark === "wait" || part.mark === "stop" || part.mark === "aside";
  const asks = thread.archived || isDeferredHold(task.hold) ? [] : asksOf(task, thread.working);
  if (inHand && asks[0] && move.text !== CARD_IN_THREAD) return <HeldSheet threadId={threadId} task={task} part={part} stage={stage} first={asks[0].entry.kind} />;
  // Nobody is asked to review it and nothing holds it: the merge is the user's to take, though no ask says so.
  const free = stage === "land" && !thread.archived && !thread.working && !task.hold ? task.opened.find((pull) => pull.state === "open" && pullWaitOf(pull) === null && mergeRefusal(pull) === null) : undefined;
  if (free) return <MergeSheet key={free.url} threadId={threadId} task={task} pull={free} />;
  if (inHand && move.group === "needs-you") return <MoveSheet threadId={threadId} task={task} move={move} part={part} stage={stage} />;
  if (inHand && move.group === "working") return <WorkSheet threadId={threadId} task={task} move={move} part={part} stage={stage} />;
  if (inHand && move.group === "waiting") return <WaitSheet threadId={threadId} task={task} move={move} stage={stage} />;
  return <PastSheet threadId={threadId} task={task} part={part} stage={stage} />;
}
