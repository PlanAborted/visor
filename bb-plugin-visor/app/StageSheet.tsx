// The sheet beside a task's stages: what waits on the user in the stage shown, or, when nothing does, a calm sheet that
// says where the stage stands and what Claude does now, over the stage's own record (record.tsx).
import { useContext } from "react";
import { useBbNavigate } from "@get-bb/plugin-sdk/app";
import { useIsCompactViewport } from "@/components/ui/hooks/use-compact-viewport";
import { cn } from "@/lib/utils";
import { CheckingState, count, threadWaits, timeOf, TurnState, type Branch, type First, type Hold, type Now, type Step, type Swarm, type Task, type Thought } from "../model";
import { headOf } from "../read/asked";
import { asksOf, type AskKind } from "../read/asks";
import { currentOf, provenLines } from "../read/interview";
import { differsToSettle } from "../read/merge";
import { answerShown, buildSteps, CARD_IN_THREAD, claudeDoes, freeToMerge, goesOnSaid, HELD, hasLanded, isDeferredHold, LANDING_UNSET, LANDS_AFTER, lowerFirst, MoveFact, moveOf, Nobody, progressOf, SETUP_FAILED, SLOT_WAIT, shownPane, stageInHand, stepTimeOf, timedText, waitedSaid, waitsUntil, type Move, type ThreadState } from "../read/move";
import { readsReplaced } from "../read/page";
import { landedHow, ownSheetOf, type Part } from "../read/parts";
import { stepProofOf } from "../read/proof";
import { plainWords } from "../read/spoken";
import { reportCounts, reportRows, reportTitle } from "../read/report";
import { runningGo } from "../read/goes";
import { countedNow, runsSaid, worksNow } from "../read/now";
import { atStep, rowSaid, turnSaid, type RowSaid } from "../read/row";
import { agoAt, clockOf, clockStep, lastedFor } from "../read/time";
import { tookSaid } from "../read/timeline";
import { MESSAGE_KEY, questionKey, stepKey, tabOfPane, type ListTab } from "../read/workflow";
import { partsIn, partsLeft } from "../read/split";
import { planCovers } from "../read/tier";
import { landWaitOf } from "../read/wait";
import { ticketUntilText } from "../read/waits";
import { DiffersSheet, MergeSheet, ReadAgain } from "./asks/merge";
import { useTitle } from "./asks/parts";
import { AskedSheet, useAsked } from "./AskedSheet";
import { CardSheet } from "./CardSheet";
import { CitedPath, usePathRoots } from "./CitedPath";
import { useHeldBy } from "./chief";
import { nameOf, useOpenEntry } from "./entries";
import { useClock, useNow, useParts, usePeople, useSay, useTaskClosed, useThreadState, useMinute, useOpenChat } from "./data";
import { untilText } from "./deferrals";
import { ago } from "./frame";
import { useSetAside } from "./TaskMenu";
import { RowSelector, StageOpener, TELL } from "./panel";
import { StageRecord, STEP_MARK, type StageId } from "./record";
import { NobodySheet, RestSheet, UnlandedSheet } from "./StuckSheet";
import { CloseNotice, useClose } from "./TaskClose";
import { TaskDiff } from "./TaskDiff";
import { MoveAction, pausedSaid } from "./TaskMove";
import { Button, ClaimRow, Claims, Mark, NotRead, rhythm, Sheet, SheetBar, SheetFoot, sheetInk, SheetPart, SheetTell, TellLine, type, useAct, Written } from "./ui";
import { WholeMessage } from "./WholeMessage";

const WAITS: Record<AskKind, string> = {
  question: "A question",
  go: "A command to run",
  react: "Scenes to look at",
  answer: "What you want",
  plan: "Plan to approve",
  built: "Finished work",
  agree: "The answer",
  open: "Pull requests to open",
  post: "Replies to post",
  send: "A message to send",
  merge: "A pull request to merge",
};

const stageOfAsk = (task: Task, entry: { kind: AskKind; pane: Parameters<typeof shownPane>[1] }): ListTab => (entry.kind === "send" ? MESSAGE_KEY : tabOfPane(shownPane(task, entry.pane)));

