// The Evaluate tab: a report that waits, or a landing that stopped, on its sheet (asks/built.tsx). A report already
// decided, held or closed keeps its sections: the done-when lines, the departures from the plan, the checks, what is not
// done and the diagrams as built, the rest under For reference (BUILT_SECTIONS).
import { useIsChief } from "./chief";
import { useContext, type ReactNode } from "react";
import type { ExperimentalThreadTabProps } from "@get-bb/plugin-sdk/app";
import { cn } from "@/lib/utils";
import { LandStage, type BuiltArtifact, type Land, type Task } from "../model";
import { useClock, useNow, useTask, useTaskClosed } from "./data";
import { ClaudeNow } from "./NowView";
import { ClosedLine, PaneFrame, EmptyPane } from "./frame";
import { landingStages, landNowOf, landText, StageState, type LandNow, type StageRow } from "../read/landing";
import { showsRunning } from "../read/now";
import { agoAt, clockStep } from "../read/time";
import * as ui from "./ui";
import { Pane, type Band } from "./Pane";
import { briefOf } from "./Brief";
import { BUILT_SECTIONS, sectionsOf, withdrawnLine, type BuiltSection, type Shown } from "./sections";
import { builtItems, builtSections } from "./BuiltSections";
import { BuiltPage, leftOf } from "./BuiltPage";
import { RowSelector, useShortView } from "./panel";
import { HeldNote } from "./StageParts";
import { heldBy, type HeldBy } from "../read/held";
import { panesOf } from "../read/move";
import { provenLines } from "../read/interview";
import { doneWhenKey, DRIFTS_KEY, landingKey, landingRows, type StepRow } from "../read/workflow";
import { askSheet } from "./asks";

/** Where the plugin's landing on main stands: why Claude fixes it, or why it stopped on a closed task, whose session takes no press. */
function Landing({ land }: { land: Land }) {
  // A stop's detail ends with the land command's last lines: they keep their breaks.
  return <p className={cn("whitespace-pre-wrap [overflow-wrap:anywhere]", ui.type.body, ui.ink[1])}>{landText(land)}</p>;
}

/** The pictures and the approach, which the task page's view draws whole above the folded report, so the fold leaves them out. */
const ON_FRONT: ReadonlySet<BuiltSection> = new Set<BuiltSection>(["seen", "approach"]);

/** A report that waits is on its sheet whole. */
const NOTHING_MORE: Shown<BuiltSection> = { open: [], fold: [] };

/** A report's sections without the pictures and the approach. */
function withoutFront(shown: Shown<BuiltSection>): Shown<BuiltSection> {
  const kept = (section: { id: BuiltSection }) => !ON_FRONT.has(section.id);
  return { open: shown.open.filter(kept), fold: shown.fold.filter(kept) };
}

/** The report's band: it waits on the user, or who accepted it, or nothing is theirs. */
function bandOf(artifact: BuiltArtifact, attention: boolean): Band {
  if (attention) return { tone: "attention" };
  if (artifact.status !== "approved") return { tone: "muted" };
  if (artifact.by === "plugin") return { label: "Proceeds to the pull request drafts", tone: "success" };
  if (artifact.by === "chief") return { label: "The chief accepted it for you", tone: "success" };
  return { label: "You accepted it", tone: "success" };
}

