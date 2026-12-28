// What a task's open pull requests are now: each read from GitHub on the task's and the pulls schedule's
// demand, the user's merge from the Land sheet, and the plugin's push of a resting session's commits. A merge that
// finishes a task closes it.
// A session records here that a pull request's failed checks wait on someone outside the task (visor_checks_wait).
import { isDeepStrictEqual } from "node:util";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { differsInNothing, itemKey, line, shortCommit, warnAwake, type Differs, type KeptDraft, type Pull, type SeenText, type RpcInput, type Task } from "../../model/index.js";
import { ticketWaits } from "../../read/waits.js";
import { code, messageOf, refuse, SLOW_READ_CRON, type Command, type Notice } from "../../kernel/index.js";
import { mechanicRefusal } from "../../read/mechanic.js";
import { approvedDraft, isLive, livePulls } from "../../read/asks.js";
import { mergeRefusal } from "../../read/merge.js";
import { checksWaitOutside, isWorking, mergeOver, moveOf } from "../../read/move.js";
import type { PullsDeps } from "./index.js";

/** How long a write on GitHub (a merge, a push, an update) may take on the host: a push of a large branch takes most of it. */
export const GH_WRITE_MS = 120_000;
/** How long checks may wait on someone outside before the plugin sends the session to check whether the wait cleared: a spent budget or a down runner clears within the hour or needs a person. */
const OUTSIDE_RECHECK_MS = 60 * 60_000;
/** How often a task is read again while its checks have not finished: a read right after a push can come before GitHub registers the head's checks. */
const SETTLE_READ_MS = 2 * 60_000;
/** How long the checks are followed before the pulls schedule alone reads the task: a large repo's checks run about a quarter of an hour from the first check to the gate. */
const SETTLE_BUDGET_MS = 60 * 60_000;
const RUN_ID = /\/actions\/runs\/(\d+)\//;
const REPO_OF_URL = /github\.com\/([^/]+\/[^/]+)\/pull\//;

/** A pull request whose checks have not finished on its head: GitHub registers none yet, or they run. */
const checksUnsettled = (task: Pick<Task, "opened">): boolean => livePulls(task).some((pull) => pull.checks === "none" || pull.checks === "running");

function outsideRecheck(pull: Pull & { outside: NonNullable<Pull["outside"]> }): Notice {
  const runs = [...new Set(pull.outside.run.split("\n").flatMap((link) => link.match(RUN_ID)?.[1] ?? []))];
  const repo = pull.url.match(REPO_OF_URL)?.[1] ?? pull.repo;
  const rerun = runs.length > 0 ? runs.map((id) => code(`gh run rerun ${id} --failed -R ${repo}`)).join(", ") : code(`gh run rerun <id> --failed -R ${repo}`);
  return {
    title: `The checks on ${pull.repo} wait on ${pull.outside.who} for over an hour`,
    data: { intro: `What you recorded on ${pull.url}, quoted:`, lines: [pull.outside.evidence] },
    next: `Check whether that wait cleared. If it did, rerun the failed checks with ${rerun} and say what you saw. If it did not, end your turn in one line.`,
  };
}

/** What still differs of a recorded difference, by a new read: only what the record named, so a bot's later edit of the body asks the user nothing. */
function stillDiffers(recorded: Differs, read: Differs | null): Differs | null {
  if (!read) return null;
  const reviewers = read.reviewers.filter((reviewer) => recorded.reviewers.includes(reviewer));
  const still = {
    title: recorded.title === null ? null : read.title,
    body: recorded.body === null ? null : read.body,
    reviewers,
    refused: reviewers.length > 0 ? read.refused : null,
  };
  return differsInNothing(still) ? null : still;
}