/** The ask of the user's in a stage, by its kind: the first in the order they take them; null when it holds none. */
function askIn(task: Task, thread: ThreadState, stage: ListTab): AskKind | null {
  if (thread.archived || isDeferredHold(task.hold)) return null;
  const ask = asksOf(task, thread.working, thread.open).find(({ entry }) => stageOfAsk(task, entry) === stage);
  if (ask) return ask.entry.kind;
  // A landing that stopped is no ask of the closed list, and is the user's all the same, unless it waits on another task's fix.
  return stage === "land" && task.land?.state === "stopped" && threadWaits(task.waits).length === 0 ? "built" : null;
}

/** The foot of a sheet that asks nothing: the way to what waits on the user in another stage; nothing when nothing does. */
function AskFoot({ threadId, task }: { threadId: string; task: Task }) {
  const thread = useThreadState(threadId);
  const open = useContext(StageOpener);
  const parts = useParts(threadId, task);
  if (thread.archived || isDeferredHold(task.hold) || !open) return null;
  const [ask] = asksOf(task, thread.working, thread.open);
  if (!ask) {
    // Claude rests, or the user has a step to do: the stage in hand holds the press.
    const move = moveOf(task, thread);
    const inHand = parts.find((part) => part.mark === "you" || part.mark === "stop");
    return move.group === "needs-you" && inHand ? <SheetFoot sign={inHand.mark} onClick={() => open(inHand.opens)}>{move.text}</SheetFoot> : null;
  }
  return <SheetFoot sign="you" onClick={() => open(stageOfAsk(task, ask.entry))}>{ask.entry.kind === "answer" && currentOf(task.interview) ? WAITS.question : WAITS[ask.entry.kind]}</SheetFoot>;
}

/** The foot of a stage at work or that waits: on a phone, the line to type to Claude in. Beside the sheet, the column has its box. */
function TellFoot({ threadId }: { threadId: string }) {
  const { archived } = useThreadState(threadId);
  const say = useSay(threadId, "steer-if-active");
  return archived ? null : <SheetTell><TellLine placeholder={TELL} send={say} /></SheetTell>;
}

function StepSheet({ threadId, task, index, step }: { threadId: string; task: Task; index: number; step: Step }) {
  const roots = usePathRoots(threadId);
  const proof = stepProofOf(step, task.kind === "answer");
  const files = task.plan?.body.steps.find((planned) => planned.title === step.title)?.files ?? [];
  const how = { todo: "not begun", doing: "now", waiting: "waits", done: "done" }[step.state];
  const until = stepTimeOf(step, task.waits);
  const said = step.state === "done" ? proof.did : until !== null ? `${waitsUntil(until)}.` : step.state === "waiting" ? step.note : step.check ? `It is done when: ${step.check}` : null;
  const holds = count(files.length, "file");
  const { total } = progressOf(task.steps, hasLanded(task));
  return (
    <Sheet
      calm
      sign={step.state === "done" ? "past" : STEP_MARK[step.state]}
      quiet={[index < total ? `Step ${index + 1} of ${total}, ${how}` : `After the landing, ${how}`]}
      question={step.title}
      why={said ? <span data-item={stepKey(index)} data-alone="">{plainWords(said)}</span> : null}
      proof={step.state === "done" && proof.detail ? <SheetPart label="What ran, and what it printed"><Written>{proof.detail}</Written></SheetPart> : null}
      behind={[
        files.length === 0 ? null
          : step.state === "todo" ? { title: "The files it changes", holds, body: <div className={cn("flex flex-col", rhythm.title)}>{files.map((file) => <CitedPath key={file} cited={file} roots={roots} font={type.mono} ink={sheetInk[2]} dense />)}</div> }
          : { title: "The diff of its files", holds, spread: true, body: <TaskDiff threadId={threadId} only={files} /> },
      ]}
      bar={<AskFoot threadId={threadId} task={task} />}
    />
  );
}

function LaterQuestion({ threadId, task, branch }: { threadId: string; task: Task; branch: Branch }) {
  return (
    <Sheet
      calm
      sign="todo"
      quiet={["A question to come"]}
      question={branch.plain ?? branch.question}
      why={<span data-item={questionKey(branch.id)} data-alone="">{plainWords(branch.why ?? "")}</span>}
      bar={<AskFoot threadId={threadId} task={task} />}
    />
  );
}

