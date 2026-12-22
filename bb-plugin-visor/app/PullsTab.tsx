// The Land tab: each repo's pull request, as a draft to open and
// then as one row to follow until it is merged. A draft leaves once a pull
// request holds it (PULLS_SECTIONS, DRAFT_SECTIONS). Opening and merging leave
// the laptop, so each takes a second press.
import { useReplies } from "./RepliesTab";
import { useContext, type ReactNode } from "react";
import { useRpc, type ExperimentalThreadTabProps } from "@get-bb/plugin-sdk/app";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../server";
import type { KeptDraft, Pull, PullsArtifact, RepliesArtifact, Task } from "../model";
import { useConfig, useTask, useTaskClosed } from "./data";
import { ago, ClosedLine, PaneFrame, Danger, DecideBar, EmptyPane } from "./frame";
import { Button, Card, ConfirmHint, Disclosure, ExternalLink, Failed, ink, Line, line, Lines, LINK, Markdown, radius, Section, space, surface, Text, type, useAct } from "./ui";
import { PullGlyph, RepoChip, spansRepos } from "./glyphs";
import { pullCardLine, pullName, rowHint, THREAD_TURN_TEXT, threadTurnOf } from "../read/move";
import { heldBy } from "../read/held";
import { draftsLeft, draftsPress, draftsToOpen, isLive, livePulls, pullsToUpdate } from "../read/asks";
import { mergeRefusal } from "../read/merge";
import { draftPullKey, pullKey } from "../read/workflow";
import { Pane } from "./Pane";
import { briefOf } from "./Brief";
import { DRAFT_SECTIONS, PULLS_SECTIONS, sectionsOf, withdrawnLine, type Shown } from "./sections";
import { CheckRun } from "./BuiltSections";
import { leftOf } from "./BuiltPage";
import { RowSelector } from "./panel";
import { HeldNote } from "./StageParts";
import { TaskDiff } from "./TaskDiff";
import { MoveLine } from "./TaskMove";

/**
 * Each unresolved review conversation of a pull request: where it is, as a link to it on GitHub, who opened it, and
 * whose turn it is. Drafted replies show under the pull requests in the same pane, and as their own card in On you.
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

/** One opened pull request: its name, one line of its state, its open review conversations, and its Merge when it can be pressed. */
function OpenedPull({
  threadId,
  pull,
  isLast,
  keys,
  draft,
  replies,
}: {
  threadId: string;
  pull: Pull;
  isLast: boolean;
  keys: readonly string[];
  draft: KeptDraft | null;
  replies: RepliesArtifact | null;
}) {
  const rpc = useRpc<typeof rpcContract>();
  const config = useConfig(threadId);
  const after =
    isLast && keys.length > 0 && config?.mergedStatus
      ? ` It is the last one: ${keys.join(", ")} then moves to ${config.mergedStatus}, and the QA plan goes to it as a comment.`
      : "";
  const press = useAct();
  const { pending, error } = press;
  const armed = press.armedOn();
  const blocked = pull.state === "open" ? mergeRefusal(pull) : null;
  const hint = rowHint(pull);
  const merge = () => press.confirm(() => rpc.call("pull_merge", { threadId, repo: pull.repo }));
  return (
    <Card as="li" item={pullKey(pull)}>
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
      {pull.differs && isLive(pull) ? <PullDiffers threadId={threadId} pull={pull} differs={pull.differs} draft={draft} /> : null}
      {/* Merge shows only when it can be pressed: the state line, and the hint for a branch rule, say why it cannot. */}
      {pull.state === "open" && !blocked ? (
        <div className={cn("flex flex-col items-start", space.gap[2])}>
          <ConfirmHint armed={armed} text={`Squash-merges it on GitHub.${after} Press again to confirm.`} error={error} />
          {/* Merging is a one-way act: never the primary button, and never one press. */}
          <Button armed={armed} pending={pending} disabled={pending} onClick={merge}>
            Merge
          </Button>
        </div>
      ) : null}
    </Card>
  );
}

