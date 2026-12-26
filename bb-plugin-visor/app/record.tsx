// A stage's whole record on its sheet: what the user looks for stands on it, and what is looked up only when wanted is
// one row for each part at its end, one level deep. The sheet that waits on the user draws its own (app/asks): this is
// every other one, before the work, during it and after it.
import { useContext, type ReactNode } from "react";
import { useBbNavigate, useRpc } from "@get-bb/plugin-sdk/app";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../server";
import { BUILD_THIS, CheckingState, count, type AnswerArtifact, type BuiltArtifact, type Pull, type Step, type Task } from "../model";
import { headOf } from "../read/asked";
import { draftsLeft, isLive } from "../read/asks";
import { DECIDER } from "../read/decider";
import { standsOf } from "../read/brainstorm";
import { isAgreed, provenLines } from "../read/interview";
import { partsLeft } from "../read/split";
import { landingStages, landNowOf, StageState, stopOf } from "../read/landing";
import { answerShown, hasLanded, progressOf, pullCardLine, rowHint, stepTimeOf, THREAD_TURN_TEXT, threadTurnOf, waitsUntil } from "../read/move";
import { nameOf } from "../read/people";
import { stepProofOf } from "../read/proof";
import { plainWords } from "../read/spoken";
import { pullRowSaid } from "../read/wait";
import { doneWhenKey, pullKey, stepKey, type ListTab } from "../read/workflow";
import { AnswerProof, answerParts } from "./asks/agree";
import { SettledPart, useIntentParts } from "./asks/answer";
import { commandsPart, LandingStages, useReport } from "./asks/built";
import { DraftLetters } from "./asks/open";
import { usePlanParts } from "./asks/plan";
import { repliesPart } from "./asks/post";
import { LastCheck, Printed } from "./BuiltSections";
import { DecidedForYou } from "./DecidedLines";
import { usePeople } from "./data";
import { RowSelector } from "./panel";
import { withdrawnLine } from "./sections";
import { AfterTheParts, PartRows, partsFold, useSwarmParts } from "./swarm";
import { useDiffPart } from "./TaskDiff";
import { Button, ClaimRow, Claims, ExternalLink, Failed, Mark, ROW_LINK, RowPress, rhythm, Sheet, SheetCode, SheetPart, TextLink, useAct, Words, type FoldPart, type MarkName, type SheetSlots } from "./ui";

/** The kinds of record the chief decides that a sheet of the record shows. */
const CHIEF_KINDS = ["question", "plan", "built", "intent"] as const;

export type StageId = Exclude<ListTab, "message">;

/** A sheet of a stage: how it stands and its words, over the stage's record. */
export interface StageCard extends Pick<SheetSlots, "sign" | "quiet" | "question" | "why" | "end" | "bar"> {
  threadId: string;
  task: Task;
  stage: StageId;
  /** The stage is over: its steps stand beside what showed them. */
  over?: boolean;
  /** It waits on the user's press: its edge says so. */
  asks?: boolean;
  /** What stands first under the question, before the stage's record. */
  first?: ReactNode;
}

/** The sheet, with what its stage's record adds to it. */
function Card({ threadId, task, stage, over: _over, asks = false, first = null, proof, behind, ...slots }: StageCard & { proof: ReactNode; behind: readonly (FoldPart | null)[] }) {
  return <Sheet calm={!asks} {...slots} proof={<>{first}<Notes task={task} stage={stage} />{proof}{stage === "built" ? null : <DecidedForYou threadId={threadId} task={task} kinds={CHIEF_KINDS} />}</>} behind={behind} />;
}

export function StageRecord(props: StageCard) {
  const { task, stage } = props;
  const answer = answerShown(task);
  if (stage === "intent") return <IntentCard {...props} />;
  if (stage === "build") return <BuildCard {...props} />;
  if (stage === "built" && task.built) return <ReportCard {...props} artifact={task.built} />;
  if (stage === "answer" && answer) return <AnswerCard {...props} {...answer} />;
  if (stage === "land") return <LandCard {...props} />;
  return <Card {...props} proof={<Requirements task={task} />} behind={[]} />;
}

