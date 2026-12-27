// The landing domain: an accepted task lands on main, and a finished task closes by itself. The plugin
// rebases, rechecks and fast-forwards (landTask), and closes a task that landed, merged or changed no repo
// (closeFinished). The session never merges.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { awakeWithNetwork, CheckingState, HELD_DETAIL, LAND_TRIES, LandStage, landsOn, runsNoCheck, sleptSince, type HostClient, type LandProgress, type Left, type Land, type LandResult, type Hold, type LandWait, type RpcInput, type Task } from "../../model/index.js";
import { deciderOf, lastLines, short, untilAborted, type Kernel, type Notice } from "../../kernel/index.js";
import { afterLandingLeft, allMerged, awaitsLanding, hasLanded, isWorking, landingStopped, moveOf, nothingToLand } from "../../read/move.js";
import { squashTitleOf, untitledOf, untitledWords } from "../../read/title.js";
import { stopDetail, stopOf, type Stop } from "../../read/landing.js";
import type { Accepted, Build } from "../build/index.js";
import { BACKGROUND_WAIT_MS } from "../sessions/index.js";
import type { Tasks } from "../tasks/index.js";
import { PART_LINKS_NONE, type Repos } from "../repos/index.js";

export interface LandingDeps {
  host: HostClient;
  /** Why a swarm's part is not merged as it stands, or null: a file it changed that is not its own (the swarm domain). */
  outsideOf(threadId: string, task: Task): Promise<string | null>;
  said: Kernel["said"];
  outward: Kernel["outward"];
  notice: Kernel["notice"];
  readTask: Tasks["readTask"];
  updateTask: Tasks["updateTask"];
  requireTask: Tasks["requireTask"];
  openThreads: Tasks["openThreads"];
  closeTask: Tasks["closeTask"];
  /** Move a task's own cards to done once it ended (the tickets domain). */
  finishCards: (threadId: string) => Promise<void>;
  /** Each repo of a task with its main checkout and its check (the build domain). */
  repoChecks: Build["repoChecks"];
  /** The repos of a task whose branch holds commits its base lacks (the repos domain). */
  aheadOf: Repos["aheadOf"];
  /** Subscribe to each Accept of what was built (the build domain). */
  onAccepted: Build["onAccepted"];
  /** The bb terminals of a task's Go presses whose command still runs (the decisions domain). */
  runningGoes: (task: Task) => Promise<string[]>;
  /** A move changed while the session rests: send it on, or wake the chief (the sessions domain). */
  moved: (threadId: string) => Promise<void>;
  /** A background command or agent of the session still runs after its turn ended (the sessions domain). */
  waitsOnBackground: (threadId: string) => Promise<boolean>;
  /** Tell the chief about a task; throws when no chief is there to tell. */
  notifyChief: (threadId: string, content: Notice) => Promise<void>;
  /** Keep for the chief's next read that its task landed on main (the chief domain); a task not under it keeps nothing. */
  chiefLanded: (threadId: string) => Promise<void>;
}

/** How often a finished task whose Go command still runs is read again for its close, and for how long at most. */
const GO_RECHECK_MS = 10_000;
const GO_HOLD_MS = 30 * 60_000;

/**
 * How long one wait on a landing job lasts at most: its answer brings the stage the job is in, which the task records.
 * The row and the pane then trail the job by 5 seconds at most, at one host call each 5 seconds a landing runs, and the
 * task is written only when the stage or its last line changed.
 */
const LAND_WAIT_MS = 5_000;
/** How many waits in a row may throw before the landing stops on the user, and the pause after each. */
const LAND_WAIT_THROWS = 3;
const LAND_WAIT_PAUSE_MS = 10_000;
/** How long a landing stopped past its budget is waited on for its end: the host's wait for git, and its grace. */
const LAND_STOP_WAIT_MS = 6 * 60_000;
/** What a landing may run past its commands' timeouts (git, the host's own steps) before it reads as stuck. */
const LAND_MARGIN_MS = 10 * 60_000;
/** How often a landing a sleep cut asks whether the machine is fully awake: one host call a minute while the machine sleeps. */
const LAND_WAKE_POLL_MS = 60_000;
/** The background service that takes up, after a restart, the landings the plugin before it left. */
export const RESUME_SERVICE = "landing-resume";
/** Why a press on a stopped landing is refused once it no longer stops. */
const NO_STOP = "No landing waits on you";
/** The host's name for one try of a task's landing: the task, and when the try started. */
const jobOf = (threadId: string, at: number) => `${threadId}@${at}`;
/** The task a job of the host is a try of. */
const threadOfJob = (job: string) => job.slice(0, job.lastIndexOf("@"));

