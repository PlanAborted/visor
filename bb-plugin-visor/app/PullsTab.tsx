// The Land tab: each repo's pull request, as a draft to open and
// then as one row to follow until it is merged. A draft leaves once a pull
// request holds it (PULLS_SECTIONS, DRAFT_SECTIONS). What waits on the user is a
// sheet (app/asks/open.tsx, app/asks/merge.tsx).
import { Replies } from "./RepliesTab";
import { useContext } from "react";
import { useRpc, type ExperimentalThreadTabProps } from "@get-bb/plugin-sdk/app";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../server";
import type { Pull, PullsArtifact, RepliesArtifact, Task } from "../model";
import { useTask, useTaskClosed, useThreadState } from "./data";
import { ago, ClosedLine, PaneFrame, EmptyPane } from "./frame";
import { Button, Card, Disclosure, ExternalLink, Failed, Line, Lines, LINK, Section, space, Text, type, useAct } from "./ui";
import { PullGlyph } from "./glyphs";
import { pullCardLine, pullName, rowHint, THREAD_TURN_TEXT, threadTurnOf } from "../read/move";
import { heldBy } from "../read/held";
import { draftsLeft, isLive, livePulls } from "../read/asks";
import { differsToSettle, mergeRefusal } from "../read/merge";
import { mergeAsked } from "../read/pullsheets";
import { pullKey } from "../read/workflow";
import { askSheet } from "./asks";
import { DiffersSheet, MergeSheet } from "./asks/merge";
import { DraftTexts } from "./asks/open";
import { Pane, type Ask } from "./Pane";
import { briefOf } from "./Brief";
import { PULLS_SECTIONS, sectionsOf, withdrawnLine, type PullsSection } from "./sections";
import { CheckRun } from "./BuiltSections";
import { leftOf } from "./BuiltPage";
import { RowSelector } from "./panel";
import { HeldNote } from "./StageParts";
import { TaskDiff } from "./TaskDiff";
import { MoveLine } from "./TaskMove";

/**
 * Each unresolved review conversation of a pull request: where it is, as a link to it on GitHub, who opened it, and
 * whose turn it is. Drafted replies show under the pull requests in the same pane, and on their own sheet in On you.
 */
function PullThreads({ pull, replies }: { pull: Pull; replies: RepliesArtifact | null }) {
  return (
    <div className={space.pl[6]}>
      <Lines>
        {pull.comments.map((thread) => (
          <Line key={thread.thread}>
            <ExternalLink url={thread.url} dense>
              {thread.where}
            </ExternalLink>
            <Text ink={3}>
              {" "}
              by {thread.author}, {THREAD_TURN_TEXT[threadTurnOf(thread, pull.repo, replies)]}
            </Text>
          </Line>
        ))}
      </Lines>
    </div>
  );
}

/** What one opened pull request says: its name, one line of its state, its open review conversations, and when it was read. */
function PullFacts({ pull, replies }: { pull: Pull; replies: RepliesArtifact | null }) {
  const hint = rowHint(pull);
  return (
    <>
      <div className={cn("flex items-start", space.gap[2])}>
        {/* A link on a phone pads itself to a 44 px target: its marks sit level with its first line. */}
        <span className={cn("flex h-[18px] shrink-0 items-center max-md:h-12", space.gap[2])}>
          <PullGlyph pull={pull} className="size-4" />
        </span>
        <a href={pull.url} target="_blank" rel="noreferrer" className={cn(LINK, "min-w-0 flex-1 [overflow-wrap:anywhere]", type.body)}>
          {pullName(pull)}
        </a>
      </div>
      <MoveLine move={pullCardLine(pull)} />
      {pull.comments.length > 0 && isLive(pull) ? <PullThreads pull={pull} replies={replies} /> : null}
      {hint ? <Text as="p" ink={2} className={cn(space.pl[6], "[overflow-wrap:anywhere]")}>{hint}</Text> : null}
      {pull.readAt ? <Text as="p" role="label" ink={3}>Read from GitHub {ago(pull.readAt)} ago</Text> : null}
    </>
  );
}

/**
 * One opened pull request in the pane. `asked`: its sheet already stands at the pane's head. Its merge is offered whenever GitHub lets it through, even while nobody approved it: folded, as the pane
 * asks for one merge at a time (mergeAsked).
 */
function PullRow({ threadId, task, pull, asked }: { threadId: string; task: Task; pull: Pull; asked: boolean }) {
  const canMerge = pull.state === "open" && mergeRefusal(pull) === null;
  return (
    <Card as="li" item={pullKey(pull)}>
      <PullFacts pull={pull} replies={task.replies} />
      {canMerge && !asked ? (
        <Disclosure label="Merge it">
          <MergeSheet threadId={threadId} task={task} pull={pull} />
        </Disclosure>
      ) : null}
    </Card>
  );
}

