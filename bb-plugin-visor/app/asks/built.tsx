// Finished work on the sheet: the gap in the question, then each requirement beside what was seen, the ones not met
// first (read/report.ts). Its two presses weigh the same: neither a gap nor a fix is the plugin's to prefer. The same
// file draws a landing that stopped: let Claude fix it, or try again as it is.
import { useState, type ReactNode } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../../server";
import { userPhaseSince } from "../../read/overview";
import { count, itemKey, recordKindSchema, runsNoCheck, threadWaits, type BuiltArtifact, type Swarm, type Land, type Task } from "../../model";
import { acceptConfirm, LAND_CONFIRM } from "../../read/asks";
import { headOf } from "../../read/asked";
import { didFor } from "../../read/decider";
import { landingStages, plainCause, stageSaid, StageState, stopOf, waysOut, type StageRow } from "../../read/landing";
import { openRows, reportChange, type ReportChange } from "../../read/changed";
import { doneLines, provenLines } from "../../read/interview";
import { drawnOf, drawsAny } from "../../read/mermaid";
import { acceptLabel, builtDecideInput, unmetOf } from "../../read/presses";
import { acceptFollows, reportCounts, reportQuestion, reportRows, Standing, uncitedPictures, type ReportRow, type RequirementRow } from "../../read/report";
import { clockOf, lastedFor } from "../../read/time";
import { checkKey, doneWhenKey, DRIFTS_KEY, landingKey } from "../../read/workflow";
import { Checks, Choices, Media, Printed, Reviewed, TryIt } from "../BuiltSections";
import { DecidedForYou } from "../DecidedLines";
import { notesOf, useChangeState } from "../change";
import { useMinute, useRead } from "../data";
import { ago, Reading } from "../frame";
import { ShowBack } from "../ShowAction";
import { Diagrams } from "../Structure";
import { partsFold, useSwarmParts } from "../swarm";
import { useDiffPart } from "../TaskDiff";
import { Behind, Button, ClaimRow, Claims, Mark, NoteField, PartsLine, PressOver, Sheet, SheetBar, SheetChoice, SheetCode, SheetItems, SheetPart, SheetQuestion, sheetInk, space, useAct, Words, type FoldPart, type Loud } from "../ui";
import { upperFirst } from "../../read/move";
import { undone, useHoldsRow, useQuietLine, useWorkName, warned } from "./parts";
import type { AskSheet } from "./sheet";

const ACCEPT = "accept";
const SEND_BACK = "send-back";

/** Whether a revert undoes the work, as its plan says it; null for work with no plan. */
function undoOf(task: Task): Loud | null {
  const risk = task.plan?.body.risk;
  if (!risk) return null;
  if (risk.reversible) return undone("A revert undoes it");
  return warned();
}

/** What nobody checked of a requirement: each part that could not run on the laptop, or no run and no picture of it. */
function uncheckedWhy({ claim, state }: RequirementRow): string[] {
  if (state === Standing.seen) return [];
  if (claim.cannot.length > 0) return claim.cannot.map((why) => `Not checked: ${why}`);
  if (state === Standing.unmet) return [];
  return [claim.tests.length > 0 ? "Not checked by eye: only a test ran." : "Not checked: no proof is attached."];
}

/** The longest proof that is not a plain line and still reads beside its requirement: about four lines of that column. */
const SHORT_PROOF = 160;

/** What shows a requirement: the plain line, its pictures, and what the session ran in a fold. */
function RequirementProof({ row, draw }: { row: RequirementRow; draw: (pictures: RequirementRow["pictures"]) => ReactNode }) {
  const { claim, pictures, state } = row;
  // An old record's log sentence folds away, but never why a requirement is not met.
  const told = claim.shown ?? (claim.raw && (state === Standing.unmet || claim.raw.length <= SHORT_PROOF) ? claim.raw : null);
  // A proof that only repeats the requirement shows nothing.
  const said = told === row.text ? null : told;
  return (
    <div className={cn("flex flex-col", space.gap[2])}>
      {said ? <p className={state === Standing.unmet ? sheetInk[1] : undefined}>{said}</p> : null}
      {uncheckedWhy(row).map((why, index) => <p key={index} className={sheetInk[1]}>{why}</p>)}
      {pictures.length > 0 ? draw(pictures) : null}
      {claim.strongest?.kind === "picture" && pictures.length === 0 ? <p data-picture-elsewhere>Its picture shows under a line above.</p> : null}
    </div>
  );
}