function BuiltPane({
  onPage,
  brief,
  threadId,
  task,
  artifact,
  done,
  stages,
  held,
}: {
  /** The line that says a question holds the report, with what holds it; null when nothing does. */
  held: ReactNode;
  /** The stages of the landing on main, each the item of its row under Land. */
  stages: readonly StepRow[];
  brief: ReactNode;
  threadId: string;
  task: Task;
  artifact: BuiltArtifact;
  done: readonly string[];
  /** Whether it draws on the task page, which shows only what judges the work. */
  onPage: boolean;
}) {
  const { land } = task;
  // A closed task's session takes no decision: the report stays to read, and one line says why nothing is asked.
  const closed = useTaskClosed(threadId);
  const refused = closed && artifact.status === "waiting";
  const waiting = artifact.status === "waiting" && !closed && !held;
  const stopped = land?.state === "stopped" && !closed;
  // What waits on the user takes the new sheet, which draws the whole report, or the whole stop.
  const sheet = waiting || stopped ? askSheet("built", threadId, task) : null;
  const running = land && (land.state === "landing" || land.state === "blocked") ? land : null;
  const sentBack = artifact.status === "sent-back" && artifact.note ? artifact.note : null;
  const withdrawn = withdrawnLine(artifact);
  const band = bandOf(artifact, waiting || stopped);
  // The whole report: the side panel draws it, and the task page folds it under its own view, with no second decision.
  const report = (folded: boolean) => (
        <Pane
          lines
          brief={brief}
          lead={stages.length > 0 && !sheet ? <ui.Section label="Landing on main"><ui.StepList rows={stages} items /></ui.Section> : null}
          notice={
            running || sentBack || withdrawn ? (
              <>
                {/* A blocked landing says why; one that stopped is an ask; a landed one is the task's move. */}
                {running && running.state !== "landing" ? <Landing land={running} /> : null}
                {sentBack ? <p className={cn(ui.type.label, ui.ink[2])}>{artifact.by === "chief" ? "The chief asked" : "You asked"}: {sentBack}</p> : null}
                {withdrawn ? <ui.Text as="p" role="label" ink={2}>{withdrawn}</ui.Text> : null}
              </>
            ) : null
          }
          band={band}
          status={folded ? null : refused ? <ClosedLine /> : held}
          asks={!folded && sheet ? [{ key: "built", question: "", sheet }] : []}
          shown={waiting ? NOTHING_MORE : folded ? withoutFront(sectionsOf(BUILT_SECTIONS, artifact)) : sectionsOf(BUILT_SECTIONS, artifact)}
          items={builtItems(artifact)}
          draw={builtSections(threadId, artifact, done)}
        />
  );
  // On the task page the view leads with what judges the work; the whole report stays one press below it.
  if (onPage && waiting) return <PaneFrame>{sheet}</PaneFrame>;
  if (onPage) {
    return (
      <PaneFrame>
        <div className={cn("flex flex-col", ui.space.gap[8])}>
          {sheet}
          <BuiltPage
            threadId={threadId}
            artifact={artifact}
            done={done}
            decision={
              <>
                {/* The chief's acceptance is its line, with its reason, in the view. */}
                {band.tone === "success" && artifact.by !== "chief" ? <p className={cn(ui.type.label, ui.tone.ok)}>{band.label}</p> : null}
                {withdrawn ? <ui.Text as="p" role="label" ink={2}>{withdrawn}</ui.Text> : null}
                {sentBack ? <p className={cn(ui.type.body, ui.ink[1])}>{artifact.by === "chief" ? "The chief asked" : "You asked"}: {sentBack}</p> : null}
                {land && !sheet && (land.state === "stopped" || land.state === "blocked") ? <Landing land={land} /> : null}
                {refused ? <ClosedLine /> : held}
              </>
            }
            full={report(true)}
          />
        </div>
      </PaneFrame>
    );
  }
  return (
    <PaneFrame>
      {report(false)}
    </PaneFrame>
  );
}

/**
 * What the landing does now, at the top of the Land view: its title and time, the command and the last lines it printed, why it
 * stopped, and Claude's thread while the landing waits for Claude to rest or Claude fixes what stopped it.
 */
function LandNowView({ threadId, now }: { threadId: string; now: LandNow }) {
  const claude = now.kind === "wait" || now.kind === "fix";
  const { now: live, failed } = useNow(threadId, claude);
  const clock = useClock(clockStep(now.since !== null || (live !== null && showsRunning(live))));
  return (
    <div data-now="landing" className={cn("flex flex-col", ui.space.gap[6])}>
      <ui.Section label={now.title} trailing={now.since !== null ? agoAt(now.since, clock) : undefined}>
        <div className={cn("flex flex-col", ui.space.gap[2])}>
          {now.command ? <p className={cn("truncate", ui.type.code, ui.ink[3])}>{now.command}</p> : null}
          {now.lines.length > 0 ? <ui.Output>{now.lines.join("\n")}</ui.Output> : null}
          {/* A stop's detail ends with the command's last lines: they keep their breaks. */}
          {now.text ? <p className={cn("whitespace-pre-wrap [overflow-wrap:anywhere]", ui.type.body, ui.ink[1])}>{now.text}</p> : null}
          {now.kind === "fix" ? <ui.Text as="p" role="label" ink={3}>The plugin runs the landing again once Claude rests.</ui.Text> : null}
        </div>
      </ui.Section>
      {claude && live ? <ClaudeNow live={live} now={clock} /> : null}
      <ui.Failed reason={failed && `What Claude does now is not read: ${failed}`} />
    </div>
  );
}

/** What a landing stage says of what it did, or of where it stands when it kept no result. */
function stageSaid(row: StageRow): string {
  if (row.result) return `${row.result}.`;
  if (row.state === StageState.stopped) return "The landing stopped here.";
  if (row.state === StageState.skipped) return row.stage === LandStage.check ? "Skipped: this commit passed the check already." : "Skipped: the landing did not need it.";
  if (row.state === StageState.toCome) return "To come.";
  return "Done.";
}