export function createLive(bb: BbPluginApi, deps: PullsDeps) {
  const { host, outward, readTask, updateTask, requireTask, openThreads, reposOf, loginFor, ghFor, refreshTickets, afterMerge, closeFinished, moved, sendOnce, forgetSent, remember } = deps;

  /** Write a draft's title, body and reviewers on its open pull request, in the user's name, and read how GitHub still differs from it. Given the text the user saw, it writes nothing over another: `unseen`. */
  async function writeDraft(threadId: string, hostId: string, path: string, url: string, draft: KeptDraft, seen: SeenText | null = null): Promise<{ differs: Pull["differs"]; unseen?: true }> {
    return outward("updatePull", threadId, async () => host.call(
      "updatePull",
      { path, url, title: draft.title, body: draft.body, reviewers: draft.reviewers, seen, login: await loginFor(path), gh: await ghFor(path) },
      { hostId, timeoutMs: GH_WRITE_MS },
    ));
  }

  /** Read each open pull request from GitHub. A read that fails keeps the last one, except for the repo named in `strict`, whose failed or empty read throws: a one-way act never judges a stale read. `unread` takes why each one was not read. */
  async function refreshPulls(threadId: string, task: Task, strict: string | null = null, unread: string[] = []): Promise<Task> {
    if (task.opened.length === 0) return task;
    const { hostId, repos } = await reposOf(threadId, task);
    const opened: Pull[] = [];
    for (const pull of task.opened) {
      const repo = repos.find((each) => each.name === pull.repo);
      if (!repo || pull.state === "merged" || pull.state === "closed") {
        if (!repo && (pull.state === "open" || pull.state === "draft")) unread.push(`${pull.repo} is not a repo of this task`);
        opened.push(pull);
        continue;
      }
      const draft = pull.differs ? approvedDraft(task, pull.repo) : null;
      let status;
      try {
        status = await host.call(
          "pullStatus",
          { path: repo.path, gh: await ghFor(repo.path), login: await loginFor(repo.path), draft: draft && { title: draft.title, body: draft.body, reviewers: draft.reviewers, refused: pull.differs?.refused ?? null } },
          { hostId },
        );
      } catch (cause) {
        if (pull.repo === strict) throw new Error(`The ${pull.repo} pull request could not be read from GitHub, so nothing was done: ${messageOf(cause)}`);
        warnAwake(bb.log, `pull status failed for ${pull.url}`, cause);
        unread.push(`the ${pull.repo} pull request: ${messageOf(cause)}`);
        opened.push(pull);
        continue;
      }
      if (!status && pull.repo === strict) throw new Error(`GitHub shows no ${pull.repo} pull request for the branch, so nothing was done`);
      if (!status) unread.push(`GitHub shows no ${pull.repo} pull request for the folder's branch`);
      // A wait recorded on failed checks ends once they no longer fail.
      // A recorded difference is read again against its draft, so one settled on GitHub clears; with no approved draft to compare, it stays.
      opened.push(status ? { ...pull, ...status, differs: draft && pull.differs ? stillDiffers(pull.differs, status.differs) : pull.differs, outside: status.checks === "failing" ? pull.outside : null, readAt: Date.now() } : pull);
    }
    // Each pull takes its read, found by the url the task stored: a pull opened during the reads stays as it was written.
    const read = new Map(task.opened.map((pull, index) => [pull.url, { before: pull, now: opened[index] ?? pull }]));
    const written = await updateTask(threadId, (latest) => ({ ...latest, opened: latest.opened.map((pull) => {
      const found = read.get(pull.url);
      if (!found) return pull;
      // A Keep, an Update or a new draft pressed during the reads wrote what differs: the read, older, leaves it.
      const pressed = !isDeepStrictEqual(pull.differs, found.before.differs) || pull.draftVersion !== found.before.draftVersion;
      return pressed ? { ...found.now, differs: pull.differs, draftVersion: pull.draftVersion } : found.now;
    }) }));
    if (opened.some((pull, index) => pull.state === "merged" && task.opened[index]?.state !== "merged")) {
      void closeFinished(threadId).catch((cause) => bb.log.warn(`merged task not closed for ${threadId}: ${String(cause)}`));
    }
    followChecks(threadId, written);
    return written;
  }

  /** A task's pull requests and tickets read now, unless it is merged and moved on: such a task is never read again. */
  async function readNow(threadId: string, unread: string[] = []): Promise<Task> {
    const stored = await requireTask(threadId);
    if (mergeOver(stored)) return stored;
    const task = await refreshPulls(threadId, stored, null, unread);
    return refreshTickets(threadId, task).catch(() => task);
  }

  bb.agents.registerTool({
    name: "visor_checks_wait",
    description:
      "Record that a repo's failed checks wait on someone outside the task, when no commit of the task can fix them: a spent Actions budget or billing limit, a missing secret or permission, a runner or service that is down, a check that only its owner can change. Read the failing runs first. The task then waits on them, and the plugin stops sending you to fix the checks until a new run or a new commit fails.\n- who: the person, team or limit it waits on, as the task list shows it (\"the GitHub Actions budget\", \"the DevOps team\").\n- evidence: what you read that shows it, in one line, with the run's link (an annotation, a log line).",
    presentation: { label: { pending: "Recording the checks' wait", completed: "Recorded the checks' wait" } },
    parameters: z.object({ repo: z.string().trim().min(1), who: line, evidence: line }),
    async execute({ repo: name, who, evidence }, { threadId }) {
      const mechanic = mechanicRefusal(await readTask(threadId));
      if (mechanic) return refuse(mechanic);
      let task: Task;
      try {
        task = await refreshPulls(threadId, await requireTask(threadId), name);
      } catch (cause) {
        return refuse(messageOf(cause));
      }
      const pull = livePulls(task).find((each) => each.repo === name);
      if (!pull) return refuse(`${name} has no open pull request in this task.`);
      if (pull.checks !== "failing" || !pull.failedRun) return refuse(`The checks on the ${name} pull request do not fail (${pull.checks}): there is nothing to wait on.`);
      const outside = { who, evidence, run: pull.failedRun, at: Date.now() };
      await updateTask(threadId, (latest) => ({
        ...latest,
        opened: latest.opened.map((each) => (each.url === pull.url ? { ...each, outside } : each)),
      }));
      // The wait ends the "Fix the checks" sent before: a new run that fails, even before the next read, is sent again.
      await forgetSent(threadId);
      return `Recorded: the checks on ${name} wait on ${who}. The task reads as waiting until a new run or a new commit fails. End your turn with one line.`;
    },
  });

  const handlers = {
    pulls_refresh: async ({ threadId }: RpcInput<"pulls_refresh">) => {
      const unread: string[] = [];
      const read = await afterMerge(threadId, await readNow(threadId, unread)).catch(() => requireTask(threadId));
      // The user pressed for a read: one that found nothing must say so, or the page stands as it was with no word.
      if (unread.length > 0) throw new Error(unread.join("; "));
      return read;
    },

    pull_merge: async ({ threadId, repo: name, head, base }: RpcInput<"pull_merge">) => {
      const task = await refreshPulls(threadId, await requireTask(threadId), name);
      const pull = task.opened.find((each) => each.repo === name);
      if (!pull) throw new Error(`${name} has no pull request`);
      if (pull.state !== "open") throw new Error(`The ${name} pull request is ${pull.state}`);
      const refusal = mergeRefusal(pull);
      if (refusal) throw new Error(refusal);
      if (!pull.head) throw new Error(`GitHub names no head commit for the ${name} pull request, so nothing was merged`);
      if (pull.head !== head) throw new Error(`The ${name} pull request is now at commit ${shortCommit(pull.head)}, not the one you saw: read it, then press Merge again`);
      // GitHub moves a stacked pull request to another branch, at the same commit, once the one under it merged.
      if (pull.base !== base) throw new Error(`The ${name} pull request now merges into ${pull.base ?? "a branch GitHub does not name"}, not into ${base ?? "the branch you saw"}: read it, then press Merge again`);
      const { url, head: seen } = pull;
      const { hostId, repos } = await reposOf(threadId, task);
      const repo = repos.find((each) => each.name === name);
      if (!repo) throw new Error(`${name} is not a repo of this task`);
      await outward("mergePull", threadId, async () => host.call(
        "mergePull",
        { path: repo.path, url, head: seen, login: await loginFor(repo.path), gh: await ghFor(repo.path) },
        { hostId, timeoutMs: GH_WRITE_MS },
      ));
      // The merge commit is what the task's diff shows once merged; a failed read leaves it to the fill at the next load.
      const mergeCommit = await host
        .call("pullMergeCommit", { path: repo.path, gh: await ghFor(repo.path), url: pull.url }, { hostId })
        .then((read) => read.commit, (cause) => (bb.log.warn(`merge commit of ${pull.url} not read: ${String(cause)}`), null));
      const merged = await updateTask(threadId, (latest) => ({
        ...latest,
        opened: latest.opened.map((each) => (each.repo === name ? { ...each, state: "merged" as const, mergeCommit } : each)),
      }));
      await remember(threadId, merged, [
        { item: itemKey("pulls", pull.url), kind: "pulls", question: `Merge the ${name} pull request: ${pull.url}`, choice: "Merged", recommended: null, note: null, reversible: false },
      ]);
      const after = await afterMerge(threadId, merged).catch((cause) => {
        bb.log.warn(`after merge: ${String(cause)}`);
        return merged;
      });
      // The merge that finishes a task closes it: the thread rests, so no idle event comes for it.
      void closeFinished(threadId).catch((cause) => bb.log.warn(`merged task not closed for ${threadId}: ${String(cause)}`));
      return after;
    },

    pull_update: async ({ threadId, repo: name, keep, seen }: RpcInput<"pull_update">) => {
      const task = await requireTask(threadId);
      const pull = task.opened.find((each) => each.repo === name);
      if (!pull) throw new Error(`${name} has no pull request`);
      if (!pull.differs) throw new Error(`The ${name} pull request matches its draft`);
      if (pull.state !== "open" && pull.state !== "draft") throw new Error(`The ${name} pull request is ${pull.state}`);
      const record = (differs: Pull["differs"]) =>
        updateTask(threadId, (latest) => ({ ...latest, opened: latest.opened.map((each) => (each.repo === name ? { ...each, differs } : each)) }));
      if (keep) {
        // A text GitHub took since the sheet drew it is one the user did not leave as it is: they read it first.
        if (pull.differs.title !== seen.title || pull.differs.body !== seen.body) throw new Error(`The ${name} pull request's text changed on GitHub since you read it: read it again, then leave it`);
        const kept = await record(null);
        await remember(threadId, kept, [
          { kind: "pulls", question: `Update the ${name} pull request to its draft: ${pull.url}`, choice: "Kept as it is", recommended: null, note: null },
        ]);
        return kept;
      }
      if (task.pulls && task.pulls.status !== "approved") throw new Error(`The ${name} draft is ${task.pulls.status}: only a draft you approved is written on its pull request`);
      const draft = approvedDraft(task, name);
      if (!draft) throw new Error(`The ${name} pull request has no draft to write on it`);
      const { hostId, repos } = await reposOf(threadId, task);
      const repo = repos.find((each) => each.name === name);
      if (!repo) throw new Error(`${name} is not a repo of this task`);
      const { differs, unseen } = await writeDraft(threadId, hostId, repo.path, pull.url, draft, seen);
      const updated = await record(differs);
      if (unseen) throw new Error(`The ${name} pull request's text changed on GitHub since you read it, so nothing was written: read it again`);
      await remember(threadId, updated, [
        { kind: "pulls", question: `Update the ${name} pull request to its draft: ${pull.url}`, choice: "Updated", recommended: null, note: null, reversible: false },
      ]);
      return updated;
    },
  };

  /**
   * Push each commit the session made for an open pull request (a fix, a rebase), with a lease on GitHub's head: only
   * once the session rests, never while it works or while the task is held, checked again before each push. Each push
   * judges a fresh read of its pull request alone. One that fails is told to the session once per commit, with what
   * failed: it fixes what a commit can fix, or asks the user, and the next read offers the push again.
   */
  async function pushFixes(threadId: string, task: Task): Promise<Task> {
    for (const { repo: name } of livePulls(task).filter((pull) => pull.push)) {
      const fresh = await refreshPulls(threadId, await requireTask(threadId), name).catch((cause) => (warnAwake(bb.log, `the ${name} pull request not read before its push for ${threadId}`, cause), null));
      const pull = fresh?.opened.find((each) => each.repo === name);
      if (!fresh || fresh.hold || !pull?.push || !isLive(pull)) continue;
      const thread = await bb.sdk.threads.get({ threadId });
      if (thread.archivedAt || isWorking(thread)) break;
      const { hostId, repos } = await reposOf(threadId, fresh);
      const repo = repos.find((each) => each.name === name);
      if (!repo) continue;
      try {
        const { pushed, seen } = await outward("pushPull", threadId, async () => host.call("pushPull", { path: repo.path, gh: await ghFor(repo.path) }, { hostId, timeoutMs: GH_WRITE_MS }));
        if (!seen) bb.log.warn(`GitHub did not show ${pushed} on ${pull.url} after the push, or its read failed: the next read offers the push again`);
      } catch (cause) {
        warnAwake(bb.log, `push to the ${name} pull request failed for ${threadId}`, cause);
        await sendOnce(threadId, `push-failed:${pull.url}:${pull.push.to}`, {
          title: `The plugin could not push your commit to the ${name} pull request`,
          data: { intro: `What the push of ${shortCommit(pull.push.to)} to ${pull.url} said:`, lines: [messageOf(cause)] },
          next: "Fix what a commit of the task can fix (a hook, a conflict), commit, and rest: the plugin pushes again. When only the user can fix it (a login, a branch rule), ask them with visor_ask.",
        });
      }
    }
    return livePulls(task).some((pull) => pull.push) ? refreshPulls(threadId, await requireTask(threadId)) : task;
  }

  // A session that rests may have committed a fix or a rebase: its pull requests are read, and what it committed pushed.
  bb.events.on("thread.idle", ({ thread }) => {
    void (async () => {
      const task = await readTask(thread.id);
      if (task && livePulls(task).length > 0) await follow(thread.id);
    })().catch((cause) => bb.log.warn(`pull requests not read after the rest of ${thread.id}: ${String(cause)}`));
  });

  /** Read a task's pull requests and tickets, and act on its move, as the pulls schedule does for every open task on SLOW_READ_CRON. */
  async function follow(threadId: string): Promise<void> {
    const task = await readTask(threadId);
    if (!task) return;
    // A task merged and moved on is read again only for a step that waits on one of its tickets.
    if (mergeOver(task)) {
      if (ticketWaits(task).length > 0) await refreshTickets(threadId, task).catch((cause) => warnAwake(bb.log, `tickets not read for ${threadId}`, cause));
      return;
    }
    try {
      const live = livePulls(task).length > 0;
      const pulled = live ? await pushFixes(threadId, await refreshPulls(threadId, task)) : task;
      const read = await afterMerge(threadId, pulled.keys.length === 0 ? pulled : await refreshTickets(threadId, pulled));
      // Checks and reviews change a task's move while its session rests: a move that only sends
      // the session on, the plugin sends; one the chief can take wakes it; the user's goes to On you.
      // Every move that waits is offered, not only one this read changed: another read (the Open press,
      // a refresh) can store the change first. sendOn and the chief's wake each act once per move.
      // Checks that wait on someone outside past the hour: only the session can see whether the wait cleared.
      for (const pull of livePulls(read)) {
        const outside = checksWaitOutside(pull) ? pull.outside : null;
        if (outside && Date.now() - outside.at >= OUTSIDE_RECHECK_MS) await sendOnce(threadId, `outside:${pull.url}:${outside.at}`, outsideRecheck({ ...pull, outside }));
      }
      const after = moveOf(read, { working: false, pending: false });
      if (live && after.group === "needs-you") await moved(threadId);
      // A pull request that waits again ended the move sent before: the same break later is sent again.
      if (live && after.group === "waiting") await forgetSent(threadId);
    } catch (cause) {
      warnAwake(bb.log, `refresh failed for ${threadId}`, cause);
    }
  }

  /**
   * Each task's stretch of unsettled checks: the heads its open pull requests had when it began, and
   * when. A stretch is followed for SETTLE_BUDGET_MS once: past it, it stays here so the schedule's
   * next read does not follow the same heads again. A read that sees the checks settle ends it, and
   * a new head (a push) begins a new one.
   */
  const stretches = new Map<string, { heads: string; since: number }>();

  /** Read a task again every SETTLE_READ_MS while its checks have not finished, so a read taken before GitHub settled does not stand until the pulls schedule. */
  function followChecks(threadId: string, task: Task): void {
    if (!checksUnsettled(task)) {
      stretches.delete(threadId);
      return;
    }
    const heads = livePulls(task).map((pull) => pull.head).join(" ");
    if (stretches.get(threadId)?.heads === heads) return;
    const stretch = { heads, since: Date.now() };
    stretches.set(threadId, stretch);
    const next = () =>
      setTimeout(() => {
        if (stretches.get(threadId) !== stretch) return;
        bb.log.info(`reading ${threadId} again: its checks had not finished`);
        void follow(threadId)
          .then(async () => {
            const task = await readTask(threadId);
            if (stretches.get(threadId) !== stretch) return;
            if (!task || !checksUnsettled(task)) return void stretches.delete(threadId);
            if (Date.now() - stretch.since < SETTLE_BUDGET_MS) next();
            else bb.log.info(`checks of ${threadId} still not finished past the follow budget: only the pulls schedule reads it until a new push`);
          })
          .catch((cause) => warnAwake(bb.log, `checks of ${threadId} no longer followed`, cause));
      }, SETTLE_READ_MS).unref();
    next();
  }

  // Reviews, checks and ticket moves arrive on their own time: read every open
  // pull request and every ticket in flight on the slow read, so a task's
  // move follows them without a session.
  bb.background.schedule("pulls", SLOW_READ_CRON, async () => {
    for (const threadId of await openThreads()) await follow(threadId);
  });

  async function repoOf(threadId: string, name: string | undefined) {
    const task = await requireTask(threadId);
    const { hostId, repos } = await reposOf(threadId, task);
    return { hostId, repo: repos.find((each) => each.name === name) ?? repos[0] };
  }

  const refresh: Command = {
    name: "refresh",
    usage: [["bb visor refresh <thread-id>", "Read the task's tickets and pull requests now, unless it is merged and moved on"]],
    reads: true,
    thread: true,
    async run([threadId]) {
      const read = await readNow(threadId!);
      return { exitCode: 0, stdout: JSON.stringify({ tickets: read.tickets, opened: read.opened }, null, 2) };
    },
  };

  const prFacts: Command = {
    name: "pr-facts",
    usage: [["bb visor pr-facts <thread-id> [repo]", "Print who merged or closed the task's pull request, as GitHub records it"]],
    reads: true,
    thread: true,
    async run([threadId, name]) {
      const { hostId, repo } = await repoOf(threadId!, name);
      if (!repo) return { exitCode: 1, stderr: "The task has no repo." };
      const { facts } = await host.call("pullFacts", { path: repo.path, gh: await ghFor(repo.path) }, { hostId });
      return { exitCode: 0, stdout: facts };
    },
  };

  return { refreshPulls, writeDraft, repoOf, handlers, refresh, prFacts };
}

export type Live = ReturnType<typeof createLive>;
