// Finished work on the new sheet: the gap in the question, then each requirement beside what was seen, the ones not met
// first (read/report.ts). Its two presses weigh the same: neither a gap nor a fix is the plugin's to prefer. The same
// file draws a landing that stopped: let Claude fix it, or try again as it is.
import { useContext, useState, type ReactNode } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../../server";
import { count, itemKey, LAND_TRIES, recordKindSchema, type BuiltArtifact, type Land, type Task } from "../../model";
import { acceptConfirm } from "../../read/asks";
import { provenLines } from "../../read/interview";
import { claudeCanFix, landingStages, StageState, stopOf, type StageRow } from "../../read/landing";
import { drawsAny } from "../../read/mermaid";
import { acceptLabel, builtDecideInput, unmetOf } from "../../read/presses";
import { acceptFollows, reportCounts, reportQuestion, reportRows, Standing, uncitedPictures, type ReportRow, type RequirementRow } from "../../read/report";
import { doneWhenKey, DRIFTS_KEY, landingKey } from "../../read/workflow";
import { builtItems, builtSections, Media } from "../BuiltSections";
import { Printed } from "../BuiltPage";
import { ChiefLines, chiefRecordsOf } from "../ChiefLine";
import { useMinute, useRead, useRecords } from "../data";
import { ago, Reading } from "../frame";
import { RowSelector } from "../panel";
import { ShowBack } from "../ShowAction";
import { Button, ClaimRow, Claims, Disclosure, NoteField, Output, Sheet, SheetBar, SheetChoice, SheetPart, sheetInk, sheetType, space, tone, useAct } from "../ui";
import type { AskSheet } from "./sheet";

const ACCEPT = "accept";
const SEND_BACK = "send-back";

/** Whether a revert undoes the work, as its plan says it; null for work with no plan. */
function undoOf(task: Task): ReactNode {
  const risk = task.plan?.body.risk;
  if (!risk) return null;
  if (risk.reversible) return "Can be undone";
  return (
    <>
      <Icon name="AlertTriangle" aria-hidden="true" className={cn("size-3.5", tone.warn)} />
      <span className={sheetInk[1]}>Cannot be undone</span>
    </>
  );
}

const foldLabel = (label: string) => <span className={cn(sheetType.aside, sheetInk[2])}>{label}</span>;

/** A fold of the sheet, open while the task list's row selected is one it holds: it mounts again, open, under a key of its own. */
function Fold({ label, holds = [], children }: { label: string; holds?: readonly string[]; children: ReactNode }) {
  const selected = useContext(RowSelector)?.selected ?? null;
  const open = selected !== null && holds.includes(selected);
  return (
    <Disclosure key={open ? "selected" : "shut"} defaultOpen={open} label={foldLabel(label)}>
      {children}
    </Disclosure>
  );
}

/** Why a requirement counts as not checked: each part that could not run on the laptop, or no run and no picture of it. */
function uncheckedWhy({ claim }: RequirementRow): string[] {
  if (claim.cannot.length > 0) return claim.cannot.map((why) => `Not checked: ${why}`);
  return [claim.tests.length > 0 ? "Not checked by eye: only a test ran." : "Not checked: no proof is attached."];
}

/** What shows a requirement: the plain line, its pictures, and what the session ran in a fold. */
function RequirementProof({ row, draw }: { row: RequirementRow; draw: (pictures: RequirementRow["pictures"]) => ReactNode }) {
  const { answer, claim, pictures, state } = row;
  // An old record's log sentence folds away, but never why a requirement is not met.
  const said = claim.shown ?? (state === Standing.unmet ? claim.raw : null);
  const raw = said === claim.raw ? null : claim.raw;
  const ran = answer.evidence.flatMap((each) => (each.kind === "run" || each.kind === "test" ? [each] : []));
  return (
    <div className={cn("flex flex-col", space.gap[2])}>
      {said ? <p className={state === Standing.unmet ? sheetInk[1] : undefined}>{said}</p> : null}
      {state === Standing.unchecked ? uncheckedWhy(row).map((why, index) => <p key={index} className={sheetInk[1]}>{why}</p>) : null}
      {pictures.length > 0 ? draw(pictures) : null}
      {claim.strongest?.kind === "picture" && pictures.length === 0 ? <p data-picture-elsewhere>Its picture shows under a line above.</p> : null}
      {raw || ran.length > 0 ? (
        <Fold label={raw ? "What Claude wrote down" : "What it printed"} holds={[doneWhenKey(answer.line)]}>
          {raw ? <p>{raw}</p> : null}
          {ran.map((each, index) => <Printed key={index} command={each.command} output={each.output} />)}
        </Fold>
      ) : null}
    </div>
  );
}

