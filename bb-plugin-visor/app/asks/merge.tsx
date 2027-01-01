// A pull request ready to merge, on the sheet: who approved it and what its checks said, then the row that names the
// branch and the commit. One whose text differs from its draft is settled first, on a sheet of its own.
import { useState, type ReactNode } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../../server";
import { count, type Differs, type Pull, type Task } from "../../model";
import { approvedDraft, mergeable } from "../../read/asks";
import { textDiffers } from "../../read/merge";
import { pullName, THREAD_TURN_TEXT, threadTurnOf } from "../../read/move";
import { provenLines } from "../../read/interview";
import { nameOf, reviewerLabel } from "../../read/people";
import { differsWords, mergeClaims, mergeWhy, mergeWords, remarksOf } from "../../read/pullsheets";
import { reportRows } from "../../read/report";
import { useConfig, useMinute, usePeople } from "../data";
import { usePicking } from "../deferrals";
import { ago } from "../frame";
import { Button, ClaimRow, Claims, ExternalLink, Fold, line, Markdown, QuietPress, radius, Sheet, SheetBar, SheetPart, sheetInk, sheetType, space, surface, type, useAct, useLateSign, Words } from "../ui";
import { useDiffPart } from "../TaskDiff";
import { userPhaseSince } from "../../read/overview";
import { SeenRows, usePictures } from "./built";
import { othersSee, undone, useQuietLine, useWorkName } from "./parts";
import type { AskSheet } from "./sheet";
import { TickedPress, useTick } from "./ticked";

/** The key of Leave it as it is, so Update never shows it under way. */
const KEEP = "keep";

const readLine = (pull: Pull): string[] => (pull.readAt === null ? [] : [`Read ${ago(pull.readAt)} ago`]);

export function ReadAgain({ threadId, at }: { threadId: string; at: number | null }) {
  const rpc = useRpc<typeof rpcContract>();
  const press = useAct();
  // A press reads each pull request of the task: this one can be read while another is not. A later read, whoever asked
  // for it, takes away what the press missed.
  const [endedAt, setEndedAt] = useState(0);
  const reads = useLateSign(press.pending) === "waiting";
  const missed = at === null || at <= endedAt ? press.error : null;
  return (
    <QuietPress disabled={press.pending} onClick={() => press.run(() => rpc.call("pulls_refresh", { threadId }).finally(() => setEndedAt(Date.now())))}>
      {reads ? "Reading GitHub" : missed ? `Not everything was read: ${missed}` : at === null ? "Read GitHub" : `Read ${ago(at)} ago, read again`}
    </QuietPress>
  );
}

/** The merge of one pull request. `later` holds the quiet press that puts the ask off; null where the merge is not what waits. */
export function MergeSheet({ threadId, task, pull, later = null }: { threadId: string; task: Task; pull: Pull; later?: ReactNode }) {
  useMinute();
  const rpc = useRpc<typeof rpcContract>();
  const config = useConfig(threadId);
  const press = useAct();
  const { people } = usePeople();
  const name = useWorkName(threadId, task);
  const words = mergeWords(task, pull, config?.mergedStatus ?? "", name);
  const remarks = remarksOf(task, pull);
  const report = task.built;
  const diff = useDiffPart(threadId);
  const draw = usePictures(threadId, report?.body.media ?? []);
  const tick = useTick(words.target);
  return (
    <Sheet
      quiet={useQuietLine("Pull request to merge", userPhaseSince(task), undone("A revert undoes it"))}
      question={words.question}
      why={mergeWhy(task, pull, people)}
      proof={
        <SheetPart label="Before it merges">
          <Claims>
            {mergeClaims(pull, remarks, people).map((each) => (
              <ClaimRow key={each.claim} state={each.state} claim={each.claim} proof={each.proof} />
            ))}
            {pull.comments.map((thread) => (
              <ClaimRow
                key={thread.thread}
                state="unchecked"
                claim={<>A conversation is open: <ExternalLink url={thread.url} dense>{thread.where}</ExternalLink></>}
                proof={`By ${nameOf(people, thread.author)}, ${THREAD_TURN_TEXT[threadTurnOf(thread, pull.repo, task.replies)]}`}
              />
            ))}
            {report ? <SeenRows draw={draw} rows={reportRows(report, provenLines(task)).filter((row) => row.kind === "requirement")} /> : null}
          </Claims>
        </SheetPart>
      }
      behind={[
        diff,
        {
          title: "The review",
          holds: remarks.length > 0 ? count(remarks.length, "remark") : "No remark",
          body: (
            <>
              <Words><ExternalLink url={pull.url} dense>Read {pullName(pull)} on GitHub</ExternalLink></Words>
              {remarks.length > 0 ? (
                <Claims>
                  {remarks.map((remark) => <ClaimRow key={remark.thread} state="known" claim={<Markdown content={remark.comment} />} proof={<>{remark.reviewer ? <p>{reviewerLabel(people, remark.reviewer).name}</p> : null}<Markdown content={remark.change ?? remark.reply} /></>} />)}
                </Claims>
              ) : null}
            </>
          ),
        },
      ]}
      bar={
        <SheetBar target={tick.row(press.pending)} lines={[words.follows]} error={press.error} quiet={later}>
          {words.target ? (
            <TickedPress tick={tick} label={`Merge into ${pull.base ?? "main"}`} press={press} act={() => rpc.call("pull_merge", { threadId, repo: pull.repo, head: pull.head, base: pull.base })} />
          ) : <ReadAgain threadId={threadId} at={pull.readAt} />}
        </SheetBar>
      }
    />
  );
}