/** What sent this stage back to Claude, or took it back, in the words that did. */
function Notes({ task, stage }: { task: Task; stage: StageId }) {
  const held = { intent: [], build: [task.plan], built: [task.built], answer: [task.answer], land: [task.pulls, task.replies] }[stage];
  return held.map((artifact, index) => {
    if (!artifact) return null;
    const by = "by" in artifact && artifact.by !== "plugin" ? DECIDER[artifact.by] : DECIDER.user;
    if (artifact.status === "sent-back" && artifact.note) return <SheetPart key={index} label={`${by} asked for a change`}><Words>{artifact.note}</Words></SheetPart>;
    // The note of an approval goes with it: Claude takes it into the work.
    if (stage === "build" && artifact.status === "approved" && artifact.note) return <SheetPart key={index} label={`${by} added`}><Words>{artifact.note}</Words></SheetPart>;
    const withdrawn = withdrawnLine(artifact);
    return withdrawn ? <SheetPart key={index} label="Taken back"><Words>{withdrawn}</Words></SheetPart> : null;
  });
}

/** What the user asked for, each line beside what was seen once the work was reported. */
function Requirements({ task, over = false, label = over || task.built ? "What you asked for" : "It is done when" }: { task: Task; over?: boolean; label?: string }) {
  const lines = provenLines(task);
  const answers = task.built?.body.doneWhen ?? [];
  // One requirement in the words the sheet opens with is said already.
  const headed = [headOf(task), task.built?.body.outcome].map((text) => text?.replace(/\.$/, ""));
  if (lines.length === 0 || (lines.length === 1 && answers.length === 0 && headed.includes(lines[0]!.replace(/\.$/, "")))) return null;
  return (
    <SheetPart label={label} seen={answers.length > 0 ? "What was seen" : null}>
      <Claims>
        {lines.map((line, index) => {
          const answer = answers.find((each) => each.line === index + 1);
          return <ClaimRow key={index} item={answer ? doneWhenKey(answer.line) : undefined} state={answer ? (answer.met ? "seen" : "unmet") : "said"} claim={line} proof={answer && answer.proof !== line ? answer.proof : null} />;
        })}
      </Claims>
    </SheetPart>
  );
}

/** Lines that are said and claim no check. */
function Said({ label, lines }: { label: string; lines: readonly string[] }) {
  if (lines.length === 0) return null;
  return <SheetPart label={label}><Claims>{lines.map((line, index) => <ClaimRow key={index} state="said" claim={line} />)}</Claims></SheetPart>;
}

function IntentCard({ over = false, ...props }: StageCard) {
  const { threadId, task } = props;
  const understanding = task.interview?.understanding;
  // While the interview runs, what it settled is the page; once it is over, one part of it.
  const settles = !over && task.interview !== null;
  const [notWanted, touches] = [understanding?.notWanted ?? [], understanding?.touches ?? []];
  // An agreed intent's purpose is the task's own heading.
  const purpose = isAgreed(task.interview) ? (understanding?.purpose ?? null) : null;
  const behind = useIntentParts(threadId, task, { settled: settles, stands: standsOf({ purpose, done: provenLines(task), notWanted, touches }) });
  return (
    <Card
      {...props}
      proof={
        <>
          {settles ? <SettledPart threadId={threadId} interview={task.interview!} /> : null}
          <Requirements task={task} label="It is done when" />
          <Said label="Not wanted" lines={notWanted} />
          <Said label="It also touches" lines={touches} />
        </>
      }
      behind={behind}
    />
  );
}

export const STEP_MARK: Record<Step["state"], MarkName> = { todo: "todo", doing: "work", waiting: "wait", done: "ok" };