function ReportRows({ threadId, artifact, rows }: { threadId: string; artifact: BuiltArtifact; rows: readonly ReportRow[] }) {
  const rpc = useRpc<typeof rpcContract>();
  const { media } = artifact.body;
  const pictured = media.length > 0;
  const read = useRead(() => (pictured ? rpc.call("storage_root", { threadId }) : Promise.resolve({ root: "" })), [rpc, threadId, pictured]);
  // The words are known before the pictures' folder is read: a row never waits for its picture.
  const draw = (pictures: BuiltArtifact["body"]["media"]) => <Reading read={read} what="The pictures">{({ root }) => <Media threadId={threadId} media={pictures} root={root} />}</Reading>;
  const uncited = uncitedPictures(artifact.body);
  return (
    <>
      {rows.length > 0 ? (
        <SheetPart label="What you asked for, and what was seen">
          <Claims>
            {rows.map((row, index) =>
              row.kind === "requirement" ? (
                <ClaimRow key={`line-${row.answer.line}`} state={row.state} claim={<div data-item={doneWhenKey(row.answer.line)}>{row.text}</div>} proof={<RequirementProof row={row} draw={draw} />} />
              ) : (
                <ClaimRow key={`note-${index}`} state={row.state} claim={row.text} proof={<p className={sheetInk[1]}>{row.said}</p>} />
              ),
            )}
          </Claims>
        </SheetPart>
      ) : null}
      {uncited.length > 0 ? <SheetPart label="Also seen">{draw(uncited)}</SheetPart> : null}
    </>
  );
}

