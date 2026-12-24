// Finished work on the sheet: the gap in the question, then each requirement beside what was seen, the ones not met
// first (read/report.ts). Its two presses weigh the same: neither a gap nor a fix is the plugin's to prefer. The same
// file draws a landing that stopped: let Claude fix it, or try again as it is.
import { useState, type ReactNode } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../../server";
import { userPhaseSince } from "../../read/overview";
import { count, itemKey, recordKindSchema, type BuiltArtifact, type Land, type Task } from "../../model";
import { acceptConfirm, LAND_CONFIRM } from "../../read/asks";
import { provenLines } from "../../read/interview";
import { landingStages, plainCause, stageSaid, StageState, stopOf, waysOut, type StageRow } from "../../read/landing";
import { openRows, reportChange, type ReportChange } from "../../read/changed";
import { drawnOf, drawsAny } from "../../read/mermaid";
import { acceptLabel, builtDecideInput, unmetOf } from "../../read/presses";
import { acceptFollows, reportCounts, reportQuestion, reportRows, Standing, uncitedPictures, type ReportRow, type RequirementRow } from "../../read/report";
import { lastedFor } from "../../read/time";
import { doneWhenKey, DRIFTS_KEY, landingKey } from "../../read/workflow";
import { builtItems, builtSections, Media } from "../BuiltSections";
import { Printed } from "../BuiltPage";
import { ChiefLines, chiefRecordsOf } from "../ChiefLine";
import { useMinute, useRead, useRecords } from "../data";
import { ago, Reading } from "../frame";
import { ShowBack } from "../ShowAction";
import { useDiffPart } from "../TaskDiff";
import { Behind, Button, ClaimRow, Claims, Fold, Mark, NoteField, PartsLine, PressOver, Sheet, SheetBar, SheetChoice, SheetCode, SheetPart, sheetInk, sheetType, space, useAct, type FoldPart } from "../ui";
import { upperFirst } from "../../read/move";
import { Undone, useHoldsRow, useQuietLine, useWorkName, Warned } from "./parts";
import type { AskSheet } from "./sheet";

const ACCEPT = "accept";
const SEND_BACK = "send-back";