/** The task's steps, each beside what showed it works, or what will. A step in hand turns only while its task is at work. */
function StepRows({ task, over, works }: { task: Task; over: boolean; works: boolean }) {
  const selection = useContext(RowSelector);
  if (task.steps.length === 0) return null;
  const inHand = task.steps.findIndex((step) => step.state !== "done");
  const said = (step: Step, index: number): string | null => {
    const until = stepTimeOf(step, task.waits);
    if (until !== null && (over || index !== inHand)) return `${waitsUntil(until)}.`;
    if (over && step.afterLanding && step.state !== "done") return "After the merge.";
    if (step.state === "done") return stepProofOf(step, task.kind === "answer").did;
    // What the step in hand waits on stands over the list.
    if (step.state === "waiting" && index === inHand) return null;
    if (step.state === "waiting") return step.waitsOnName ?? step.note;
    return step.state === "doing" ? (works ? "Now" : "Begun, not done") : null;
  };
  const rows = (steps: readonly Step[], first: number) => (
    <Claims>
      {steps.map((step, at) => {
        const index = first + at;
        return (
          <ClaimRow
            key={index}
            mark={<Mark name={step.state === "doing" && !works ? "here" : STEP_MARK[step.state]} />}
            claim={over && selection ? <RowPress onClick={() => selection.select(stepKey(index))}>{plainWords(step.title)}</RowPress> : step.title}
            proof={said(step, index)}
          />
        );
      })}
    </Claims>
  );
  if (over) return <SheetPart table label={task.steps.length === 1 ? "The step" : "The steps"} seen="What showed it works">{rows(task.steps, 0)}</SheetPart>;
  // The steps the landing waits for, in the count every "step 2 of 5" reads, then the ones that run after it.
  const { total } = progressOf(task.steps, hasLanded(task));
  const later = task.steps.slice(total);
  return (
    <>
      {total > 0 ? <SheetPart label={total === 1 ? "The step" : `The ${total} steps`}>{rows(task.steps.slice(0, total), 0)}</SheetPart> : null}
      {later.length > 0 ? <SheetPart label="After the landing">{rows(later, total)}</SheetPart> : null}
    </>
  );
}

/** The questions Claude withdrew, each with why it no longer applies. */
function withdrawnPart({ decisions }: Task): FoldPart | null {
  const gone = decisions.filter((each) => each.status === "withdrawn");
  if (gone.length === 0) return null;
  return {
    title: "Questions Claude withdrew",
    holds: count(gone.length, "question"),
    body: <Claims>{gone.map((each) => <ClaimRow key={each.id} state="said" claim={each.plain ?? each.question} proof={each.why} />)}</Claims>,
  };
}

function BuildCard({ over = false, ...props }: StageCard) {
  const { threadId, task } = props;
  const plan = usePlanParts(threadId, task);
  const parts = useSwarmParts(task);
  // The lead's own steps come once every part is in: before that, its parts are the work.
  const swarms = partsLeft(task).length > 0;
  // Once a report exists, the diff is its proof and stands with it. An answer task changes no repo.
  const diff = useDiffPart(threadId, task.kind === "change" && !task.built && (task.steps.length > 0 || task.plan !== null));
  // Once it passed, the Evaluate stage holds it.
  const { checking } = task;
  const check: FoldPart | null = checking && checking.state !== CheckingState.passed ? { title: "The last check", holds: checking.state === CheckingState.running ? "It runs now" : "It stopped the report", body: <LastCheck checking={checking} /> } : null;
  return (
    <Card
      {...props}
      // Beside the sheet, the stages list the steps still to do; on a phone, where the sheet has the whole screen, it lists them.
      proof={swarms ? <><SheetPart label="The parts"><PartRows parts={parts} /></SheetPart>{over ? null : <AfterTheParts />}</> : over ? <StepRows task={task} over works={false} /> : <div className={cn("flex flex-col empty:hidden md:hidden", rhythm.part)}><StepRows task={task} over={false} works={props.sign === "work"} /></div>}
      behind={[check, swarms ? null : partsFold(parts), ...plan, withdrawnPart(task), diff]}
    />
  );
}

function ReportCard({ artifact, ...props }: StageCard & { artifact: BuiltArtifact }) {
  const { proof, behind } = useReport(props.threadId, props.task, artifact, false);
  return <Card {...props} proof={proof} behind={behind} />;
}

function AnswerCard({ artifact, done, replaced, ...props }: StageCard & { artifact: AnswerArtifact; done: readonly string[]; replaced: boolean }) {
  const { threadId, task } = props;
  const change = artifact.body.change;
  return (
    <Card
      {...props}
      proof={
        <>
          {!replaced && artifact.status === "approved" && change ? <AgreedBuild threadId={threadId} artifact={artifact} change={change} /> : null}
          <AnswerProof threadId={threadId} task={task} artifact={artifact} done={done} />
        </>
      }
      behind={answerParts(threadId, task, artifact, done)}
    />
  );
}