/** Lines the user reads and decides nothing on, each with its reason when it has one. */
function Told({ label, items, item }: { label: string; items: readonly { text: string; why?: string }[]; item?: string }) {
  if (items.length === 0) return null;
  return (
    <div data-item={item}>
      <SheetPart label={label}>
        <Claims>{items.map(({ text, why }, index) => <ClaimRow key={index} state="said" claim={text} proof={why} />)}</Claims>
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

/** What the checks fold says before it opens: how many failed, or that they passed, and who reviewed the work. */
function checksLabel({ body, ran }: BuiltArtifact): string {
  const failed = ran.filter((check) => check.exit !== 0).length + body.checks.filter((check) => !check.passed).length;
  const reviewers = body.reviewedBy.length > 0 ? `, and what ${count(body.reviewedBy.length, "reviewer")} said` : "";
  return `Every check that ran${failed > 0 ? `: ${failed} failed` : ""}${reviewers}`;
}

/** A label over one small line that says what the press leads to. */
function PressLabel({ label, follows }: { label: string; follows: string }) {
  return (
    <span className="flex flex-col">
      <span>{label}</span>
      <span className={cn("font-normal", sheetType.aside, sheetInk[2])}>{follows}</span>
    </span>
  );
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
        target={<NoteField autoFocus value={note} onChange={(event) => setNote(event.target.value)} placeholder="What to change" aria-label="Note" />}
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
    <SheetBar lines={["Nothing goes on until you press.", ...(confirm ? [confirm] : [])]} shown={armed ? 1 : 0} error={press.error}>
      <div className={cn("grid grid-cols-2", space.gap[2])}>
        <Button disabled={press.pending} onClick={() => { setAsking(true); press.reset(); }}>
          <PressLabel label="Ask for changes" follows="Claude fixes it, then asks you again" />
        </Button>
        <Button armed={armed} pending={press.pendingOn(ACCEPT)} disabled={press.pending} onClick={accept}>
          <PressLabel label={acceptLabel(task.landing, unmet)} follows={acceptFollows(task.landing)} />
        </Button>
      </div>
    </SheetBar>
  );
}

function ReportSheet({ threadId, task, artifact }: { threadId: string; task: Task; artifact: BuiltArtifact }) {
  const { body, version, after } = artifact;
  const done = provenLines(task);
  const rows = reportRows(artifact, done);
  const draw = builtSections(threadId, artifact, done);
  const undo = undoOf(task);
  const counts = reportCounts(rows);
  const checked = artifact.ran.length > 0 || body.checks.length > 0 || body.reviewedBy.length > 0;
  return (
    <Sheet
      quiet={["Finished work", ...(version > 1 ? [`Version ${version}`] : []), ...(undo ? [undo] : [])]}
      question={reportQuestion(rows)}
      why={body.outcome}
      unchecked={counts || null}
      proof={
        <>
          <ReportRows threadId={threadId} artifact={artifact} rows={rows} />
          <Told label="Differs from the plan" items={body.drifts} item={DRIFTS_KEY} />
        </>
      }
      decided={
        <>
          <DecidedForYou threadId={threadId} version={version} />
          {body.approach.length > 0 || drawsAny(body) ? (
            <SheetPart label="What changed">
              {body.approach.map((text, index) => <p key={index} className={cn(sheetType.body, sheetInk[1])}>{text}</p>)}
              {drawsAny(body) ? draw.diagrams() : null}
            </SheetPart>
          ) : null}
          <Told label="Left for after the merge" items={after.map((text) => ({ text }))} />
          <Told label="Could come later" items={body.followUps.map((text) => ({ text }))} />
          <div className="flex flex-col">
            <Fold label="The diff">{draw.diff()}</Fold>
            {body.tryIt.length > 0 ? <Fold label={`How to try it, in ${count(body.tryIt.length, "step")}`}>{draw.tryIt()}</Fold> : null}
            {checked ? (
              <Fold label={checksLabel(artifact)} holds={builtItems(artifact).checks}>
                {draw.checks()}
                {body.reviewedBy.length > 0 ? draw.reviewed() : null}
              </Fold>
            ) : null}
            {body.internals.length > 0 ? <Fold label={`${count(body.internals.length, "small choice")}, with the reasons`}>{draw.internals()}</Fold> : null}
          </div>
        </>
      }
      bar={<ReportBar key={version} threadId={threadId} task={task} artifact={artifact} />}
    />
  );
}

/** How a landing stage stands on the sheet, and the words for it when it kept no result. */
const STAGE: Record<StageState, { state: "seen" | "unmet" | "said"; said: string }> = {
  [StageState.done]: { state: "seen", said: "Done." },
  [StageState.now]: { state: "said", said: "Now." },
  [StageState.stopped]: { state: "unmet", said: "It stopped here." },
  [StageState.skipped]: { state: "said", said: "Skipped: it was not needed." },
  [StageState.toCome]: { state: "said", said: "To come." },
};

function StageRowOf({ row }: { row: StageRow }) {
  const { state, said } = STAGE[row.state];
  // What the stage it stopped in printed is the stop's own, drawn above.
  const lines = row.state === StageState.stopped ? [] : row.lines;
  return (
    <ClaimRow
      state={state}
      claim={<div data-item={landingKey(row.stage)}>{row.label}</div>}
      proof={
        <div className={cn("flex flex-col", space.gap[1])}>
          <p>{row.result ? `${row.result}.` : said}</p>
          {row.command ? <Fold label="The command"><Printed command={row.command} output={lines.join("\n")} /></Fold> : null}
        </div>
      }
    />
  );
}

/** The ways out of a stopped landing, in the order the sheet lists them. */
const FIX = 0;
const AGAIN = 1;

/** A stop's cause as the question holds it: with no full stop, and with no repo's name when the task has one repo. */
function plainCause(cause: string, task: Task): string {
  const [repo, ...others] = new Set(task.built?.ran.map((check) => check.repo));
  const named = repo && others.length === 0 && cause.startsWith(`${repo}: `) ? cause.slice(`${repo}: `.length) : cause;
  return named.replace(/\.$/, "");
}

function StoppedSheet({ threadId, task, land }: { threadId: string; task: Task; land: Land }) {
  useMinute();
  const rpc = useRpc<typeof rpcContract>();
  const press = useAct();
  const [choice, setChoice] = useState<number | null>(null);
  const { cause, printed, log } = stopOf(land.detail ?? "");
  const fixable = claudeCanFix(land);
  const options = [
    { label: "Let Claude fix it", effect: "Claude reads why it stopped and fixes it. It then merges by itself." },
    { label: "Try again as it is", effect: fixable ? "Nothing changes in the work. It can stop at the same place." : "Fix what stopped it first. Nothing changes in the work." },
  ];
  // Once the landing runs again, the press stays at work until the task says where it stands.
  const sent = press.pending || press.doneOn();
  const goOn = () => press.run(() => rpc.call(choice === FIX ? "land_fix" : "land_again", { threadId }), { keep: true });
  return (
    <Sheet
      quiet={["Stopped, nobody is on it", `${ago(land.at)} ago`]}
      question={cause ? `Not merged: ${plainCause(cause, task)}` : "Not merged: the landing stopped"}
      why={fixable ? `You accepted this work. Claude tried to fix the stop, and it stopped ${LAND_TRIES} times.` : "You accepted this work, and it stopped on its way to main."}
      choice={<SheetChoice label="What now?" options={options} recommended={fixable ? FIX : AGAIN} choice={choice} locked={sent} onChoose={setChoice} />}
      proof={
        <>
          {printed || log ? (
            <SheetPart label="What it printed last">
              {printed ? <Output>{printed}</Output> : null}
              {log ? <p className={cn("[overflow-wrap:anywhere]", sheetType.aside, sheetInk[2])}>All of it: {log}</p> : null}
            </SheetPart>
          ) : null}
          <SheetPart label="How far it got">
            <Claims>{landingStages(task).map((row) => <StageRowOf key={row.stage} row={row} />)}</Claims>
          </SheetPart>
        </>
      }
      bar={
        <SheetBar lines={["Until you pick, nothing merges.", "It merges into main by itself once it passes."]} shown={choice === null ? 0 : 1} error={press.error}>
          {choice === null ? (
            // Not faded: it says what the press waits for, so it must read.
            <Button aria-disabled="true">Pick one first</Button>
          ) : (
            <Button kind="primary" pending={sent} disabled={sent} onClick={goOn}>Go on: {options[choice]!.label}</Button>
          )}
        </SheetBar>
      }
    />
  );
}

/** A report that waits on the user, or its landing on main that stopped. */
export const built: AskSheet = ({ threadId, task }) => {
  if (task.land?.state === "stopped") return <StoppedSheet threadId={threadId} task={task} land={task.land} />;
  return task.built ? <ReportSheet threadId={threadId} task={task} artifact={task.built} /> : null;
};