/**
 * A landing stage under Now, pressed or the one the landing stopped in: what it did and for how long, the command it ran
 * and the last lines it printed; for the stage it stopped in, why on its first line, then the command's last lines.
 */
function StageView({ row, step, stop, held }: { row: StageRow; step: StepRow; stop: string | null; held: boolean }) {
  const said = held && row.state === StageState.stopped ? "The hold stopped the landing here." : stageSaid(row);
  const [cause, ...printed] = stop === null ? [said, ...row.lines] : stop.split("\n");
  return (
    <div data-item={step.key}>
      <ui.Section label={row.state === StageState.stopped && !held ? `${row.label}: it stopped` : row.label}>
        <div className={cn("flex flex-col", ui.space.gap[2])}>
          <ui.Lines>
            <ui.Line mark={<ui.RowMark state={step.state} />} trailing={step.trailing ? <span className={cn(ui.type.label, ui.type.mono, ui.ink[3])}>{step.trailing}</span> : undefined}>
              {cause}
              {row.command ? <span className={cn("block truncate", ui.type.code, ui.ink[3])}>{row.command}</span> : null}
            </ui.Line>
          </ui.Lines>
          {printed.length > 0 ? <ui.Output>{printed.join("\n")}</ui.Output> : null}
        </div>
      </ui.Section>
    </div>
  );
}

/** The Land view on the task page, for a landing on main: what the landing does now, and what is left. The list beside it holds the landing stages. */
export function LandOnMain({ threadId, task }: { threadId: string; task: Task }) {
  const selected = useContext(RowSelector)?.selected ?? null;
  const now = landNowOf(task);
  const closed = useTaskClosed(threadId);
  // A landing that stopped is the user's: its sheet says why, how far each stage got, and both ways out.
  const sheet = now?.kind === "stopped" && !closed ? askSheet("built", threadId, task) : null;
  const left = task.built ? leftOf(task.built, task.steps) : [];
  const rows = landingRows(task);
  const stages = landingStages(task);
  const running = rows.find((row) => row.state === "working");
  // The pressed landing stage shows under Now; with none pressed, or Land itself, the stage a landing stopped in. A hold
  // stops no stage: Now says why it waits.
  const held = now?.kind === "held";
  const fallback = selected === null || selected === "land" ? rows.find((row) => row.state === "stopped" && !held) : undefined;
  const pressed = rows.find((row) => row.key === selected) ?? fallback;
  const stage = pressed && pressed !== running ? stages.find((each) => landingKey(each.stage) === pressed.key) : undefined;
  // The stage the landing stopped in says why; Now then says only what comes next.
  const stop = stage?.state === StageState.stopped && !held ? (task.land?.detail ?? null) : null;
  const shown = now && stop !== null ? { ...now, text: null } : now;
  return (
    <PaneFrame>
      <div className={cn("flex flex-col", ui.space.gap[8])}>
        {/* A press on the running stage marks Now, which shows it in full. */}
        {sheet}
        {shown && !sheet ? (
          <div data-item={running?.key}>
            <LandNowView threadId={threadId} now={shown} />
          </div>
        ) : null}
        {pressed && stage && !sheet ? <StageView row={stage} step={pressed} stop={stop} held={held} /> : null}
        <ui.Section label="What is left">
          {left.length > 0 ? (
            <ui.Lines>
              {left.map((item, index) => (
                <ui.Line key={index}>{item}</ui.Line>
              ))}
            </ui.Lines>
          ) : (
            <p className={cn(ui.type.body, ui.ink[3])}>Nothing.</p>
          )}
        </ui.Section>
      </div>
    </PaneFrame>
  );
}

export function BuiltTab({ threadId }: ExperimentalThreadTabProps) {
  const task = useTask(threadId);
  // The short form holds the done-when lines and the departures; a check's row opens the whole report.
  const onPage = useShortView((key) => key === DRIFTS_KEY || (task?.built?.body.doneWhen.some((answer) => doneWhenKey(answer.line) === key) ?? false));
  if (task === undefined) return null;
  if (!task?.built) return <EmptyPane>Nothing is built yet.</EmptyPane>;
  const by: HeldBy | null = task.built.status === "waiting" ? heldBy(task) : null;
  return <BuiltPane held={by ? <HeldNote task={task} by={by} /> : null} onPage={onPage} threadId={threadId} task={task} artifact={task.built} brief={briefOf(task)} done={provenLines(task)} stages={task.landing === "main" && !task.reopened ? landingRows(task).map((row) => ({ ...row, opens: undefined })) : []} />;
}

export function useBuiltTabVisible({ threadId }: ExperimentalThreadTabProps): boolean {
  const isChief = useIsChief(threadId);
  return panesOf(useTask(threadId)).includes("built") && !isChief;
}