/** What runs now, a row each. What the turn does stands on one line, so its next act never moves the page. */
function RunRows({ live, stands = false }: { live: Now; stands?: boolean }) {
  const now = useClock(clockStep(true));
  return runsSaid(live, stands, now).map(({ id, cut, claim, code, status }) => (
    <ClaimRow key={id} mark={<Mark name="work" />} claim={<div className={cn(cut && "truncate")}>{claim}{code ? <>: <span className={cn(type.mono, "leading-none")}>{code}</span></> : null}</div>} proof={<span className="tabular-nums">{status}</span>} />
  ));
}

/** Claude's latest thought, in a room of three lines from the turn's start to its end: one thought takes another's place and nothing moves. */
function ThoughtRow({ thought }: { thought: Thought | null }) {
  return (
    <ClaimRow
      mark={<Mark name="none" />}
      claim={<div className={cn("line-clamp-3 min-h-[3lh]", thought && "italic", sheetInk[2])}>{thought?.text ?? "No thought of this turn has ended yet."}</div>}
      proof={<span className="tabular-nums">{thought ? `Claude's latest thought, ${clockOf(thought.at)}` : "\u00a0"}</span>}
    />
  );
}

const IN_STEP = "In this step";

function NowRows({ threadId, live }: { threadId: string; live: Now }) {
  const EARLIER = 3;
  const works = live.turn === TurnState.running;
  if (!worksNow(live)) return null;
  return (
    <SheetPart label={IN_STEP}>
      <Claims>
        {works ? <ThoughtRow thought={live.thought} /> : null}
        <RunRows live={live} />
        {live.earlier.slice(0, EARLIER).map((line) => <ClaimRow key={line.at} state="known" claim={<>{line.text}</>} proof={<>{clockOf(line.at)}<WholeMessage threadId={threadId} line={line} /></>} />)}
      </Claims>
    </SheetPart>
  );
}

/** What runs behind a sheet that tells of something else: a wait, a pause, a swarm. Only while bb counts it (countedNow). */
function StillRuns({ threadId, stands = false }: { threadId: string; stands?: boolean }) {
  const background = useThreadState(threadId).background === true;
  const { now: live, failed } = useNow(threadId, background);
  if (failed) return <SheetPart label={IN_STEP}><Claims><ClaimRow state="unchecked" claim={<NotRead said="What runs now is not read" why={failed} />} /></Claims></SheetPart>;
  if (!live || live.jobs.length === 0) return null;
  return <SheetPart label={IN_STEP}><Claims><RunRows live={live} stands={stands} /></Claims></SheetPart>;
}

function WorkSheet({ threadId, task, part, move, stage }: { threadId: string; task: Task; part: Part; move: Move; stage: StageId }) {
  const checking = task.checking?.state === CheckingState.running ? task.checking : null;
  const { now: read, failed } = useNow(threadId, checking === null);
  const { background } = useThreadState(threadId);
  const live = read && countedNow(read, background === true);
  const now = useClock(clockStep(true));
  const { next, total } = progressOf(buildSteps(task), hasLanded(task));
  // Steps no plan in force covers are not what Claude does: it writes the plan first (claudeDoes).
  const step = stage === "build" && planCovers(task) ? next : null;
  const line = checking ? null : (live?.said ?? null);
  const said = checking ? checking.line && plainWords(checking.line) : (line?.text ?? null);
  const since = checking?.at ?? move.since;
  // The rows under it name what runs, so the line over the title says the step alone.
  const at = atStep(task, move);
  const named = live !== null && (live.doing !== null || live.jobs.length > 0);
  const say = at && named && part.say?.startsWith(`${at}:`) ? at : (part.say ?? part.name);
  const inHand = at ? progressOf(task.steps, hasLanded(task)).next : null;
  const question = step ? step.step.title : checking ? "The finished work is being checked" : stage === "land" ? (inHand ? inHand.step.title : move.timed ? move.timed.before.replace(/,$/, "") : move.text) : claudeDoes(task, stageInHand(task, false));
  return (
    <StageRecord
      threadId={threadId}
      task={task}
      stage={stage}
      sign="work"
      quiet={[`${say}${since ? `, for ${agoAt(since, now)}` : ""}`]}
      question={question.replace(/\.$/, "")}
      why={failed ? <NotRead said="What Claude does now is not read" why={failed} /> : said ? <>{checking || (live && worksNow(live)) ? "Now" : "Claude last said"}: {said}<WholeMessage threadId={threadId} line={line} /></> : null}
      first={live && !checking ? <NowRows threadId={threadId} live={live} /> : null}
      end={step ? `The finished work comes to you after ${total > 1 ? `step ${total}` : "this step"}.` : null}
      bar={<TellFoot threadId={threadId} />}
    />
  );
}