/** One part of the text as GitHub holds it and as the draft writes it, side by side; one under the other where the sheet is narrow. */
function BeforeAfter({ label, now, after }: { label: string; now: ReactNode; after: ReactNode | null }) {
  const side = (title: string, text: ReactNode) => (
    <div className={cn("flex min-w-0 flex-col", space.gap[1])}>
      <p className={cn(sheetType.aside, sheetInk[2])}>{title}</p>
      <div className={cn("min-w-0 [overflow-wrap:anywhere]", space.px[3], space.py[2], radius.box, line.all, surface.pane, sheetType.body, sheetInk[1])}>{text}</div>
    </div>
  );
  return (
    <SheetPart label={label}>
      <div className={cn("grid grid-cols-1", space.gap[3], after !== null && "@md:grid-cols-2")}>
        {side("On GitHub now", now)}
        {after === null ? null : side("After", after)}
      </div>
    </SheetPart>
  );
}

const titleOf = (title: string): ReactNode => <span className={type.mono}>{title}</span>;
const textOf = (body: string): ReactNode => (body.trim() === "" ? "No text" : <Markdown content={body} />);

export function DiffersSheet({ threadId, task, pull, differs }: { threadId: string; task: Task; pull: Pull; differs: Differs }) {
  useMinute();
  const rpc = useRpc<typeof rpcContract>();
  const press = useAct();
  const draft = approvedDraft(task, pull.repo);
  const words = differsWords(pull, differs, draft);
  const tick = useTick(words.target);
  const settle = (keep: boolean) => rpc.call("pull_update", { threadId, repo: pull.repo, keep, seen: { title: differs.title, body: differs.body } });
  const leave = (
    <Button kind={words.target ? "quiet" : "primary"} pending={press.pendingOn(KEEP)} disabled={press.pending} onClick={() => press.run(() => settle(true), { key: KEEP })}>
      Leave it as it is
    </Button>
  );
  const missing = differs.reviewers.join(", ");
  return (
    <Sheet
      quiet={[draft ? "Pull request to update" : "Pull request that differs", ...readLine(pull), ...(draft ? [othersSee()] : [])]}
      question={words.question}
      why={draft ? null : "It differs from its draft, and no approved draft is left to write on it."}
      proof={
        <>
          {differs.title !== null ? <BeforeAfter label="The title" now={titleOf(differs.title)} after={draft ? titleOf(draft.title) : null} /> : null}
          {differs.body !== null ? <BeforeAfter label="The text" now={textOf(differs.body)} after={draft ? textOf(draft.body) : null} /> : null}
          {differs.reviewers.length > 0 ? (
            <SheetPart label="The reviewers">
              <Claims>
                <ClaimRow state="unmet" claim={`Not asked to review: ${missing}`} proof={differs.refused === null ? null : "Asking them failed."} />
              </Claims>
              {differs.refused === null ? null : (
                <Fold title="What gh said"><Words>{differs.refused}</Words></Fold>
              )}
            </SheetPart>
          ) : null}
        </>
      }
      bar={
        <SheetBar target={tick.row(press.pending)} lines={[words.follows]} error={press.error} quiet={words.target ? leave : null}>
          {words.target ? (
            <TickedPress tick={tick} label="Update the pull request" press={press} act={() => settle(false)} />
          ) : (
            leave
          )}
        </SheetBar>
      }
    />
  );
}

function Later({ threadId }: { threadId: string }) {
  const [, setPicking] = usePicking();
  return (
    <Button kind="quiet" onClick={() => setPicking(threadId)}>
      Not yet
    </Button>
  );
}

export const merge: AskSheet = ({ threadId, task }) => {
  const pull = mergeable(task);
  if (!pull) return null;
  if (pull.differs && textDiffers(pull)) return <DiffersSheet key={pull.url} threadId={threadId} task={task} pull={pull} differs={pull.differs} />;
  return <MergeSheet key={pull.url} threadId={threadId} task={task} pull={pull} later={<Later threadId={threadId} />} />;
};