/** Draws a report's pictures from its thread's storage. The words are known before the folder is read: a row never waits for its picture. */
function usePictures(threadId: string, media: BuiltArtifact["body"]["media"]) {
  const rpc = useRpc<typeof rpcContract>();
  const pictured = media.length > 0;
  const read = useRead(() => (pictured ? rpc.call("storage_root", { threadId }) : Promise.resolve({ root: "" })), [rpc, threadId, pictured]);
  return (pictures: BuiltArtifact["body"]["media"]) => <Reading read={read} what="The pictures">{({ root }) => <Media bare threadId={threadId} media={pictures} root={root} />}</Reading>;
}

/** Each requirement beside what was seen of it. */
export function SeenRows({ threadId, artifact, rows }: { threadId: string; artifact: BuiltArtifact; rows: readonly ReportRow[] }) {
  const draw = usePictures(threadId, artifact.body.media);
  return rows.map((row, index) =>
    row.kind === "requirement" ? (
      <ClaimRow key={`line-${row.answer.line}`} state={row.state} item={doneWhenKey(row.answer.line)} claim={row.text} proof={<RequirementProof row={row} draw={draw} />} />
    ) : (
      <ClaimRow key={`note-${index}`} state={row.state} claim={row.text} proof={<p className={sheetInk[1]}>{row.said}</p>} />
    ),
  );
}

/** What the work differs in, as rows beside the requirements. The first is the item of the list's row for them. */
const driftRows = (drifts: readonly { text: string; why: string }[], listed = true) =>
  drifts.map(({ text, why }, index) => <ClaimRow key={text} item={listed && index === 0 ? DRIFTS_KEY : undefined} state="said" claim={text} proof={why} />);

/**
 * A report that came back, for what is new in it: the lines that changed since the one the user decided, then those
 * still not met or not checked. The rest is as they know it, behind one fold.
 */
function ChangedRows({ threadId, artifact, change, differs, rest }: { threadId: string; artifact: BuiltArtifact; change: ReportChange; differs: string; rest: ReactNode }) {
  const open = openRows(change.rows.same);
  const holdsRow = useHoldsRow();
  const newDrifts = change.drifts.changed.length > 0;
  const known = change.rows.same.filter((row) => !open.includes(row));
  const holds = [known.length > 0 ? count(known.length, "requirement") : null, change.drifts.same.length > 0 ? count(change.drifts.same.length, "difference") : null].filter((each) => each !== null);
  return (
    <>
      {change.count > 0 ? (
        <SheetPart label="Changed since you read it" seen="What was seen">
          <Claims>
            <SeenRows threadId={threadId} artifact={artifact} rows={change.rows.changed} />
            {driftRows(change.drifts.changed)}
          </Claims>
        </SheetPart>
      ) : null}
      {open.length > 0 ? <SheetPart label="Still not met, or not checked" seen="What was seen"><Claims><SeenRows threadId={threadId} artifact={artifact} rows={open} /></Claims></SheetPart> : null}
      <Behind
        parts={[
          {
            title: "The same as before",
            holds: upperFirst(holds.join(", ")) || null,
            open: holdsRow([...known.flatMap((row) => (row.kind === "requirement" ? [doneWhenKey(row.answer.line)] : [])), ...(newDrifts ? [] : [DRIFTS_KEY])]),
            body: (
              <>
                {known.length > 0 ? <Claims><SeenRows threadId={threadId} artifact={artifact} rows={known} /></Claims> : null}
                {change.drifts.same.length > 0 ? <SheetPart label={differs}><Claims>{driftRows(change.drifts.same, !newDrifts)}</Claims></SheetPart> : null}
                {rest}
              </>
            ),
          },
        ]}
      />
    </>
  );
}

