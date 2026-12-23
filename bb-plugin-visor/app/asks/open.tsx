// The drafts of a task's pull requests on the sheet: each as it goes out in the user's name, whole, then the row that
// names every repo the press reaches. One version of the drafts is one decision: Open takes them all, or they all go back.
import { useState, type ReactNode } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../../server";
import type { KeptDraft, PullsArtifact, Task } from "../../model";
import { pullsToUpdate, draftsLeft, draftsPress, draftsToOpen } from "../../read/asks";
import { userPhaseSince } from "../../read/overview";
import { draftsUnchecked, openWords } from "../../read/pullsheets";
import { draftPullKey } from "../../read/workflow";
import { CheckRun } from "../BuiltSections";
import { useConfig, useMinute } from "../data";
import { ago, Danger } from "../frame";
import { DRAFT_SECTIONS, sectionsOf, type DraftSection } from "../sections";
import { TaskDiff } from "../TaskDiff";
import { Button, Disclosure, line, Lines, Markdown, Sheet, SheetBar, SheetPart, sheetInk, sheetType, space, useAct } from "../ui";
import { ChangesBar } from "./changes";
import type { AskSheet } from "./sheet";
import { TickedPress, useTick } from "./ticked";

/** What a press sends is read by others at once, as the quiet line says it. */
export const othersSee = (many: boolean): ReactNode => (
  <>
    <Icon name="Eye" aria-hidden="true" className="size-3.5" />
    <span className={sheetInk[1]}>Others see {many ? "them" : "it"} at once</span>
  </>
);

function DraftText({ draft }: { draft: KeptDraft }) {
  const shown = sectionsOf(DRAFT_SECTIONS, draft);
  const aside = cn("[overflow-wrap:anywhere]", sheetType.aside, sheetInk[2]);
  const list = (items: readonly string[], ordered: boolean) => {
    const Tag = ordered ? "ol" : "ul";
    return (
      <Tag className={cn("list-inside", ordered ? "list-decimal" : "list-disc", sheetType.body, sheetInk[1])}>
        {items.map((item, index) => (
          <li key={index} className="[overflow-wrap:anywhere]">{item}</li>
        ))}
      </Tag>
    );
  };
  const draw: Record<DraftSection, () => ReactNode> = {
    why: () => <p className={aside}>{draft.why}</p>,
    reviewers: () => <p className={aside}>Asks for review: {draft.reviewers.join(", ")}</p>,
    danger: () => (
      <Lines>
        <Danger reversible={draft.risk.reversible} undo={draft.risk.undo} reach={draft.risk.reach} />
      </Lines>
    ),
    template: () => <p className={aside}>{draft.repo} has no pull request template, so the text takes the plugin's own shape.</p>,
    body: () => (
      <div className={cn("min-w-0", sheetType.body, sheetInk[1])}>
        <Markdown content={draft.body} />
      </div>
    ),
    changes: () => list(draft.changes, false),
    qa: () => list(draft.qa, true),
  };
  return (
    <li data-item={draftPullKey(draft.repo)} className={cn("flex min-w-0 flex-col", space.gap[2], space.py[4], line.top)}>
      {/* The base is worth a word only when it is not the usual one. */}
      <p className={cn(sheetType.quiet, sheetInk[2])}>{draft.base === "main" || draft.base === "master" ? draft.repo : `${draft.repo}, into ${draft.base}`}</p>
      <h4 className={cn("[overflow-wrap:anywhere]", sheetType.part, sheetInk[1])}>{draft.title}</h4>
      {shown.open.map((section) => (
        <div key={section.id} className="min-w-0">{draw[section.id]()}</div>
      ))}
      {shown.fold.map((section) => (
        <Disclosure key={section.id} label={<span className={cn(sheetType.aside, sheetInk[2])}>{section.label}</span>}>
          {draw[section.id]()}
        </Disclosure>
      ))}
    </li>
  );
}

/** Each draft as it goes out in the user's name, whole: its title, its text and who it asks. */
export function DraftTexts({ drafts }: { drafts: readonly KeptDraft[] }) {
  return (
    <ul className="flex min-w-0 flex-col">
      {drafts.map((draft) => (
        <DraftText key={draft.repo} draft={draft} />
      ))}
    </ul>
  );
}

function OpenSheet({ threadId, task, artifact }: { threadId: string; task: Task; artifact: PullsArtifact }) {
  useMinute();
  const rpc = useRpc<typeof rpcContract>();
  const config = useConfig(threadId);
  const press = useAct();
  // While the note is open the bar holds no Open: a note goes only to the session.
  const [asking, setAsking] = useState(false);
  const words = openWords(task, config?.openedStatus ?? "");
  const tick = useTick(words.target);
  const drafts = draftsLeft(task);
  const since = userPhaseSince(task);
  const ran = task.built?.ran ?? [];
  const many = drafts.length > 1;
  const kind = draftsToOpen(task).length === 0 ? "update" : pullsToUpdate(task).length === 0 ? "open" : "open or update";
  const decide = (decision: "approve" | "send-back", typed: string | null, showId?: string) =>
    rpc.call("pulls_decide", { threadId, version: artifact.version, decision, note: typed, ...(showId ? { showId } : {}) });
  return (
    <Sheet
      quiet={[`Pull request${many ? "s" : ""} to ${kind}`, ...(since === null ? [] : [`Waiting for ${ago(since)}`]), othersSee(many)]}
      question={words.question}
      unchecked={draftsUnchecked(task)}
      proof={
        <>
          <DraftTexts drafts={drafts} />
          {ran.length > 0 ? (
            <SheetPart label="What the check said">
              <ul className={cn("flex flex-col", space.gap[2])}>
                {ran.map((check, index) => (
                  <CheckRun key={index} check={check} repo={many || ran.length > 1 ? check.repo : null} />
                ))}
              </ul>
            </SheetPart>
          ) : null}
          <Disclosure label={<span className={cn(sheetType.aside, sheetInk[2])}>What it changes</span>}>
            <TaskDiff threadId={threadId} />
          </Disclosure>
        </>
      }
      bar={
        asking ? (
          <ChangesBar threadId={threadId} press={press} sendBack={(note, showId) => decide("send-back", note, showId)} onClose={() => (press.reset(), setAsking(false))} />
        ) : (
          <SheetBar
            target={tick.row(press.pending)}
            lines={[words.follows]}
            error={press.error}
            quiet={
              <Button kind="quiet" disabled={press.pending} onClick={() => (press.reset(), tick.spend(), setAsking(true))}>
                Ask for changes
              </Button>
            }
          >
            <TickedPress tick={tick} label={draftsPress(task)} press={press} act={() => decide("approve", null)} />
          </SheetBar>
        )
      }
    />
  );
}

/** One version of the drafts at a time, each mounted anew, so no note carries to the next. */
export const open: AskSheet = ({ threadId, task }) => (task.pulls ? <OpenSheet key={task.pulls.version} threadId={threadId} task={task} artifact={task.pulls} /> : null);