function SwarmSheet({ threadId, task, swarm }: { threadId: string; task: Task; swarm: Swarm }) {
  const now = useClock(clockStep(false));
  const parts = count(swarm.split.length, "part");
  return (
    <StageRecord
      threadId={threadId}
      task={task}
      stage="build"
      sign="work"
      quiet={[`A swarm of ${parts}${swarm.startedAt === null ? "" : `, for ${agoAt(swarm.startedAt, now)}`}`]}
      question={partsIn(swarm)}
      first={<StillRuns threadId={threadId} />}
      end={`Nothing here needs you. One report comes to you once the ${parts} work together.`}
      bar={<TellFoot threadId={threadId} />}
    />
  );
}

/**
 * The command of a Go while it runs in the task's terminal, or while the terminal waits for the user to type. Both have
 * one press, to the terminal: Claude goes on by itself once the command ends.
 */
function CommandSheet({ threadId, task, move, stage }: { threadId: string; task: Task; move: Move; stage: StageId }) {
  const now = useClock(clockStep(true));
  const navigate = useBbNavigate();
  const press = useAct();
  const go = runningGo(task);
  if (!go) return null;
  const ran = `The command runs for ${lastedFor(now - go.answeredAt)}`;
  const open = () => press.run(async () => {
    if (!(await navigate.experimental_openTerminal({ terminalId: go.terminal }))) throw new Error("bb did not open the terminal. It is in the task's chat.");
  }, { ownResult: true });
  return (
    <StageRecord
      threadId={threadId}
      task={task}
      stage={stage}
      asks={go.goAsks !== null}
      sign={go.goAsks ? "you" : "work"}
      quiet={go.goAsks ? ["The terminal asks you", ran] : [ran]}
      question={go.goAsks ? go.goAsks.text : `${move.text}`}
      why={go.question}
      bar={<SheetBar error={press.error} lines={[go.goAsks ? "The command goes on once you answer in the terminal." : "Claude goes on by itself once the command ends."]}><Button kind={go.goAsks ? "primary" : "quiet"} pending={press.pending} disabled={press.pending} onClick={open}>Open the terminal</Button></SheetBar>}
    />
  );
}

/** A task whose session waits for its next turn, or whose turn starts or ends: bb or the plugin goes on by itself. */
function TurnSheet({ threadId, task, move, said, stage }: { threadId: string; task: Task; move: Move; said: RowSaid; stage: StageId }) {
  const now = useClock(clockStep(true));
  return (
    <StageRecord
      threadId={threadId}
      task={task}
      stage={stage}
      sign={said.mark === "wait" ? "wait" : "work"}
      quiet={[`${said.mark === "wait" ? "Waits" : "Works"}${move.since ? ` for ${lastedFor(now - move.since)}` : ""}`]}
      question={said.say}
      why={said.mark === "wait" ? "Claude goes on by itself after that. There is nothing for you to do." : null}
      bar={<TellFoot threadId={threadId} />}
    />
  );
}

function ReplacedSheet({ threadId, task }: { threadId: string; task: Task }) {
  return <StageRecord threadId={threadId} task={task} stage="answer" over sign="past" quiet={["The research before this change"]} question={OVER.answer} why={task.replaced?.answer.body.answer} bar={<AskFoot threadId={threadId} task={task} />} />;
}