/** What a report that came back says under its question: what the user asked, and how much changed. */
function changeSaid({ note, count: many }: ReportChange): ReactNode {
  const changed = many === 0 ? "Nothing in it changed since you read it." : `${upperFirst(count(many, "thing"))} changed since you read it.`;
  return <>{note ? <>You asked: <b className={cn("font-semibold", sheetInk[1])}>{note}</b>. </> : null}{changed}</>;
}

/** Lines the user reads and decides nothing on, each with its reason when it has one. */
function Told({ label, items, item, toCome = false }: { label: string; items: readonly { text: string; why?: string }[]; item?: string; toCome?: boolean }) {
  if (items.length === 0) return null;
  return (
    <div data-item={item}>
      <SheetPart label={label}>
        <Claims>{items.map(({ text, why }, index) => <ClaimRow key={index} state="said" mark={toCome ? <Mark name="todo" /> : null} claim={text} proof={why} />)}</Claims>
      </SheetPart>
    </div>
  );
}

/** The whole test run of a swarm, which ran on the branch that holds every part: each run that failed and what it found, then each repo's check and how it ended. */
function WholeRun({ ran, failed }: Pick<BuiltArtifact, "ran"> & { failed: Swarm["failedRuns"] }) {
  const runs = ran.filter((check) => !runsNoCheck(check.command));
  if (runs.length === 0) return null;
  return (
    <SheetPart label="The whole test run">
      <Claims>
        {failed.map((run) => (
          <ClaimRow key={run.at} state="said" claim={`A run failed${runs.length > 1 ? ` in ${run.repo}` : ""}, and was fixed`} proof={<>At {clockOf(run.at)}. It ended with: {run.line}</>} />
        ))}
        {runs.map((check) => (
          <ClaimRow
            key={check.repo}
            state={check.exit === 0 ? "seen" : "unmet"}
            claim={`${check.exit === 0 ? "Every check passed" : "It failed"}${runs.length > 1 ? ` in ${check.repo}` : ""}`}
            proof={`At ${clockOf(check.at)}, on the branch that holds every part.`}
          />
        ))}
      </Claims>
    </SheetPart>
  );
}

/** The checks behind the sheet, by name and how they went. */
function checksSaid({ body, ran }: BuiltArtifact): Pick<FoldPart, "title" | "holds"> {
  if (ran.length + body.checks.length === 0) return { title: "What the reviewers said", holds: count(body.reviewedBy.length, "reviewer") };
  const failed = ran.filter((check) => check.exit !== 0).length + body.checks.filter((check) => !check.passed).length;
  return { title: "Every check that ran", holds: failed > 0 ? `${failed} failed` : "All passed" };
}

/** What the session ran for each requirement and what it printed, with its own long words where the row holds a plain line. */
function ranPart(rows: readonly ReportRow[]): FoldPart | null {
  const requirements = rows.filter((row): row is RequirementRow => row.kind === "requirement");
  const kept = requirements.flatMap((row) => {
    const raw = row.state === Standing.unmet || (row.claim.raw?.length ?? 0) <= SHORT_PROOF ? null : row.claim.raw;
    const ran = row.answer.evidence.flatMap((each) => (each.kind === "run" || each.kind === "test" ? [each] : []));
    return raw || ran.length > 0 ? [{ row, raw, ran }] : [];
  });
  if (kept.length === 0) return null;
  return {
    title: "What ran, and what it printed",
    holds: count(kept.length, "requirement"),
    body: kept.map(({ row, raw, ran }) => {
      const printed = <>{raw ? <Words>{raw}</Words> : null}{ran.map((each, index) => <Printed key={index} command={each.command} output={each.output} />)}</>;
      // One requirement is the one the user just read: only among several does each need its name.
      return kept.length === 1 ? <SheetItems key={row.answer.line}>{printed}</SheetItems> : <SheetPart key={row.answer.line} label={row.text}>{printed}</SheetPart>;
    }),
  };
}