/**
 * How the pull request on GitHub differs from its draft, and the user's two answers: Update writes the draft on it in
 * their name (a one-way act, so two presses), Keep it as it is leaves GitHub alone and clears the difference.
 */
function PullDiffers({ threadId, pull, differs, draft }: { threadId: string; pull: Pull; differs: NonNullable<Pull["differs"]>; draft: KeptDraft | null }) {
  const rpc = useRpc<typeof rpcContract>();
  const act = useAct();
  const armed = act.armedOn("update");
  const update = () => act.confirm(() => rpc.call("pull_update", { threadId, repo: pull.repo, keep: false }), { key: "update" });
  const keep = () => act.run(() => rpc.call("pull_update", { threadId, repo: pull.repo, keep: true }), { key: "keep" });
  // Update writes the draft: with no draft left, only Keep can answer.
  const writes = draft !== null && (differs.title !== null || differs.body !== null || differs.reviewers.length > 0);
  return (
    <div className={cn("flex flex-col items-start", space.gap[2])}>
      <Text as="p" role="label" ink={2}>It differs from its draft on GitHub</Text>
      {differs.title !== null ? (
        <div className={cn("flex flex-col", space.gap[1])}>
          <Text as="p" className="[overflow-wrap:anywhere]">GitHub's title: {differs.title}</Text>
          {draft ? <Text as="p" ink={2} className="[overflow-wrap:anywhere]">The draft's title: {draft.title}</Text> : null}
        </div>
      ) : null}
      {differs.body !== null ? (
        differs.body.trim() === "" ? (
          <Text as="p">GitHub's body is empty</Text>
        ) : (
          <Disclosure label="GitHub's body differs from the draft's">
            <Markdown content={differs.body} />
          </Disclosure>
        )
      ) : null}
      {differs.reviewers.length > 0 ? (
        <Text as="p" className="[overflow-wrap:anywhere]">Not asked on GitHub: {differs.reviewers.join(", ")}</Text>
      ) : null}
      {differs.refused !== null ? (
        <Text as="p" ink={2} className="[overflow-wrap:anywhere]">Asking the reviewers failed: {differs.refused}</Text>
      ) : null}
      {writes ? <ConfirmHint armed={armed} text="Writes the draft's title, body and reviewers on GitHub, in your name. Press again to confirm." error={act.error} /> : <Failed reason={act.error} />}
      <div className={cn("flex flex-wrap items-center", space.gap[2])}>
        {/* Writing on GitHub is a one-way act: never the primary button, and never one press. */}
        {writes ? (
          <Button armed={armed} pending={act.pendingOn("update")} disabled={act.pending} onClick={update}>
            Update the pull request
          </Button>
        ) : null}
        <Button kind="quiet" pending={act.pendingOn("keep")} disabled={act.pending} onClick={keep}>
          Keep it as it is
        </Button>
      </div>
    </div>
  );
}

/** A draft's sections: what decides it open, the rest one press away. It sits inside the pane's evidence, so its fold is the only one. */
function DraftSections<Id extends string>({ shown, draw }: { shown: Shown<Id>; draw: Record<Id, () => ReactNode> }) {
  return (
    <>
      {shown.open.map((section) => (
        <Section key={section.id} label={section.label}>
          {draw[section.id]()}
        </Section>
      ))}
      {shown.fold.length > 0 ? (
        <Disclosure label={<Text role="label" ink={2}>{shown.fold.map((section) => section.label).join(" · ")}</Text>}>
          <div className={cn("flex flex-col", space.gap[4])}>
            {/* One folded section is named by the fold itself: a heading inside would say it twice. */}
            {shown.fold.map((section) => (
              <Section key={section.id} label={shown.fold.length > 1 ? section.label : null}>
                {draw[section.id]()}
              </Section>
            ))}
          </div>
        </Disclosure>
      ) : null}
    </>
  );
}

/** One draft: its title, then what the user must read before it goes out in their name. */
function Draft({ draft, showRepo }: { draft: KeptDraft; showRepo: boolean }) {
  return (
    <Card as="section" item={draftPullKey(draft.repo)}>
      <div className={cn("flex min-w-0 flex-col", space.gap[4])}>
        <div className={cn("flex items-start", space.gap[2])}>
          {showRepo ? <RepoChip name={draft.repo} /> : null}
          <Text as="p" role="ask" className="min-w-0 flex-1 [overflow-wrap:anywhere]">
            {draft.title}
          </Text>
          {/* The base is worth a word only when it is not the usual one. */}
          {draft.base !== "main" && draft.base !== "master" ? <Text role="label" ink={2} className="shrink-0">into {draft.base}</Text> : null}
        </div>
        <DraftSections
          shown={sectionsOf(DRAFT_SECTIONS, draft)}
          draw={{
            why: () => <Text as="p">{draft.why}</Text>,
            reviewers: () => <Text as="p">{draft.reviewers.join(", ")}</Text>,
            danger: () => (
              <Lines>
                <Danger reversible={draft.risk.reversible} undo={draft.risk.undo} reach={draft.risk.reach} />
              </Lines>
            ),
            template: () => (
              <Text as="p">{draft.repo} has none, so the body takes the plugin's own shape.</Text>
            ),
            changes: () => (
              <Lines>
                {draft.changes.map((change, index) => (
                  <Line key={index}>{change}</Line>
                ))}
              </Lines>
            ),
            qa: () => (
              <ol className={cn("flex flex-col", space.gap[1])}>
                {draft.qa.map((action, index) => (
                  <li key={index} className={cn("flex items-start", space.gap[3])}>
                    <span className={cn("inline-flex h-[18px] w-4 shrink-0 items-center justify-end max-md:h-5", type.label, type.mono, ink[3])}>
                      {index + 1}
                    </span>
                    <Text className="min-w-0 flex-1 [overflow-wrap:anywhere]">{action}</Text>
                  </li>
                ))}
              </ol>
            ),
            body: () => (
              <div className={cn("min-w-0 [&_img]:max-w-full", space.px[3], space.py[2], radius.box, line.all, surface.pane)}>
                <Markdown content={draft.body} />
              </div>
            ),
          }}
        />
      </div>
    </Card>
  );
}

/** What the press on the drafts commits to on GitHub, before its second press. */
function draftsConfirm(task: Task, ticketMove: string): string {
  const opens = draftsToOpen(task).length;
  const updates = pullsToUpdate(task).length;
  const write = `rites the new ${updates === 1 ? "draft's" : "drafts'"} title, body and reviewers on the open ${updates === 1 ? "pull request" : "pull requests"}`;
  if (opens === 0 && updates > 0) return `W${write}, in your name. Press again to confirm.`;
  const open = `Pushes ${opens === 1 ? "the branch" : "each branch"} to GitHub and opens ${opens === 1 ? "the pull request" : "the pull requests"} in your name.`;
  return `${open}${updates > 0 ? ` W${write}.` : ""}${ticketMove} Press again to confirm.`;
}

/** The press that opens the drafts or writes them on their open pull requests, or sends them back with a note: a one-way act, so it takes a second press. */
function OpenDecide({ threadId, task, artifact }: { threadId: string; task: Task; artifact: PullsArtifact }) {
  const rpc = useRpc<typeof rpcContract>();
  const config = useConfig(threadId);
  const ticketMove =
    task.keys.length > 0 && config?.openedStatus
      ? ` Then moves ${task.keys.join(", ")} to ${config.openedStatus}.`
      : "";
  return (
    <DecideBar
      key={artifact.version}
      approveLabel={draftsPress(task)}
      confirm={draftsConfirm(task, ticketMove)}
      showIn={threadId}
      onDecide={(decision, note, showId) => rpc.call("pulls_decide", { threadId, version: artifact.version, decision, note, ...(showId ? { showId } : {}) })}
    />
  );
}

/** The drafts as a card of their own in On you: each draft as it goes out in the user's name, and the press. */
export function OpenCard({ threadId, task }: { threadId: string; task: Task }) {
  const drafts = draftsLeft(task);
  const showRepo = spansRepos([...task.opened.map((pull) => pull.repo), ...drafts.map((draft) => draft.repo)]);
  if (!task.pulls) return null;
  return (
    <div className={cn("flex flex-col", space.gap[4])}>
      {drafts.map((draft) => (
        <Draft key={draft.repo} draft={draft} showRepo={showRepo} />
      ))}
      <OpenDecide threadId={threadId} task={task} artifact={task.pulls} />
    </div>
  );
}

/** The approved draft of a pull request, which its Update writes: a newer one the user did not approve yet has its own press. */
const draftOf = (task: Task, pull: Pull): KeptDraft | null =>
  task.pulls?.status === "approved" ? (task.pulls.body.pulls.find((draft) => draft.repo === pull.repo) ?? null) : null;

/**
 * A merge as a card of its own in On you: the pull request it acts on, its state line and its press, as
 * the pane's row draws them.
 */
export function PullActCard({ threadId, task, pull }: { threadId: string; task: Task; pull: Pull }) {
  return (
    <ul className="flex flex-col">
      <OpenedPull
        threadId={threadId}
        pull={pull}
        keys={task.keys}
        isLast={task.opened.filter((each) => each.state !== "merged").length === 1}
        draft={draftOf(task, pull)}
        replies={task.replies}
      />
    </ul>
  );
}

/** `onPage`: on the task page the view also says what is left once the work lands. */
function PullsPane({ threadId, task, artifact, onPage }: { threadId: string; task: Task; artifact: PullsArtifact | null; onPage: boolean }) {
  const rpc = useRpc<typeof rpcContract>();
  const refresh = useAct();
  const replies = useReplies(threadId, task.replies);
  const drafts = draftsLeft(task);
  // A closed task's session takes no decision: the drafts and replies stay to read, and one line says why nothing is asked.
  const closed = useTaskClosed(threadId);
  const refused = closed && (artifact?.status === "waiting" || task.replies?.status === "waiting");
  const held = artifact?.status === "waiting" && !closed ? heldBy(task) : null;
  const pullsWaiting = artifact?.status === "waiting" && !closed && !held;
  const repliesWaiting = replies.footer !== null;
  const openPulls = livePulls(task).length;
  const pullsAsk = pullsWaiting
    ? {
        question: `${draftsPress(task)}?`,
        action: artifact ? <OpenDecide threadId={threadId} task={task} artifact={artifact} /> : null,
      }
    : null;
  // The replies are the pane's decision when no draft waits; with drafts waiting, they are an ask of their own before them.
  const repliesAsk = repliesWaiting ? { question: task.replies?.body.replies.length === 0 ? "Correct the description?" : "Post the replies?", action: replies.footer } : null;
  const shown = sectionsOf(PULLS_SECTIONS, task);
  const afterwards = onPage && task.built ? leftOf(task.built, task.steps) : [];
  const sentBack = artifact?.status === "sent-back" && artifact.note ? artifact.note : null;
  const withdrawn = artifact ? withdrawnLine(artifact) : null;
  // A repo chip says something only when the pull requests span more than one repo.
  const showRepo = spansRepos([...task.opened.map((pull) => pull.repo), ...drafts.map((draft) => draft.repo)]);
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
      asks={
        pullsAsk && repliesAsk
          ? [{ key: "replies", question: repliesAsk.question, children: (<>{replies.section}{replies.footer}</>) }]
          : []
      }
      final={pullsAsk ?? repliesAsk}
      shown={pullsAsk && repliesAsk ? { ...shown, open: shown.open.filter((section) => section.id !== "replies") } : shown}
      draw={{
        opened: () => (
          <>
            <ul className={cn("flex flex-col", space.gap[2])}>
              {task.opened.map((pull) => (
                <OpenedPull
                  key={pull.repo}
                  threadId={threadId}
                  pull={pull}
                  keys={task.keys}
                  isLast={task.opened.filter((each) => each.state !== "merged").length === 1}
                  draft={draftOf(task, pull)}
                  replies={task.replies}
                />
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
        replies: () => replies.section,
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
        drafts: () => (
          <div className={cn("flex flex-col", space.gap[4])}>
            {drafts.map((draft) => (
              <Draft key={draft.repo} draft={draft} showRepo={showRepo} />
            ))}
          </div>
        ),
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