/** A stage in hand while the ask that holds it waits in another: where the stage stands, and the way to the ask. */
function HeldSheet({ threadId, task, part, stage, first }: { threadId: string; task: Task; part: Part; stage: StageId; first: AskKind }) {
  const { people } = usePeople();
  const { next } = progressOf(task.steps, hasLanded(task));
  const waits = stage === "land" ? landWaitOf(task, people) : null;
  return (
    <StageRecord
      threadId={threadId}
      task={task}
      stage={stage}
      sign={waits ? "wait" : "aside"}
      quiet={[waits ? `Waits on ${waits.who}` : (part.say ?? part.name)]}
      question={waits?.question ?? (stage === "build" && next ? next.step.title : `${WAITS[first]} comes first`)}
      why={waits ? null : headOf(task)}
      bar={<AskFoot threadId={threadId} task={task} />}
    />
  );
}

/** A stage that waits on someone or something else. One an ask of the user's in another task holds back leads to that ask. */
function WaitSheet({ threadId, task, move, stage }: { threadId: string; task: Task; move: Move; stage: StageId }) {
  const { people } = usePeople();
  const heldBy = useHeldBy(threadId);
  const open = useOpenEntry();
  const { next } = progressOf(task.steps, hasLanded(task));
  if (heldBy)
    return (
      <StageRecord
        threadId={threadId}
        task={task}
        stage={stage}
        sign="wait"
        quiet={[`Waits on you${move.since ? ` for ${ago(move.since)}` : ""}`]}
        question={next?.step.title ?? move.text}
        why={`${nameOf(heldBy)} comes first, and it needs you.`}
        first={<StillRuns threadId={threadId} stands />}
        bar={<SheetBar lines={["Claude goes on by itself after that."]}><Button kind="quiet" onClick={() => open(heldBy)}>Open {nameOf(heldBy)}</Button></SheetBar>}
      />
    );
  const waits = stage === "land" && !task.hold ? landWaitOf(task, people) : null;
  const stopped = stage === "land" && task.land?.state === "stopped";
  const step = stage === "build" && !waits ? next?.step : undefined;
  const ticket = step?.state === "waiting" ? step.waitsOnTicket : null;
  const reads = ticket ? task.tickets.find((each) => each.key === ticket.key)?.status : null;
  // What waits for a time: the step in hand, or an act the session holds back before it goes on.
  const timed = task.waits.some((wait) => {
    const at = timeOf(wait);
    return at !== null && move.text === waitsUntil(at);
  });
  const slot = move.text.startsWith(SLOT_WAIT) ? rowSaid({ task, move }).say : null;
  const ahead = stage === "land" && move.text.startsWith(LANDS_AFTER) ? (task.land?.ahead?.title ?? null) : null;
  const question = waits ? waits.question : step && move.fact !== MoveFact.rests ? step.title : ahead ? `It lands after ${ahead}` : move.text;
  // A rest on the chief or the lead: what the session needs of them, and why, in its own words.
  const rest = move.fact === MoveFact.rests ? task.rest : null;
  const line = waits
    ? `Waits on ${waits.who}${move.since ? ` for ${ago(move.since)}` : ""}`
    : ticket || slot ? `${slot ?? `Waits on ${ticket!.key}`}${move.since ? `, for ${ago(move.since)}` : ""}`
    // Where the sheet's question says what it waits on, this line says since when alone.
    : question === move.text || ahead ? waitedSaid(task.hold !== null, move.since === null ? null : ago(move.since))
    : move.timed && move.since ? timedText(move, ago(move.since)) : `${move.text}${move.since ? `, for ${ago(move.since)}` : ""}`;
  return (
    <StageRecord
      threadId={threadId}
      task={task}
      stage={stage}
      sign={task.hold ? "aside" : "wait"}
      quiet={[line, ...(waits ? [<ReadAgain key="read" threadId={threadId} at={waits.pull.readAt} />] : [])]}
      question={rest?.needs ?? question}
      why={rest ? rest.why : waits ? null : stopped ? "It tries again by itself once the fix lands." : ticket ? `Claude goes on once ${ticketUntilText(ticket)}.${reads ? ` It reads ${reads} now.` : ""}` : timed ? "Claude goes on by itself at that time." : (next?.step.note ?? headOf(task))}
      first={<StillRuns threadId={threadId} stands />}
      bar={<TellFoot threadId={threadId} />}
    />
  );
}