/** Whether a revert undoes the work, as its plan says it; null for work with no plan. */
function undoOf(task: Task): ReactNode {
  const risk = task.plan?.body.risk;
  if (!risk) return null;
  if (risk.reversible) return <Undone>A revert undoes it</Undone>;
  return (
    <Warned />
  );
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
  const said = claim.shown ?? (claim.raw && (state === Standing.unmet || claim.raw.length <= SHORT_PROOF) ? claim.raw : null);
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
function ChangedRows({ threadId, artifact, change, rest }: { threadId: string; artifact: BuiltArtifact; change: ReportChange; rest: ReactNode }) {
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
        {change.drifts.same.length > 0 ? <SheetPart label="Differs from the plan"><Claims>{driftRows(change.drifts.same, !newDrifts)}</Claims></SheetPart> : null}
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

function ReportRows({ threadId, artifact, rows }: { threadId: string; artifact: BuiltArtifact; rows: readonly ReportRow[] }) {
  return (
    <>
      {rows.length > 0 ? (
        <SheetPart label="What you asked for" seen="What was seen">
          <Claims>
            <SeenRows threadId={threadId} artifact={artifact} rows={rows} />
          </Claims>
        </SheetPart>
      ) : null}
    </>
  );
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

/** What the chief decided on this task in the user's place, each with its reason and the press that takes it back. */
function DecidedForYou({ threadId, version }: { threadId: string; version: number }) {
  const { records, failed } = useRecords();
  const kinds = recordKindSchema.options;
  const item = itemKey("built", version);
  if (!failed && chiefRecordsOf(records ?? [], threadId, kinds, item).length === 0) return null;
  return <SheetPart label="Decided for you"><ChiefLines threadId={threadId} kinds={kinds} item={item} /></SheetPart>;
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
    body: kept.map(({ row, raw, ran }) => (
        <div key={row.answer.line} className={cn("flex flex-col", space.gap[2])}>
          <p className="font-semibold">{row.text}</p>
          {raw ? <p>{raw}</p> : null}
          {ran.map((each, index) => <Printed key={index} command={each.command} output={each.output} />)}
        </div>
      )),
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
    <SheetBar both error={press.error}>
      <Button disabled={press.pending} onClick={() => { setAsking(true); press.reset(); }}>
        <PressOver label="Ask for changes" follows="Claude fixes it, then asks you again" />
      </Button>
      <Button disabled={press.pending} onClick={accept}>
        <PressOver label={acceptLabel(task.landing, unmet)} working={press.pendingOn(ACCEPT)} follows={acceptFollows(task.landing)} armed={confirm ? { shown: armed, text: confirm } : null} />
      </Button>
    </SheetBar>
  );
}

function ReportSheet({ threadId, task, artifact }: { threadId: string; task: Task; artifact: BuiltArtifact }) {
  const { body, version, after } = artifact;
  const done = provenLines(task);
  const rows = reportRows(artifact, done);
  const draw = builtSections(threadId, artifact, done);
  const quiet = useQuietLine("Finished work", userPhaseSince(task), version > 1 ? `Version ${version}` : null, undoOf(task));
  const name = useWorkName(threadId, task);
  const counts = reportCounts(rows);
  const parts = body.structure.at(-1)?.elements ?? [];
  const change = reportChange(artifact, done);
  const uncited = usePictures(threadId, body.media)(uncitedPictures(body));
  const touched = parts.length > 0 ? (
    <SheetPart label="What changed" side={body.approach[0] ?? body.outcome}>
      <PartsLine parts={parts} />
    </SheetPart>
  ) : null;
  const holdsRow = useHoldsRow();
  const diff = useDiffPart(threadId);
  const ran = ranPart(rows);
  const checked = artifact.ran.length > 0 || body.checks.length > 0 || body.reviewedBy.length > 0;
  return (
    <Sheet
      quiet={quiet}
      question={reportQuestion(rows, name)}
      why={change ? <><p>{changeSaid(change)}</p><p>{counts}</p></> : counts}
      proof={
        <>
          {change ? null : <ReportRows threadId={threadId} artifact={artifact} rows={rows} />}
          {change ? (
            <ChangedRows
              threadId={threadId}
              artifact={artifact}
              change={change}
              rest={<>{change.sameParts ? touched : null}<Told label="Could come later" items={change.followUps.same.map((text) => ({ text }))} /></>}
            />
          ) : null}
          {uncitedPictures(body).length > 0 ? <SheetPart label="Also seen">{uncited}</SheetPart> : null}
          {change ? null : <Told label="Differs from the plan" items={body.drifts} item={DRIFTS_KEY} />}
          <DecidedForYou threadId={threadId} version={version} />
          {change?.sameParts ? null : touched}
          <Told label="Left for after the merge" items={after.map((text) => ({ text }))} toCome />
          <Told label="Could come later" items={(change ? change.followUps.changed : body.followUps).map((text) => ({ text }))} />
        </>
      }
      behind={[
        diff,
        body.tryIt.length > 0 ? { title: "Try it yourself", holds: `In ${count(body.tryIt.length, "step")}`, body: draw.tryIt() } : null,
        checked
          ? {
              ...checksSaid(artifact),
              open: holdsRow(builtItems(artifact).checks ?? []),
              body: (
                <>
                  {draw.checks()}
                  {ran ? <Fold title={ran.title} holds={ran.holds}>{ran.body}</Fold> : null}
                  {body.reviewedBy.length > 0 ? draw.reviewed() : null}
                </>
              ),
            }
          : ran,
        {
          title: drawsAny(body) ? "What changed, drawn" : "What changed, in full",
          holds: drawsAny(body) ? upperFirst(drawnOf(body)) : null,
          body: (
            <>
              <p>{body.outcome}</p>
              {body.approach.map((text, index) => <p key={index}>{text}</p>)}
              {drawsAny(body) ? draw.diagrams() : null}
            </>
          ),
        },
        body.internals.length > 0 ? { title: "Small choices", holds: `${body.internals.length}, with ${body.internals.length === 1 ? "its reason" : "their reasons"}`, body: draw.internals() } : null,
      ]}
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

function StageRowOf({ row }: { row: StageRow }) {
  // What the stage it stopped in printed is the stop's own, drawn above.
  const lines = row.state === StageState.stopped ? [] : row.lines;
  return (
    <ClaimRow
      state={STAGE[row.state]}
      item={landingKey(row.stage)}
      claim={row.label}
      proof={
        <div className={cn("flex flex-col", space.gap[1])}>
          <p>{stageSaid(row)}{row.ms === null ? null : ` It took ${lastedFor(row.ms)}.`}</p>
          {row.command ? <Fold title="The command"><Printed command={row.command} output={lines.join("\n")} /></Fold> : null}
        </div>
      }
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
  const [fix] = task.waits;
  const waits = fix ? `It tries again by itself once ${fix.onName ?? "the task it waits on"} lands.` : null;
  const armed = press.armedOn();
  // Once the landing runs again, the press stays at work until the task says where it stands.
  const sent = press.pending || press.doneOn();
  return (
    <Sheet
      quiet={[fix ? "Stopped, waits on a fix" : "Stopped", ago(land.at)]}
      question={cause ? `Not merged: ${plainCause(cause, task.built?.ran.map((check) => check.repo) ?? [])}` : "Not merged: the landing stopped"}
      why={`${task.built?.by === "chief" ? "The chief accepted this work for you" : "You accepted this work"}. It stopped on its way to main, after ${land.tries === 1 ? "1 try" : `${land.tries} tries`}.`}
      choice={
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
      }
      proof={
        <>
          {printed || log ? (
            <SheetPart label="What it printed last">
              {printed ? <SheetCode>{printed}</SheetCode> : null}
              {log ? <p className={cn("[overflow-wrap:anywhere]", sheetType.aside, sheetInk[2])}>All of it: {log}</p> : null}
            </SheetPart>
          ) : null}
          <SheetPart label="How far it got">
            <Claims>{landingStages(task).map((row) => <StageRowOf key={row.stage} row={row} />)}</Claims>
          </SheetPart>
        </>
      }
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