function ReportBar({ threadId, task, artifact }: { threadId: string; task: Task; artifact: BuiltArtifact }) {
  const rpc = useRpc<typeof rpcContract>();
  const press = useAct();
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState("");
  const typed = note.trim();
  const unmet = unmetOf(artifact);
  const confirm = acceptConfirm(task.landing === "main", unmet);
  const armed = press.armedOn(ACCEPT);
  const unsent = notesOf(useChangeState(threadId)).length;
  const decide = (decision: "approve" | "send-back", words: string | null, showId?: string) =>
    rpc.call("built_decide", { ...builtDecideInput(threadId, artifact, decision, words), ...(showId ? { showId } : {}) });
  const accept = () => (confirm ? press.confirm(() => decide("approve", null), { key: ACCEPT }) : press.run(() => decide("approve", null), { key: ACCEPT }));
  if (asking) {
    return (
      <SheetBar
        field={<NoteField autoFocus value={note} onChange={(event) => setNote(event.target.value)} placeholder="What to change" aria-label="Note" />}
        lines={["Claude fixes it, then asks you again."]}
        error={press.error}
        quiet={
          <>
            <Button kind="quiet" disabled={press.pending} onClick={() => { setAsking(false); press.reset(); }}>Never mind</Button>
            <ShowBack threadId={threadId} note={typed} clearNote={() => setNote("")} sendBack={(words, showId) => decide("send-back", words, showId)} disabled={press.pending} />
          </>
        }
      >
        <Button kind="primary" pending={press.pendingOn(SEND_BACK)} disabled={press.pending || typed === ""} onClick={() => press.run(() => decide("send-back", typed), { key: SEND_BACK })}>
          Send it back
        </Button>
      </SheetBar>
    );
  }
  return (
    <SheetBar both lines={unsent > 0 ? [`${count(unsent, "note")} on the change ${unsent === 1 ? "is" : "are"} not sent. Send ${unsent === 1 ? "it" : "them"} from the change.`] : []} error={press.error}>
      <Button disabled={press.pending} onClick={() => { setAsking(true); press.reset(); }}>
        <PressOver label="Ask for changes" follows="Claude fixes it, then asks you again" />
      </Button>
      <Button disabled={press.pending} onClick={accept}>
        <PressOver label={acceptLabel(task.landing, unmet)} working={press.pendingOn(ACCEPT)} follows={acceptFollows(task.landing, task.swarm !== null)} armed={confirm ? { shown: armed, text: confirm } : null} />
      </Button>
    </SheetBar>
  );
}

