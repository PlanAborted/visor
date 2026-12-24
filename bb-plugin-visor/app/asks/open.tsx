// The drafts of a task's pull requests on the sheet: each as it goes out in the user's name, whole, then the row that
// names every repo the press reaches. One version of the drafts is one decision: Open takes them all, or they all go back.
import { useState, type ReactNode } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../../server";
import type { KeptDraft, PullsArtifact, Task } from "../../model";
import { pullsToUpdate, draftsLeft, draftsPress, draftsToOpen, leavingOut } from "../../read/asks";
import { userPhaseSince } from "../../read/overview";
import { draftChecked, openWhy, openWords } from "../../read/pullsheets";
import { draftPullKey } from "../../read/workflow";
import { useAcceptedAt, useConfig, useMinute, usePeople } from "../data";
import { Danger } from "../frame";
import { DRAFT_SECTIONS, sectionsOf, type DraftSection } from "../sections";
import { useDiffSize } from "../TaskDiff";
import { Button, Letter, Letters, line, Lines, Markdown, Sheet, SheetBar, SheetFold, sheetInk, sheetType, space, QuietPress, useAct } from "../ui";
import { ChangesBar } from "./changes";
import { OthersSee, useQuietLine, useWorkName } from "./parts";
import type { AskSheet } from "./sheet";
import { TickedPress, useTick } from "./ticked";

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
        <Markdown sheet content={draft.body} />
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
        <SheetFold key={section.id} label={section.label}>{draw[section.id]()}</SheetFold>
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

/** One draft on the sheet: what goes out, beside how large it is, what its check said, and the press that leaves it out. */
function DraftLetter({ task, draft, size, out, action }: { task: Task; draft: KeptDraft; size: string | null; out: boolean; action: ReactNode }) {
  const checked = draftChecked(task, draft);
  const bare = draft.template === null && draft.body !== "";
  return (
    <Letter
      head={<span data-item={draftPullKey(draft.repo)}>{draft.base === "main" || draft.base === "master" ? draft.repo : `${draft.repo}, into ${draft.base}`}</span>}
      title={draft.title}
      side={size}
      shows={[checked.shown, bare ? "The repo has no pull request template." : null].filter((each) => each !== null).join(" ") || null}
      gap={checked.gap}
      out={out}
      action={action}
    >
      {/* A draft made before bodies followed the template has none: what changed, then how to check it, stand for it. */}
      {draft.body !== "" ? <Markdown sheet content={draft.body} /> : [...draft.changes, ...draft.qa].map((text, index) => <p key={index}>{text}</p>)}
    </Letter>
  );
}

function OpenSheet({ threadId, task, artifact }: { threadId: string; task: Task; artifact: PullsArtifact }) {
  const rpc = useRpc<typeof rpcContract>();
  const config = useConfig(threadId);
  const { people } = usePeople();
  const name = useWorkName(threadId, task);
  const acceptedAt = useAcceptedAt(threadId, task);
  const size = useDiffSize(threadId);
  const now = useMinute();
  const press = useAct();
  // While the note is open the bar holds no Open: a note goes only to the session.
  const [asking, setAsking] = useState(false);
  const [out, setOut] = useState<readonly string[]>([]);
  const kept = leavingOut(task, out);
  const nothing = draftsLeft(kept).length === 0;
  // With every draft left out, the question keeps naming the ones it is about.
  const about = nothing ? task : kept;
  const words = openWords(about, config?.openedStatus ?? "", name, people);
  const tick = useTick(nothing ? null : words.target);
  const drafts = draftsLeft(task);
  const many = drafts.length > 1;
  const kind = draftsToOpen(task).length === 0 ? "update" : pullsToUpdate(task).length === 0 ? "open" : "open or update";
  const quiet = useQuietLine(`Pull request${many ? "s" : ""} to ${kind}`, userPhaseSince(task), <OthersSee many={many} />);
  const decide = (decision: "approve" | "send-back", typed: string | null, showId?: string) =>
    rpc.call("pulls_decide", { threadId, version: artifact.version, decision, note: typed, ...(decision === "approve" && out.length > 0 ? { leave: [...out] } : {}), ...(showId ? { showId } : {}) });
  const leave = (repo: string) => (
    <QuietPress disabled={press.pending} aria-label={`${out.includes(repo) ? "Put back" : "Leave out"} the pull request of ${repo}`} onClick={() => setOut((held) => (held.includes(repo) ? held.filter((each) => each !== repo) : [...held, repo]))}>
      {out.includes(repo) ? "Put it back" : "Leave this one out"}
    </QuietPress>
  );
  return (
    <Sheet
      quiet={quiet}
      question={words.question}
      why={openWhy(task, acceptedAt, now)}
      proof={
        <Letters>
          {drafts.map((draft) => (
            <DraftLetter key={draft.repo} task={task} draft={draft} size={size.of(draft.repo)} out={out.includes(draft.repo)} action={many ? leave(draft.repo) : null} />
          ))}
        </Letters>
      }
      bar={
        asking ? (
          <ChangesBar threadId={threadId} press={press} sendBack={(note, showId) => decide("send-back", note, showId)} onClose={() => (press.reset(), setAsking(false))} />
        ) : (
          <SheetBar
            target={tick.row(press.pending)}
            lines={[nothing ? "Every pull request is left out. Put one back to open it, or ask for changes." : words.follows]}
            error={press.error}
            quiet={
              <Button kind="quiet" disabled={press.pending} onClick={() => (press.reset(), tick.spend(), setAsking(true))}>
                Ask for changes
              </Button>
            }
          >
            {nothing ? (
              // Not faded: the line beside it says why it is shut.
              <Button aria-disabled="true">{draftsPress(about)}</Button>
            ) : (
              <TickedPress tick={tick} label={draftsPress(kept)} press={press} act={() => decide("approve", null)} />
            )}
          </SheetBar>
        )
      }
    />
  );
}

/** One version of the drafts at a time, each mounted anew, so no note carries to the next. */
export const open: AskSheet = ({ threadId, task }) => (task.pulls ? <OpenSheet key={task.pulls.version} threadId={threadId} task={task} artifact={task.pulls} /> : null);