/** A move of the user's that is no ask of its own: a step of theirs, a pause, or Claude at rest with work left. */
function MoveSheet({ threadId, task, move, part, stage }: { threadId: string; task: Task; move: Move; part: Part; stage: StageId }) {
  const { next } = progressOf(task.steps, hasLanded(task));
  const yours = next?.step.owner === "you" && move.ask === "do" && move.text !== SETUP_FAILED ? next.step : null;
  const openChat = useOpenChat();
  const paused = task.hold && move.text === HELD ? pausedSaid(task.hold) : null;
  const stuck = move.text === SETUP_FAILED ? { kind: "Not started", why: task.setupFailed?.reason ?? null, foot: "bb could not set up the folder this task works in." }
    : null;
  const held = turnSaid({ move, turn: null });
  // This move is taken outside the page, with no press here: what follows it is not Claude's going on.
  const outside = move.text === LANDING_UNSET ? "Nothing lands before that." : null;
  const kind = stuck?.kind ?? held?.say ?? (paused ? "Paused by you" : yours || outside ? "Yours to do" : "Claude rests");
  return (
    <StageRecord
      threadId={threadId}
      task={task}
      stage={stage}
      asks
      sign={held ? "stop" : paused ? "aside" : "you"}
      quiet={part.say === move.text || held || paused || stuck || yours ? [kind] : [kind, part.say]}
      question={yours ? yours.title : held || paused ? (next?.step.title ?? move.text) : move.text}
      why={stuck ? <span className="whitespace-pre-wrap">{stuck.why}</span> : yours ? yours.check && `Done when ${lowerFirst(yours.check)}` : held ? "The error is in its chat." : paused ? [paused.by, paused.why].filter(Boolean).join(" ") : headOf(task)}
      first={paused ? <StillRuns threadId={threadId} stands /> : null}
      bar={<SheetBar lines={[stuck?.foot ?? outside ?? (yours ? "Claude goes on once you press it." : goesOnSaid(task))]}>{stuck ? <Button kind="primary" onClick={() => openChat(threadId)}>Open the chat</Button> : <MoveAction threadId={threadId} task={task} move={move} />}</SheetBar>}
    />
  );
}

/** A task the user put off until a date, with nothing in it that asks them: it goes on by itself then. */
function UntilSheet({ threadId, task, stage, until, bringBack }: { threadId: string; task: Task; stage: StageId; until: number; bringBack: () => Promise<unknown> }) {
  const press = useAct();
  const { next } = progressOf(task.steps, hasLanded(task));
  return (
    <StageRecord
      threadId={threadId}
      task={task}
      stage={stage}
      sign="aside"
      quiet={["Put off by you"]}
      question={untilText(until)}
      why={next ? `Next is step ${next.number}: ${next.step.title}.` : headOf(task)}
      first={<StillRuns threadId={threadId} stands />}
      bar={<SheetBar error={press.error} lines={["It asks nothing of you before that."]}><Button kind="quiet" disabled={press.pending} onClick={() => press.run(bringBack)}>Bring it back</Button></SheetBar>}
    />
  );
}

function savedLine(first: First | null | undefined): string {
  if (!first) return "Nothing runs until you bring it back.";
  return `${first.metAt === null ? "First" : "It happened"}: ${first.text.replace(/\.$/, "")}.`;
}

/** A task saved for later, which never ran: what it is, the words that saved it, and the press that starts it. */
function SavedSheet({ threadId, task, stage, saved, bringBack }: { threadId: string; task: Task; stage: StageId; saved: Hold; bringBack: () => Promise<unknown> }) {
  const press = useAct();
  useMinute();
  return (
    <StageRecord
      threadId={threadId}
      task={task}
      stage={stage}
      sign="aside"
      quiet={[`Saved ${ago(saved.at)} ago, not started`]}
      question={headOf(task) ?? "You saved it for later"}
      why={saved.quote ? `You said: “${saved.quote}”` : null}
      bar={<SheetBar error={press.error} lines={[savedLine(task.asked?.first)]}><Button kind="quiet" disabled={press.pending} onClick={() => press.run(bringBack)}>Bring it back</Button></SheetBar>}
    />
  );
}