/** All of a report but its question and its press: what stands on its sheet, and the parts behind it. The sheet that waits and the calm one after it draw the same. */
export function useReport(threadId: string, task: Task, artifact: BuiltArtifact, fresh: boolean): { proof: ReactNode; behind: readonly (FoldPart | null)[]; rows: readonly ReportRow[]; change: ReportChange | null } {
  const { body, version, after } = artifact;
  const done = provenLines(task);
  const rows = reportRows(artifact, done);
  const parts = body.structure.at(-1)?.elements ?? [];
  // What changed since the user last read it is news only while it waits on them.
  const change = fresh ? reportChange(artifact, done) : null;
  const uncited = usePictures(threadId, body.media)(uncitedPictures(body));
  const holdsRow = useHoldsRow();
  const swarm = useSwarmParts(task);
  const differs = task.swarm ? "Differs from the split" : "Differs from the plan";
  const diff = useDiffPart(threadId);
  const touched = parts.length > 0 ? <SheetPart label="What changed"><PartsLine parts={parts} /></SheetPart> : null;
  // The steps after the landing that are done since are on the task's Build.
  const pending = after.filter((title) => !task.steps.some((step) => step.title === title && step.state === "done"));
  const checked = artifact.ran.length > 0 || body.checks.length > 0;
  // The sheet's own words, and what the task is for, stand on the page already.
  const said = [body.outcome, ...body.approach].filter((text) => text !== headOf(task));
  return {
    rows,
    change,
    proof: (
      <>
        {change || rows.length === 0 ? null : (
          <SheetPart label="What you asked for" seen="What was seen"><Claims><SeenRows threadId={threadId} artifact={artifact} rows={rows} /></Claims></SheetPart>
        )}
        {change ? (
          <ChangedRows
            threadId={threadId}
            artifact={artifact}
            change={change}
            differs={differs}
            rest={<>{change.sameParts ? touched : null}<Told label="Could come later" items={change.followUps.same.map((text) => ({ text }))} /></>}
          />
        ) : null}
        {uncitedPictures(body).length > 0 ? <SheetPart label="Also seen">{uncited}</SheetPart> : null}
        {change ? null : <Told label={differs} items={body.drifts} item={DRIFTS_KEY} />}
        <DecidedForYou threadId={threadId} task={task} kinds={recordKindSchema.options} item={itemKey("built", version)} />
        {task.swarm ? <WholeRun ran={artifact.ran} failed={task.swarm.failedRuns} /> : null}
        {change?.sameParts ? null : touched}
        <Told label="Left for after the merge" items={pending.map((text) => ({ text }))} toCome />
        <Told label="Could come later" items={(change ? change.followUps.changed : body.followUps).map((text) => ({ text }))} />
      </>
    ),
    behind: [
      partsFold(swarm),
      said.length === 0 && !drawsAny(body) ? null : { title: "How it was done", holds: drawsAny(body) ? drawnOf(body) : null, body: <><SheetItems>{said.map((text, index) => <Words key={index}>{text}</Words>)}</SheetItems>{drawsAny(body) ? <Diagrams body={body} requirements={doneLines(task)} built /> : null}</> },
      body.tryIt.length > 0 ? { title: "Try it yourself", holds: `In ${count(body.tryIt.length, "step")}`, body: <TryIt actions={body.tryIt} /> } : null,
      checked || body.reviewedBy.length > 0
        ? {
            ...checksSaid(artifact),
            open: holdsRow(artifact.ran.map((_, index) => checkKey(index))),
            body: (
              <>
                {checked ? <Checks artifact={artifact} /> : null}
                {body.reviewedBy.length === 0 ? null : checked ? <SheetPart label="What the reviewers said"><Reviewed body={body} /></SheetPart> : <Reviewed body={body} />}
              </>
            ),
          }
        : null,
      ranPart(rows),
      body.internals.length > 0 ? { title: "Small choices", holds: `${body.internals.length}, with ${body.internals.length === 1 ? "its reason" : "their reasons"}`, body: <Choices items={body.internals} /> } : null,
      diff,
    ],
  };
}

function ReportSheet({ threadId, task, artifact }: { threadId: string; task: Task; artifact: BuiltArtifact }) {
  const { version } = artifact;
  const quiet = useQuietLine("Finished work", userPhaseSince(task), version > 1 ? `Version ${version}` : null, undoOf(task));
  const name = useWorkName(threadId, task);
  const { proof, behind, rows, change } = useReport(threadId, task, artifact, true);
  const counts = reportCounts(rows);
  return (
    <Sheet
      quiet={quiet}
      question={reportQuestion(rows, name)}
      why={change ? <><p>{changeSaid(change)}</p><p>{counts}</p></> : counts}
      proof={proof}
      behind={behind}
      bar={<ReportBar key={version} threadId={threadId} task={task} artifact={artifact} />}
    />
  );
}

/** How a landing stage stands on the sheet. */
const STAGE: Record<StageState, "seen" | "unmet" | "said"> = {
  [StageState.done]: "seen",
  [StageState.now]: "said",
  [StageState.stopped]: "unmet",
  [StageState.skipped]: "said",
  [StageState.toCome]: "said",
};

/** How far each stage of a landing got; once it is over, only what ran says anything. */
export function LandingStages({ task, over = false }: { task: Task; over?: boolean }) {
  return <Claims>{landingStages(task).filter((row) => !over || row.state !== StageState.skipped).map((row) => <StageRowOf key={row.stage} row={row} />)}</Claims>;
}