/** An agreed answer's change: Build this starts a change task that carries the answer, and once started the sheet links to it. */
function AgreedBuild({ threadId, artifact, change }: { threadId: string; artifact: AnswerArtifact; change: string }) {
  const rpc = useRpc<typeof rpcContract>();
  const navigate = useBbNavigate();
  const press = useAct();
  // Once the task started, the press stays at work until the answer names its thread.
  const sent = press.pending || press.doneOn();
  const started = artifact.buildThread;
  return (
    <SheetPart label="The change it leads to">
      <Words>{change}</Words>
      {started ? (
        <div><TextLink onClick={() => navigate.toThread(started)}>Open the task that builds it</TextLink></div>
      ) : (
        <div><Button pending={sent} disabled={sent} onClick={() => press.run(() => rpc.call("answer_build", { threadId, version: artifact.version }), { keep: true })}>{BUILD_THIS}</Button></div>
      )}
      <Failed reason={press.error} />
    </SheetPart>
  );
}

/** The pull requests the task opened, the live ones first: each beside who has it, or how it ended, then its open conversations. */
function PullRows({ task }: { task: Task }) {
  const { people } = usePeople();
  if (task.opened.length === 0) return null;
  const ended = (pull: Pull) => !isLive(pull);
  return (
    <SheetPart label={task.opened.length === 1 ? "Its pull request" : `Its ${task.opened.length} pull requests`}>
      <Claims>
        {[...task.opened].sort((one, other) => Number(ended(one)) - Number(ended(other))).flatMap((pull) => {
          const said = pullRowSaid(task, pull, people);
          return [
            <ClaimRow
              key={pull.url}
              item={pullKey(pull)}
              mark={<Mark name={pull.state === "merged" ? "past" : pull.state === "closed" ? "bad" : "wait"} />}
              claim={<><a href={pull.url} target="_blank" rel="noreferrer" className={ROW_LINK}>{said.name}</a>{said.about ? `: ${said.about}` : null}</>}
              proof={[said.state ?? `${pullCardLine(pull).text}.`, rowHint(pull)].filter(Boolean).join(" ")}
            />,
            ...(ended(pull) ? [] : pull.comments).map((thread) => (
              <ClaimRow
                key={thread.thread}
                state="unchecked"
                claim={<>A conversation is open: <ExternalLink url={thread.url} dense>{thread.where}</ExternalLink></>}
                proof={`By ${nameOf(people, thread.author)}, ${THREAD_TURN_TEXT[threadTurnOf(thread, pull.repo, task.replies)]}`}
              />
            )),
          ];
        })}
      </Claims>
    </SheetPart>
  );
}

/** What the landing on main does now, or why it stopped, with the last lines its command printed. */
function LandingNow({ task }: { task: Task }) {
  const now = landNowOf(task);
  if (!now || now.kind === "landed" || now.kind === "wait") return null;
  if (now.kind === "stage") return now.command ? <SheetPart label="What runs now"><Printed command={now.command} output={now.lines.join("\n")} /></SheetPart> : null;
  const { cause, printed } = stopOf(now.text ?? "");
  return (
    <SheetPart label={now.kind === "fix" ? "What stopped it, which Claude fixes" : "Why it stopped"}>
      <Words>{cause}</Words>
      {printed ? <SheetCode>{printed}</SheetCode> : null}
    </SheetPart>
  );
}

/** What is left once it landed: the real-system changes not made, the steps not done yet, and the work for later. */
function leftOf({ built, steps }: Task): string[] {
  if (!built) return [];
  const pending = built.after.filter((title) => !steps.some((step) => step.title === title && step.state === "done"));
  return [...built.body.notDone, ...pending.map((title) => `After it lands: ${title}`), ...built.body.followUps.map((line) => `Later: ${line}`)];
}

function LandCard({ over = false, ...props }: StageCard) {
  const { task } = props;
  const { people } = usePeople();
  const stages = task.land !== null && !task.reopened ? landingStages(task) : [];
  const onMain = stages.length > 0;
  const drafts = draftsLeft(task);
  return (
    <Card
      {...props}
      proof={
        <>
          <LandingNow task={task} />
          <PullRows task={task} />
          {onMain && !over ? <SheetPart label="How far it got"><LandingStages task={task} /></SheetPart> : null}
          {task.opened.length === 0 || over ? <Requirements task={task} over={over} /> : null}
          {over ? <Said label="What is left" lines={leftOf(task)} /> : null}
        </>
      }
      behind={[
        over && stages.some((row) => row.state !== StageState.skipped) ? { title: "How it landed", body: <LandingStages task={task} over /> } : null,
        commandsPart(task),
        task.replies ? repliesPart(task.replies, people) : null,
        drafts.length > 0 ? { title: "The drafts", holds: count(drafts.length, "pull request"), body: <DraftLetters task={task} drafts={drafts} /> } : null,
      ]}
    />
  );
}