const TO_COME: Record<Exclude<ListTab, "message" | "intent">, string> = {
  build: "The work starts once you agree what you want",
  built: "The result comes here once the work is done",
  answer: "The answer comes here once Claude found it",
  land: "It lands here once you accept the work",
};
export const OVER: Record<Exclude<ListTab, "message" | "land">, string> = {
  intent: "What you asked for",
  build: "What was done",
  built: "What was checked",
  answer: "What Claude found",
};

function ComingSheet({ threadId, task, stage }: { threadId: string; task: Task; stage: keyof typeof TO_COME }) {
  return <Sheet calm sign="todo" quiet={["Not begun"]} question={TO_COME[stage]} bar={<AskFoot threadId={threadId} task={task} />} />;
}

function PastSheet({ threadId, task, part, stage }: { threadId: string; task: Task; part: Part; stage: StageId }) {
  const title = useTitle(threadId, task);
  // On a phone the column, which says what the task is for, is a press away: the sheet says it.
  const compact = useIsCompactViewport();
  const how = landedHow(task);
  const named = title ?? "It";
  const landed = how === null ? `${named} closed before it landed` : how === "Nothing to land" ? `${named} is done` : `${named} is ${lowerFirst(how)}`;
  return (
    <StageRecord
      threadId={threadId}
      task={task}
      stage={stage}
      over
      sign={part.mark}
      quiet={[part.say ?? part.name, stage === "land" && how !== null ? tookSaid(task.phases) : null].filter((each) => each !== null)}
      question={stage === "land" ? landed : stage === "built" && task.built ? reportTitle(task.built, provenLines(task)) : stage === "intent" && compact ? (headOf(task) ?? OVER.intent) : OVER[stage]}
      why={stage === "land" ? task.built?.body.outcome : stage === "answer" ? answerShown(task)?.artifact.body.answer : stage === "built" && task.built ? reportCounts(reportRows(task.built, provenLines(task))) : null}
      bar={<AskFoot threadId={threadId} task={task} />}
    />
  );
}

/** What a mechanic task did, and what it left undone. */
function FinishedSheet({ threadId, task, report, left }: { threadId: string; task: Task; report: string; left: readonly string[] }) {
  const close = useClose(threadId);
  const closed = useTaskClosed(threadId);
  const done = left.length === 0;
  const acts = task.decisions.filter((each) => each.status !== "withdrawn");
  return (
    <StageRecord
      threadId={threadId}
      task={task}
      stage="build"
      over
      sign={done ? "past" : "you"}
      quiet={[done ? "Done" : "Finished in part"]}
      question={done ? "It is done" : `${count(left.length, "thing")} left undone`}
      why={report}
      first={
        <>
          {done ? null : <SheetPart label="Left undone"><Claims>{left.map((each) => <ClaimRow key={each} state="unmet" claim={each} proof="Start a task for it." />)}</Claims></SheetPart>}
          {acts.length > 0 ? <SheetPart label="What you decided"><Claims>{acts.map((each) => <ClaimRow key={each.id} state="known" claim={each.why ?? each.question} />)}</Claims></SheetPart> : null}
        </>
      }
      end={close.left || close.error ? <CloseNotice left={close.left} error={close.error} /> : null}
      // Left undone, it waits on the user until they end it: nothing closes it by itself (stoppedShort).
      bar={done || closed ? <TellFoot threadId={threadId} /> : <><TellFoot threadId={threadId} /><SheetBar lines={["What is left stays undone, unless a new task takes it."]}><Button kind="primary" disabled={close.busy} onClick={close.press}>{close.label}</Button></SheetBar></>}
    />
  );
}