/** What a stop says of the title of the one commit main gets: it comes from the accepted report, so no commit changes it. */
function titleLines(task: Task): string[] {
  const body = task.built?.body;
  const titles = [body?.landTitle, ...(body?.landTitles ?? []).map((each) => each.title)].filter((title) => title != null);
  if (titles.length === 0) return [];
  return [`Main gets your commits as one, titled ${titles.map((title) => `"${title}"`).join(" and ")}. If the fault is in that title, change no file: report again with another one.`];
}

/** What a session reads of a landing stop that is its to fix. */
const fixNotice = ({ cause, printed, log }: Stop, task: Task): Notice => {
  const onto = landsOn(task);
  return {
    title: `The plugin could not land this task on ${onto}`,
    lines: [`${cause}.`, ...(log ? [`Full output: ${log} (read it for an error the last lines do not show).`] : []), ...titleLines(task)],
    ...(printed ? { data: { intro: "What the command printed last:", lines: [printed] } } : {}),
    next: `Fix it in your worktree and commit. For a conflict, rebase on ${onto} yourself, resolve it, and finish the rebase. Do not run the check and do not touch ${onto}: the plugin rechecks and lands again once you end your turn with no command of yours still running.`,
  };
};

export function createLanding(bb: BbPluginApi, deps: LandingDeps) {
  const { host, said, outward, notice, readTask, updateTask, requireTask, openThreads, closeTask, finishCards, repoChecks, aheadOf, onAccepted, runningGoes, moved, waitsOnBackground, notifyChief, chiefLanded } = deps;

  /** Since when each task's landing waits on its resting session's background command, by thread. */
  const backgroundSince = new Map<string, number>();
  /** The tasks whose landTask runs now: an Accept and an idle that come together start one landing. */
  const starting = new Set<string>();

  /**
   * The session runs a turn, or rests on a command or an agent of its own that still runs, such as a commit's
   * checks. A background wait past BACKGROUND_WAIT_MS no longer counts, and its end starts the landing.
   */
  async function sessionWorks(threadId: string): Promise<boolean> {
    if (isWorking(await bb.sdk.threads.get({ threadId }))) return true;
    if (!(await waitsOnBackground(threadId))) return false;
    let since = backgroundSince.get(threadId);
    if (since === undefined) {
      since = Date.now();
      backgroundSince.set(threadId, since);
      // A session that rests on a command that never ends may never rest again: the end of the wait starts the landing.
      setTimeout(() => void landTask(threadId).catch((cause) => bb.log.warn(`landing of ${threadId} not started past its background wait: ${String(cause)}`)), BACKGROUND_WAIT_MS + 1).unref();
    }
    if (Date.now() - since <= BACKGROUND_WAIT_MS) return true;
    bb.log.warn(`landing of ${threadId} starts past its session's background command, which still runs past the background wait`);
    return false;
  }

  /**
   * Land an accepted task on main, or a swarm's part on its swarm's branch: the plugin rebases,
   * rechecks and fast-forwards, or runs the project's own land command; the
   * session never merges. It starts only once the session rests with no command of its own running: a commit
   * still in flight would leave the worktree dirty. The session's next rest starts it. What stops it goes
   * to the session, and the plugin tries again when the session rests. A held task starts none: the rest after
   * its resume starts it.
   */
  async function landTask(threadId: string): Promise<void> {
    if (starting.has(threadId)) return;
    starting.add(threadId);
    try {
      const task = await requireTask(threadId);
      // Only a report the user accepted lands, and only on a project that lands on main.
      if (task.built?.status !== "approved" || task.landing !== "main") return;
      if (task.land?.state === "landing" || task.land?.state === "landed") return;
      if (task.checking?.state === CheckingState.running) {
        bb.log.info(`landing of ${threadId} waits for the check of a later report, which takes the place of the accepted one`);
        return;
      }
      if (task.hold) {
        bb.log.info(`landing of ${threadId} waits for its hold (${task.hold.how} by ${task.hold.by}) to end`);
        return;
      }
      if (await sessionWorks(threadId)) {
        bb.log.info(`landing of ${threadId} waits for its session to rest with no command of its own running`);
        return;
      }
      backgroundSince.delete(threadId);
      await runLanding(threadId, task, (task.land?.tries ?? 0) + 1);
    } finally {
      starting.delete(threadId);
    }
  }

  /**
   * A hold stops the task's landing, queued or running, with every command it started. Its end then reads as stopped
   * for the hold, costs no try, and the rest after the resume starts it again. Main keeps what a git already pushed.
   */
  async function stopForHold(threadId: string): Promise<void> {
    const task = await readTask(threadId);
    if (task?.land?.state !== "landing") return;
    const { hostId, landRepos } = await landingRepos(threadId, task);
    const { stopped } = await host.call("landStop", { repos: landRepos.map(({ name, worktree, checkout, base }) => ({ name, worktree, checkout, base })) }, { hostId });
    bb.log.info(`hold of ${threadId} stopped ${stopped} landing command(s)`);
  }

  /** The repos of a task's landing as the host reads them, the host they live on, and why the landing cannot start, if it cannot. */
  async function landingRepos(threadId: string, task: Task) {
    const { hostId, repos, refusal } = await repoChecks(threadId, task);
    const { part } = task;
    const landRepos = repos.map((repo) => ({
      name: repo.name,
      worktree: repo.path,
      checkout: repo.checkout,
      // A part runs neither the whole check nor the land command: its swarm's lead runs both, on the way to main.
      check: part || runsNoCheck(repo.check) ? null : repo.check,
      // The landing skips its check only on a commit the report ran the whole check on, never its quick one.
      checked: task.built?.ran.find((each) => each.repo === repo.name && each.exit === 0 && each.command === repo.check)?.commit ?? null,
      base: part?.branch ?? task.repos.find((each) => each.name === repo.name)?.base ?? null,
      part: part !== null,
      land: part ? null : repo.land,
      crunch: repo.crunch,
      timeoutMs: repo.timeoutMs,
      title: repo.landTitle && task.built ? squashTitleOf(repo.name, repos, task.built.body) : null,
      squash: repo.squashes && task.built ? squashTitleOf(repo.name, repos, task.built.body) : null,
    }));
    const untitled = repos.find((repo) => repo.landTitle && !(task.built && squashTitleOf(repo.name, repos, task.built.body)));
    const noTitle = untitled ? `The project of ${untitled.name} lands each branch as one titled commit, and the accepted report gives no landTitle: its session must report again with one, and the user accept that report.` : null;
    const bare = task.built ? untitledOf(repos, task.built.body) : [];
    const ahead = bare.length > 0 ? await aheadOf(threadId, task) : [];
    const unnamed = bare.filter((name) => ahead.includes(name));
    const noSquashTitle = unnamed.length > 0 ? `${untitledWords(unnamed, repos)} The accepted report gives none: its session must report again with it, and the user accept that report.` : null;
    // The landing's commands may run their timeouts one after another; past that and a margin, it is stuck.
    const budgetMs = repos.reduce((sum, repo) => sum + repo.timeoutMs, LAND_MARGIN_MS);
    const linked = part && task.repos.length > 0 ? PART_LINKS_NONE : null;
    return { hostId, landRepos, refusal: refusal ?? linked ?? noTitle ?? noSquashTitle ?? (await deps.outsideOf(threadId, task)), budgetMs };
  }
  type LandingRepos = Awaited<ReturnType<typeof landingRepos>>;

  /** One try of a task's landing: start the host's job, then wait for its end. */
  async function runLanding(threadId: string, task: Task, tries: number): Promise<void> {
    const at = Date.now();
    let stands = true;
    // The try's trail starts at its turn, after the wait for the session to rest that came before it.
    await updateTask(threadId, (latest) => {
      // A report taken back, or a hold, since the landing was asked for: this write is where it stops or starts.
      stands = latest.land?.state === "landing" || (latest.built?.status === "approved" && !latest.hold);
      if (!stands) return latest;
      const rest = latest.landTrail.at(-1)?.stage === LandStage.rest ? latest.landTrail.slice(-1) : [];
      return { ...latest, land: { state: "landing", tries, detail: null, commits: [], ranBy: latest.land?.ranBy ?? null, whose: null, stages: [], ahead: null, line: null, lines: [], at }, landTrail: [...rest, { stage: LandStage.turn, at }] };
    });
    if (!stands) return bb.log.info(`landing of ${threadId} not started: its report no longer stands, or it is held`);
    await settleLanding(threadId, task, tries, at, async (repos) =>
      outward("land", threadId, async () => {
        await host.call("land", { job: jobOf(threadId, at), repos: repos.landRepos }, { hostId: repos.hostId });
        return watchLanding(threadId, repos, at);
      }),
    );
  }

  /** A landing the plugin's restart cut off: wait on its job again, from when its try started. */
  async function resumeLanding(threadId: string, task: Task, land: Land): Promise<void> {
    await settleLanding(threadId, task, land.tries, land.at, (repos) => watchLanding(threadId, repos, land.at));
  }

  // bb disposes the plugin it reloads or stops, and refuses its host calls and writes from then on: its waits end
  // with no word, and the plugin that loads next waits on each landing again.
  const disposed = new AbortController();
  bb.onDispose(() => disposed.abort());

  /** How many times in a row the host lost each task's landing, by thread, since this plugin loaded. */
  const lostRuns = new Map<string, number>();

  /**
   * Read a try's repos, wait on its job, and record its end. A job the host lost with nothing on main (its worker
   * ended, as a reload of the plugin ends it) runs again on the same try: the try did not fail. So does a job whose
   * command a sleep of the machine timed out, once the machine is fully awake.
   */
  async function settleLanding(threadId: string, task: Task, tries: number, at: number, wait: (repos: LandingRepos) => Promise<LandResult | "lost">): Promise<void> {
    let ended: LandResult | "lost";
    let hostId: string | null = null;
    try {
      const repos = await landingRepos(threadId, task);
      hostId = repos.hostId;
      ended = repos.refusal ? { state: "stopped", repo: "", why: repos.refusal, output: "", whose: "user" } : await wait(repos);
    } catch (cause) {
      ended = { state: "stopped", repo: "", why: short(cause), output: "", whose: "user" };
    }
    if (disposed.signal.aborted) return;
    if (ended !== "lost" && ended.state === "stopped" && ended.slept && hostId !== null) {
      bb.log.info(`landing of ${threadId} cut by the machine's sleep on try ${tries}: it runs again after a full wake`);
      while (!(await awakeWithNetwork(host, hostId))) {
        await new Promise((resolve) => setTimeout(resolve, LAND_WAKE_POLL_MS));
        if (disposed.signal.aborted) return;
      }
      return runLanding(threadId, task, tries);
    }
    if (ended !== "lost") {
      lostRuns.delete(threadId);
      await recordProgress(threadId, at, ended.progress);
      return endLanding(threadId, task, tries, ended);
    }
    const lost = (lostRuns.get(threadId) ?? 0) + 1;
    lostRuns.set(threadId, lost);
    bb.log.warn(`landing of ${threadId} lost by the host on try ${tries} (${lost} in a row), started at ${at}`);
    if (lost < LAND_TRIES) return runLanding(threadId, task, tries);
    lostRuns.delete(threadId);
    return endLanding(threadId, task, tries, { state: "stopped", repo: "", why: "the host lost the landing, and main does not hold it", output: "", whose: "user" });
  }

  /**
   * Wait on a task's landing job until it ends, however long it runs: each wait
   * stays under the host call's cap. A wait that throws (the host worker went)
   * is asked again after a pause, as the next one reads the job or the repos. A
   * job past its budget is stopped, its commands with it, so it frees what it holds.
   */
  async function watchLanding(threadId: string, repos: LandingRepos, at: number): Promise<LandResult | "lost"> {
    // The budget counts from the job's turn: a job queued behind another on its repo has not started.
    let since = at;
    const waitRepos = repos.landRepos.map(({ name, worktree, checkout, base }) => ({ name, worktree, checkout, base }));
    let thrown = 0;
    for (;;) {
      let wait: LandWait;
      try {
        wait = await host.call("landWait", { job: jobOf(threadId, at), repos: waitRepos, waitMs: LAND_WAIT_MS }, { hostId: repos.hostId, timeoutMs: LAND_WAIT_MS + 60_000 });
        thrown = 0;
      } catch (cause) {
        if (disposed.signal.aborted) throw cause;
        thrown += 1;
        bb.log.warn(`landing wait ${thrown} failed for ${threadId}: ${String(cause)}`);
        if (thrown >= LAND_WAIT_THROWS) return { state: "stopped", repo: "", why: `the host did not answer: ${short(cause)}`, output: "", whose: "user" };
        await new Promise((resolve) => setTimeout(resolve, LAND_WAIT_PAUSE_MS));
        continue;
      }
      if (wait.state === "landed" || wait.state === "stopped" || wait.state === "lost") return wait.state === "lost" ? "lost" : wait;
      await recordProgress(threadId, at, wait.progress);
      if (wait.state === "queued") {
        since = Date.now();
        continue;
      }
      // A batch's land command may run longer than this task's own timeouts: the host says how long.
      const budgetMs = Math.max(repos.budgetMs, (wait.budgetMs ?? 0) + LAND_MARGIN_MS);
      if (Date.now() - since > budgetMs) {
        // A sleep counts in the budget and not in the work: the host's own timeout bounds the command.
        if (await sleptSince(host, repos.hostId, since)) {
          since = Date.now();
          continue;
        }
        const stopped = await host
          .call("landStop", { repos: waitRepos }, { hostId: repos.hostId })
          .then((answer) => answer.stopped > 0)
          .catch((cause) => (bb.log.warn(`landing of ${threadId} not stopped on the host: ${String(cause)}`), false));
        // The stop lets a git in the command finish: the job's own end says whether main holds it.
        const ended = stopped
          ? await host
              .call("landWait", { job: jobOf(threadId, at), repos: waitRepos, waitMs: LAND_STOP_WAIT_MS }, { hostId: repos.hostId, timeoutMs: LAND_STOP_WAIT_MS + 60_000 })
              .catch(() => null)
          : null;
        if (ended?.state === "landed") return ended;
        const minutes = Math.round(budgetMs / 60_000);
        const why = stopped ? `it still ran after ${minutes} minutes, and the plugin stopped it` : `it still ran after ${minutes} minutes, and the plugin could not stop it`;
        return { state: "stopped", repo: "", why, output: "", whose: "user" };
      }
    }
  }

  /**
   * Record the stages the host's job of a try planned and entered, when they changed. The try's trail is the host's,
   * after the wait for the session to rest that came before it; a later try's job leaves it as it is.
   */
  async function recordProgress(threadId: string, at: number, progress: LandProgress | undefined): Promise<void> {
    if (!progress) return;
    const recorded = (task: Task | null, ahead: Land["ahead"]) => {
      if (task?.land?.at !== at) return null;
      const from = task.landTrail.findIndex((entry) => entry.stage !== LandStage.rest);
      const trail = [...(from < 0 ? task.landTrail : task.landTrail.slice(0, from)), ...progress.trail];
      const land = { ...task.land, stages: progress.stages, ahead, line: progress.line ?? null, lines: progress.lines ?? [] };
      const same = JSON.stringify(trail) === JSON.stringify(task.landTrail) && JSON.stringify(land) === JSON.stringify(task.land);
      return same ? null : { ...task, land, landTrail: trail };
    };
    const task = await readTask(threadId);
    // The task ahead is named by its title, read once for each task the landing waits behind.
    const aheadThread = progress.ahead ? threadOfJob(progress.ahead) : null;
    const ahead = aheadThread === null ? null : task?.land?.ahead?.threadId === aheadThread ? task.land.ahead : { threadId: aheadThread, title: await titleOf(aheadThread) };
    // A wait that brings nothing new writes nothing: each write tells every pane the task changed.
    if (!recorded(task, ahead)) return;
    await updateTask(threadId, (latest) => recorded(latest, ahead) ?? latest);
  }

  /** A thread's title; its id, said in the log, when bb cannot read it. */
  async function titleOf(threadId: string): Promise<string> {
    try {
      return (await bb.sdk.threads.get({ threadId })).title ?? threadId;
    } catch (cause) {
      bb.log.warn(`no title read for ${threadId}, whose landing another waits behind: ${String(cause)}`);
      return threadId;
    }
  }

  /** Record how a landing try ended, tried being the task as the try read it, with the report it landed: landed closes the task, a stop the session can fix goes to it, any other stop waits on the user. */
  async function endLanding(threadId: string, tried: Task, tries: number, result: LandResult): Promise<void> {
    if (result.state === "landed") {
      await updateTask(threadId, (current) => ({ ...current, land: { state: "landed", tries, detail: null, commits: result.commits, ranBy: current.land?.ranBy ?? null, whose: null, stages: current.land?.stages ?? [], ahead: null, line: null, lines: [], at: Date.now() } }));
      await chiefLanded(threadId);
      await finishCards(threadId);
      // The landing stands whatever the close does: a failure to close is logged as one.
      await closeFinished(threadId).catch((cause) => bb.log.warn(`landed task not closed for ${threadId}: ${String(cause)}`));
      return;
    }
    const held = (await readTask(threadId))?.hold;
    if (held) return endHeld(threadId, tries, held);
    const cause = `${result.repo ? `${result.repo}: ` : ""}${result.why}`;
    const stop: Stop = { cause, printed: lastLines(result.output), log: result.log ?? null };
    // The detail carries what the command printed last, so the chief and the user read the cause without the log,
    // and names the log, which holds all the command printed, for the error the last lines cut.
    const detail = stopDetail(stop);
    // What only the user can fix (their main checkout, a setting) waits on them at once: the session cannot.
    const blocked = tries < LAND_TRIES && result.whose === "session";
    await updateTask(threadId, (current) => ({
      ...current,
      land: { state: blocked ? "blocked" : "stopped", tries, detail, commits: [], ranBy: current.land?.ranBy ?? null, whose: result.whose, stages: current.land?.stages ?? [], ahead: null, line: null, lines: [], at: Date.now() },
    }));
    if (!blocked) {
      // A stop is a move on the user: under Automatic the chief can run it again first.
      await moved(threadId).catch((cause) => bb.log.warn(`stopped landing not passed on for ${threadId}: ${String(cause)}`));
    } else {
      await notice(threadId, fixNotice(stop, tried));
    }
  }
  /** A landing that ended on a held task: the hold stopped it, the try does not count, and it waits for the resume. */
  async function endHeld(threadId: string, tries: number, held: Hold): Promise<void> {
    await updateTask(threadId, (current) => ({
      ...current,
      land: { state: "blocked", tries: tries - 1, detail: `${HELD_DETAIL}: ${held.why}`, commits: [], ranBy: current.land?.ranBy ?? null, whose: null, stages: current.land?.stages ?? [], ahead: null, line: null, lines: [], at: Date.now() },
    }));
    await notice(threadId, {
      title: "The plugin stopped this task's landing on purpose",
      lines: [`The ${held.by} holds this task: ${held.why}. Nothing in your work failed.`],
      next: "Change no code for this stop, and run no check or land command. The plugin lands the task again at your first rest after the hold ends.",
    });
  }

  /**
   * A task that landed on main, whose pull requests all merged, whose
   * accepted report changed no repo, or a mechanic task its session finished, with no step left, closes by itself, as the user's Close press does: never while
   * its session works, while anything on it waits on the user, or while a
   * worktree holds work. True when it closed the task.
   */
  /** Since when each finished task's close waits on a running Go command, by thread; one re-read is pending for each. */
  const holding = new Map<string, number>();
  const pending = new Set<string>();
  /**
   * Read a held close again later, once per thread however many calls held it. After GO_HOLD_MS the plugin stops
   * reading and says so in its log: the task stays open, as is safe, and the user's Close press still closes it.
   */
  function recheckClose(threadId: string): void {
    const since = holding.get(threadId) ?? Date.now();
    holding.set(threadId, since);
    if (pending.has(threadId)) return;
    if (Date.now() - since > GO_HOLD_MS) {
      bb.log.warn(`task ${threadId} stays open: a Go command of it still reads as running after ${GO_HOLD_MS / 60_000} minutes`);
      return;
    }
    pending.add(threadId);
    setTimeout(() => {
      pending.delete(threadId);
      void closeFinished(threadId).catch((cause) => bb.log.warn(`task not closed for ${threadId}: ${String(cause)}`));
    }, GO_RECHECK_MS).unref();
  }

  /**
   * The landing, the merge or the Accept that leaves nothing to land comes with no idle event, so the call there sends
   * a landed task's session on to its after-landing steps. On an idle event the sessions domain sends it on itself.
   */
  async function closeFinished(threadId: string, idle = false): Promise<boolean> {
    const thread = await bb.sdk.threads.get({ threadId });
    if (thread.archivedAt || isWorking(thread)) return false;
    const task = await readTask(threadId);
    if (!task) return false;
    // A landed task with after-landing steps left stays open: its session is sent on to them. Its waiters woke when its landing was written.
    if (hasLanded(task) && afterLandingLeft(task).length > 0) {
      if (!idle) await moved(threadId);
      return false;
    }
    if (task.steps.some((step) => step.state !== "done") || task.reopened) return false;
    const merged = allMerged(task);
    if (task.land?.state !== "landed" && !merged && !nothingToLand(task) && !task.finished) return false;
    // Closing archives the thread, which cuts a Go command still running in its bb terminal: the close waits for it.
    if ((await runningGoes(task)).length > 0) {
      recheckClose(threadId);
      return false;
    }
    // Finished is the task's move only once nothing on it waits on the user.
    if (moveOf(task, { working: false, pending: false }).group !== "resting") return false;
    holding.delete(threadId);
    const { closed, left } = await closeTask(threadId, false);
    if (!closed) await tellLeft(threadId, left);
    return closed;
  }

  /**
   * Tell the chief once that work left in a worktree keeps a finished task open: the plugin never closes work away.
   * The write claims the notice, so two closes at once tell it once; a notice that does not reach the chief is told again at the next close.
   */
  async function tellLeft(threadId: string, left: Left[]): Promise<void> {
    let claimed = false;
    await updateTask(threadId, (latest) => (latest.leftTold ? latest : ((claimed = true), { ...latest, leftTold: true })));
    if (!claimed) return;
    const held = left.map((each) =>
      each.problem
        ? `${each.repo}: ${each.problem}`
        : `${each.repo}, on ${each.branch}: files not committed: ${each.files}, commits that ${each.base} lacks: ${each.commits}`,
    );
    try {
      await notifyChief(threadId, {
        title: "Work left keeps this finished task open",
        lines: ["The task ended, and the plugin closes no worktree that holds work."],
        data: { intro: "What each worktree holds", lines: held },
        next: "Bring it to the user: they keep the work, or end the task anyway from the menu on its page.",
      });
    } catch (cause) {
      await updateTask(threadId, (latest) => ({ ...latest, leftTold: false }));
      throw cause;
    }
  }

  // On a project that lands on main, the Accept is the press that lands it: landTask lands only such a task.
  // An Accept that starts no turn gets no idle event to close the task, so one that leaves nothing to land closes now,
  // or sends its session on to its after-landing steps.
  onAccepted(({ threadId, task, startsTurn }: Accepted) => {
    void landTask(threadId).catch((cause) => bb.log.warn(`landing failed for ${threadId}: ${String(cause)}`));
    if (!startsTurn && nothingToLand(task)) {
      void closeFinished(threadId).catch((cause) => bb.log.warn(`unchanged task not closed for ${threadId}: ${String(cause)}`));
    }
  });

  // A landing the Accept held, or the session was asked to unblock, runs once the session rests,
  // and a task that finished while its session worked is closed then.
  function landRested(threadId: string): void {
    void (async () => {
      const task = await readTask(threadId);
      if (task && awaitsLanding(task)) await landTask(threadId);
      else await closeFinished(threadId, true);
    })().catch((cause) => bb.log.warn(`landing not retried or closed for ${threadId}: ${String(cause)}`));
  }
  bb.events.on("thread.idle", ({ thread }) => landRested(thread.id));

  // After a restart, a landing the plugin waited on is waited on again, and a held or blocked one whose session
  // rested meanwhile runs: that session's idle came while no plugin heard it. landTask reads the session itself.
  // Every other task is closed when it finished: each trigger of a close fires once, and one that came at a moment
  // the close refused, or while no plugin heard it, comes again only here. As at an idle, its session is sent on to nothing.
  async function resumeCutOff() {
    for (const threadId of await openThreads()) {
      const task = await readTask(threadId);
      if (task?.land?.state === "landing") {
        void resumeLanding(threadId, task, task.land).catch((cause) => bb.log.warn(`landing not resumed for ${threadId}: ${String(cause)}`));
      } else if (task && awaitsLanding(task)) {
        void landTask(threadId).catch((cause) => bb.log.warn(`blocked landing not retried for ${threadId}: ${String(cause)}`));
      } else if (task) {
        void closeFinished(threadId, true).catch((cause) => bb.log.warn(`finished task not closed for ${threadId}: ${String(cause)}`));
      }
    }
  }
  // bb refuses host calls while the factory runs, and a landing's checks call the host: the resume runs as a
  // service, which bb starts once the factory completes. Its start holds until the abort, as a service's must.
  // bb starts a crashed service again: the resume runs once per load, as a second one would wait on each landing twice.
  let resumed = false;
  bb.background.service(RESUME_SERVICE, {
    start: (signal) => {
      if (!resumed) void resumeCutOff().catch((cause) => bb.log.warn(`cut-off landings not resumed: ${String(cause)}`));
      resumed = true;
      return untilAborted(signal);
    },
  });

  const handlers = {
    /** The user's press when a landing stopped three times, or the chief's under Automatic: it runs once more, counting from zero. */
    land_again: async ({ threadId }: RpcInput<"land_again">) => {
      await runAgain(threadId, deciderOf(said));
      return requireTask(threadId);
    },
    /**
     * The user sends a stopped landing to its session, which reads the stop as after any other try: the landing then
     * runs at the session's next rest, counting from zero. The stop is written over only once the session was told, so
     * a word that does not reach it leaves the landing on the user, and only while it still stops.
     */
    land_fix: async ({ threadId }: RpcInput<"land_fix">) => {
      const task = await requireTask(threadId);
      if (!landingStopped(task)) throw new Error(NO_STOP);
      await notice(threadId, fixNotice(stopOf(task.land?.detail ?? ""), task));
      const ranBy = deciderOf(said);
      await updateTask(threadId, (latest) => (landingStopped(latest) ? blockedAfresh(latest, ranBy) : latest));
      return requireTask(threadId);
    },
  };

  /** A stopped landing that runs again at its session's next rest, its tries counted from zero; ranBy is who asked. */
  const blockedAfresh = (task: Task, ranBy: Land["ranBy"]): Task => (task.land ? { ...task, land: { ...task.land, state: "blocked", tries: 0, ranBy } } : task);

  /** Run a stopped landing again; ranBy is who asked, or null for the plugin's own run. */
  async function runAgain(threadId: string, ranBy: Land["ranBy"]): Promise<void> {
    const task = await requireTask(threadId);
    if (!landingStopped(task)) throw new Error(NO_STOP);
    // Blocked, the landing runs at the session's rest when the session works now.
    await updateTask(threadId, (latest) => blockedAfresh(latest, ranBy));
    void landTask(threadId).catch((cause) => bb.log.warn(`landing failed for ${threadId}: ${String(cause)}`));
  }
  /** The fix a stopped landing waited on landed: the plugin runs it again as a fresh run, so a later stop reaches the chief again. */
  const landAfterFix = (threadId: string) => runAgain(threadId, null);

  return { handlers, landTask, landRested, closeFinished, stopForHold, landAfterFix };
}

export type Landing = ReturnType<typeof createLanding>;