/** `onPage`: on the task page the view also says what is left once the work lands. */
function PullsPane({ threadId, task, artifact, onPage }: { threadId: string; task: Task; artifact: PullsArtifact | null; onPage: boolean }) {
  const rpc = useRpc<typeof rpcContract>();
  const refresh = useAct();
  const drafts = draftsLeft(task);
  // A closed task's session takes no decision: the drafts and replies stay to read, and one line says why nothing is asked.
  const closed = useTaskClosed(threadId);
  const thread = useThreadState(threadId);
  const refused = closed && (artifact?.status === "waiting" || task.replies?.status === "waiting");
  const held = artifact?.status === "waiting" && !closed ? heldBy(task) : null;
  const pullsWaiting = artifact?.status === "waiting" && !closed && !held && drafts.length > 0;
  const repliesWaiting = task.replies?.status === "waiting" && !closed;
  const openPulls = livePulls(task).length;
  const toMerge = mergeAsked(task, thread);
  // Beside drafts that wait, the replies come first. Each sheet draws its own question.
  const sheets: Ask[] = [
    ...(repliesWaiting ? [{ key: "replies", sheet: askSheet("post", threadId, task) }] : []),
    ...(pullsWaiting ? [{ key: "open", sheet: askSheet("open", threadId, task) }] : []),
    ...(toMerge ? [{ key: "merge", sheet: askSheet("merge", threadId, task) }] : []),
    ...task.opened.flatMap((pull) => {
      const differs = pull.url === toMerge?.url ? null : differsToSettle(pull);
      return differs ? [{ key: `differs-${pull.url}`, sheet: <DiffersSheet threadId={threadId} task={task} pull={pull} differs={differs} /> }] : [];
    }),
  ];
  // A sheet draws all of what it asks: it is then no section of the pane.
  const onSheet: PullsSection[] = [...(pullsWaiting ? (["drafts", "changes"] as const) : []), ...(repliesWaiting ? (["replies"] as const) : [])];
  const table = sectionsOf(PULLS_SECTIONS, task);
  const shown = { open: table.open.filter((section) => !onSheet.includes(section.id)), fold: table.fold.filter((section) => !onSheet.includes(section.id)) };
  const afterwards = onPage && task.built ? leftOf(task.built, task.steps) : [];
  const sentBack = artifact?.status === "sent-back" && artifact.note ? artifact.note : null;
  const withdrawn = artifact ? withdrawnLine(artifact) : null;
  const body = (
    <Pane
      lines
      brief={briefOf(task)}
      status={
        refused || held || afterwards.length > 0 ? (
          <>
            {held ? <HeldNote task={task} by={held} /> : null}
            {refused ? <ClosedLine /> : null}
            {afterwards.length > 0 ? (
              <Section label="What is left">
                <Lines>
                  {afterwards.map((item, index) => (
                    <Line key={index}>{item}</Line>
                  ))}
                </Lines>
              </Section>
            ) : null}
          </>
        ) : null
      }
      notice={
        sentBack ? <Text as="p" role="label" ink={2}>You asked: {sentBack}</Text> : withdrawn ? <Text as="p" role="label" ink={2}>{withdrawn}</Text> : null
      }
      band={
        pullsWaiting || repliesWaiting || openPulls > 0
          ? { tone: "attention" }
          : task.opened.length === 0
            ? { tone: "muted" }
            : { label: "Merged", tone: "success" }
      }
      asks={sheets}
      shown={shown}
      draw={{
        opened: () => (
          <>
            <ul className={cn("flex flex-col", space.gap[2])}>
              {task.opened.map((pull) => (
                <PullRow key={pull.repo} threadId={threadId} task={task} pull={pull} asked={pull.url === toMerge?.url} />
              ))}
            </ul>
            <div>
              <Button
                kind="quiet"
                pending={refresh.pending}
                disabled={refresh.pending}
                onClick={() => refresh.run(() => rpc.call("pulls_refresh", { threadId }))}
              >
                <Icon name="RotateCcw" aria-hidden="true" className="size-3.5" />
                Read GitHub again
              </Button>
            </div>
            <Failed reason={refresh.error} />
          </>
        ),
        replies: () => (task.replies ? <Replies artifact={task.replies} /> : null),
        changes: () => (
          <div className={cn("flex flex-col", space.gap[4])}>
            {task.built && task.built.ran.length > 0 ? (
              <ul className={cn("flex flex-col", space.gap[2])}>
                {task.built.ran.map((check, index) => (
                  <CheckRun key={index} check={check} repo={(task.built?.ran.length ?? 0) > 1 ? check.repo : null} />
                ))}
              </ul>
            ) : null}
            <TaskDiff threadId={threadId} />
          </div>
        ),
        drafts: () => <DraftTexts drafts={drafts} />,
      }}
    />
  );
  // A task carried over with its pull request already open has no drafts: the pane still decides its replies.
  return (
    <PaneFrame>
      {body}
    </PaneFrame>
  );
}

export function PullsTab({ threadId }: ExperimentalThreadTabProps) {
  const task = useTask(threadId);
  const onPage = useContext(RowSelector) !== null;
  if (task === undefined) return null;
  if (!task || (!task.pulls && task.opened.length === 0)) {
    return <EmptyPane>No pull request yet.</EmptyPane>;
  }
  return <PullsPane threadId={threadId} task={task} artifact={task.pulls} onPage={onPage} />;
}