/** The sheet of one stage of the task, or of the small row selected under it. `moves` counts the user's presses on the page's rows. */
export function StageSheet({ threadId, task, stage, moves }: { threadId: string; task: Task; stage: ListTab; moves: number }) {
  const thread = useThreadState(threadId);
  const selected = useContext(RowSelector)?.selected ?? null;
  const parts = useParts(threadId, task);
  const part = parts.find((each) => each.opens === stage || each.key === stage) ?? parts[0]!;
  const put = useSetAside(threadId, task);
  const asked = useAsked(task, askIn(task, thread, stage), moves);
  const move = moveOf(task, thread);
  const own = selected === null ? null : ownSheetOf(task, parts, selected);
  if (own?.stage === "build") return <StepSheet threadId={threadId} task={task} index={own.index} step={own.step} />;
  if (own) return <LaterQuestion threadId={threadId} task={task} branch={own.branch} />;
  const inHand = part.mark === "you" || part.mark === "work" || part.mark === "wait" || part.mark === "stop" || part.mark === "aside";
  // The stage its report waited on is still in hand beside the last one: both say how it ended, with the two ways on.
  if (move.nobody === Nobody.closedThread && inHand) return <UnlandedSheet threadId={threadId} task={task} stage={stage as StageId} />;
  if (part.holdsFact && (move.fact === MoveFact.runs || move.fact === MoveFact.prompts)) return <CommandSheet threadId={threadId} task={task} move={move} stage={stage as StageId} />;
  if (asked) return <AskedSheet threadId={threadId} task={task} {...asked} />;
  // A pull request whose text differs from its draft is settled before anything else of the landing is read.
  const differs = stage === "land" && !thread.archived && !isDeferredHold(task.hold) ? task.opened.find((pull) => differsToSettle(pull)) : undefined;
  if (differs) return <DiffersSheet key={differs.url} threadId={threadId} task={task} pull={differs} differs={differsToSettle(differs)!} />;
  if (stage === "message") return null;
  if (stage === "answer" && readsReplaced(task)) return <ReplacedSheet threadId={threadId} task={task} />;
  if (task.kind === "mechanic" && task.finished) return <FinishedSheet threadId={threadId} task={task} report={task.finished.report} left={task.finished.left} />;
  const asks = thread.archived || isDeferredHold(task.hold) ? [] : asksOf(task, thread.working, thread.open);
  if (inHand && asks[0] && move.text !== CARD_IN_THREAD) return <HeldSheet threadId={threadId} task={task} part={part} stage={stage} first={asks[0].entry.kind} />;
  const free = stage === "land" && !thread.archived && !thread.working ? freeToMerge(task, move) : undefined;
  if (free) return <MergeSheet key={free.url} threadId={threadId} task={task} pull={free} />;
  const held = turnSaid({ move, turn: thread.turn });
  if (part.holdsFact && held && move.group !== "needs-you") return <TurnSheet threadId={threadId} task={task} move={move} said={held} stage={stage} />;
  if (inHand && move.group === "needs-you" && put.aside && !put.onWord) return <UntilSheet threadId={threadId} task={task} stage={stage} until={put.until} bringBack={put.bringBack} />;
  if (inHand && move.group === "waiting" && task.hold?.saved) return <SavedSheet threadId={threadId} task={task} stage={stage} saved={task.hold} bringBack={put.bringBack} />;
  if (inHand && move.text === CARD_IN_THREAD) return <CardSheet threadId={threadId} />;
  if (inHand && move.nobody) return <NobodySheet threadId={threadId} task={task} move={move} stage={stage} />;
  if (inHand && move.group === "needs-you" && (move.fact === MoveFact.rests || move.fact === MoveFact.unsaid)) return <RestSheet threadId={threadId} task={task} move={move} stage={stage} />;
  if (inHand && move.group === "needs-you") return <MoveSheet threadId={threadId} task={task} move={move} part={part} stage={stage} />;
  if (inHand && move.group === "working" && stage === "build" && task.swarm && partsLeft(task).length > 0) return <SwarmSheet threadId={threadId} task={task} swarm={task.swarm} />;
  if (inHand && move.group === "working") return <WorkSheet threadId={threadId} task={task} move={move} part={part} stage={stage} />;
  if (inHand && move.group === "waiting") return <WaitSheet threadId={threadId} task={task} move={move} stage={stage} />;
  if (part.mark === "todo" && stage !== "intent") return <ComingSheet threadId={threadId} task={task} stage={stage} />;
  return <PastSheet threadId={threadId} task={task} part={part} stage={stage} />;
}