/** What the landing's stages ran, and what each printed last; null when none ran a command. What the stage it stopped in printed is the stop's own. */
export function commandsPart(task: Task): FoldPart | null {
  const ran = landingStages(task).filter((row) => row.command);
  if (ran.length === 0) return null;
  return {
    title: "What the landing ran",
    holds: count(ran.length, "command"),
    body: ran.map((row) => {
      const printed = <Printed command={row.command!} output={row.state === StageState.stopped ? "" : row.lines.join("\n")} />;
      return ran.length === 1 ? <SheetItems key={row.stage}>{printed}</SheetItems> : <SheetPart key={row.stage} label={row.label}>{printed}</SheetPart>;
    }),
  };
}

function StageRowOf({ row }: { row: StageRow }) {
  return (
    <ClaimRow
      state={STAGE[row.state]}
      mark={row.state === StageState.now ? <Mark name="work" /> : row.state === StageState.toCome ? <Mark name="todo" /> : null}
      item={landingKey(row.stage)}
      claim={row.label}
      proof={[stageSaid(row), row.ms !== null && row.ms > 0 ? `It took ${lastedFor(row.ms)}.` : null].filter(Boolean).join(" ") || null}
    />
  );
}

function StoppedSheet({ threadId, task, land }: { threadId: string; task: Task; land: Land }) {
  useMinute();
  const rpc = useRpc<typeof rpcContract>();
  const press = useAct();
  const [choice, setChoice] = useState<number | null>(null);
  const { cause, printed, log } = stopOf(land.detail ?? "");
  const { ways, recommended } = waysOut(land);
  const chosen = choice === null ? null : ways[choice]!;
  // Tied to another task's fix, the landing runs again by itself once that fix landed.
  const [fix] = threadWaits(task.waits);
  const waits = fix ? `It tries again by itself once ${fix.onName ?? "the task it waits on"} lands.` : null;
  const armed = press.armedOn();
  // Once the landing runs again, the press stays at work until the task says where it stands.
  const sent = press.pending || press.doneOn();
  return (
    <Sheet
      quiet={[fix ? "Stopped, waits on a fix" : "Stopped", ago(land.at)]}
      question={cause ? `Not merged: ${plainCause(cause, task.built?.ran.map((check) => check.repo) ?? [])}` : "Not merged: the landing stopped"}
      why={`${didFor(task.built && task.built.by !== "plugin" ? task.built.by : "user", "accepted this work")}. It stopped on its way to main, after ${land.tries === 1 ? "1 try" : `${land.tries} tries`}.`}
      choice={
        <SheetQuestion>
          <SheetChoice
            label="What now?"
            options={ways}
            recommended={recommended}
            choice={choice}
            locked={sent}
            onChoose={(index) => {
              setChoice(index);
              if (armed) press.reset();
            }}
          />
        </SheetQuestion>
      }
      proof={
        <>
          {printed || log ? (
            <SheetPart label="What it printed last">
              {printed ? <SheetCode>{printed}</SheetCode> : null}
              {log ? <Words quiet>All of it: {log}</Words> : null}
            </SheetPart>
          ) : null}
          <SheetPart label="How far it got">
            <LandingStages task={task} />
          </SheetPart>
        </>
      }
      behind={[commandsPart(task)]}
      bar={
        <SheetBar lines={[waits ?? "It waits for your pick.", LAND_CONFIRM]} shown={armed ? 1 : 0} error={press.error}>
          {chosen ? (
            <Button kind="primary" armed={armed} pending={sent} disabled={sent} onClick={() => press.confirm(() => rpc.call(chosen.call, { threadId }), { keep: true })}>
              Go on: {chosen.label}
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

/** A report that waits on the user, or its landing on main that stopped. */
export const built: AskSheet = ({ threadId, task }) => {
  if (task.land?.state === "stopped") return <StoppedSheet key={task.land.at} threadId={threadId} task={task} land={task.land} />;
  return task.built ? <ReportSheet threadId={threadId} task={task} artifact={task.built} /> : null;
};
