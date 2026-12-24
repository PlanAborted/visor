// The main health domain: whether main itself passes its project's main check, and while it fails, which open task's
// last commit passes it. The host runs each check in a scratch worktree (host/mainhealth.ts), never in the main checkout.
// A failing main makes every other open task in its repo wait on the tasks that fix it (the ranks domain reads waits).
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { CHECK_HOST_MARGIN_MS, CHECK_WAIT_SLICE_MS, CheckJobState, mainHealthSchema, MainScratchState, RANKS_CHANGED, shortCommit, warnAwake, type HostClient, type MainFix, type MainHealth, type Task } from "../../model/index.js";
import { lastLines, SLOW_READ_CRON } from "../../kernel/index.js";
import type { Repos } from "../repos/index.js";
import type { Settings } from "../settings/index.js";

const PREFIX = "main:";
const keyOf = (checkout: string) => `${PREFIX}${checkout}`;
const MS_PER_MINUTE = 60_000;
/** How long a main check may run when the project names no timeout: it is meant to take seconds, so minutes are a fault. */
const MAIN_CHECK_MINUTES = 10;
const MAIN_CHECK_MS = MAIN_CHECK_MINUTES * MS_PER_MINUTE;
/** What a main check says of a commit that conflicts with main's head. */
const CONFLICTS = "Its last commit conflicts with main's head.";

export interface MainHealthDeps {
  host: HostClient;
  readTask(threadId: string): Promise<Task | null>;
  openThreads(): Promise<string[]>;
  reposOf: Repos["reposOf"];
  projectAt: Settings["projectAt"];
  chiefId(): string | null;
  /** Main's health was read: the waits it gives moved, and the ranks are written again (the ranks domain). */
  changed(): void;
}

/** The open tasks of one repo, by its main checkout, with the worktree each works in. */
interface RepoTasks {
  hostId: string;
  name: string;
  /** The branch the repo lands on, as a task that linked it names it; null for the checkout's default. */
  base: string | null;
  tasks: { threadId: string; worktree: string }[];
}

export function createMainHealth(bb: BbPluginApi, deps: MainHealthDeps) {
  const read = async (checkout: string): Promise<MainHealth | null> => {
    const stored = await bb.storage.kv.get<unknown>(keyOf(checkout));
    return stored === undefined ? null : mainHealthSchema.parse(stored);
  };

  /** Every repo's health as last read. */
  async function all(): Promise<MainHealth[]> {
    const found: MainHealth[] = [];
    for (const key of await bb.storage.kv.list(PREFIX)) found.push(mainHealthSchema.parse(await bb.storage.kv.get<unknown>(key)));
    return found;
  }

  /** The open tasks by the main checkout of each repo they work in: a task in the checkout itself is main, not a fix. */
  async function reposWithTasks(): Promise<Map<string, RepoTasks>> {
    const byCheckout = new Map<string, RepoTasks>();
    for (const threadId of await deps.openThreads()) {
      if (threadId === deps.chiefId()) continue;
      const task = await deps.readTask(threadId);
      // Only a change task commits, so only one can fix main: an answer or mechanic task reads a worktree of its own.
      // A group's part lands on the group's branch, so it fixes no main either.
      if (!task || task.kind !== "change" || task.group) continue;
      const { hostId, repos } = await deps.reposOf(threadId, task).catch((cause) => {
        warnAwake(bb.log, `${threadId}'s repos are not read for main's health`, cause);
        return { hostId: "", repos: [] };
      });
      for (const repo of repos) {
        const { checkout } = await deps.host.call("repoRoot", { path: repo.path }, { hostId });
        const base = task.repos.find((linked) => linked.path === repo.path)?.base ?? null;
        const entry = byCheckout.get(checkout) ?? { hostId, name: repo.name, base, tasks: [] };
        if (repo.path !== checkout) entry.tasks.push({ threadId, worktree: repo.path });
        byCheckout.set(checkout, entry);
      }
    }
    return byCheckout;
  }

  /** Read one repo's main, and while it fails, each open task's last commit; a commit already checked runs nothing. */
  async function readRepo(checkout: string, repo: RepoTasks, command: string, timeoutMs: number): Promise<MainHealth> {
    const prior = await read(checkout);
    const hostId = repo.hostId;
    // The check runs as a check job in the scratch worktree, read in short waits: no host call waits for it whole,
    // so bb's 30-minute cap on a host call never limits the project's timeout.
    const check = async (worktree: string | null, known: string | null) => {
      const prepared = await deps.host.call("mainCheck", { checkout, base: repo.base, worktree, known }, { hostId });
      if (prepared.state === MainScratchState.known) return { commit: prepared.commit, ran: false, passed: false, output: "" };
      if (prepared.state === MainScratchState.conflict) return { commit: prepared.commit, ran: true, passed: false, output: CONFLICTS };
      // A main checkout behind its upstream holds no main to check a task against: it fails with why, and names no fix.
      if (prepared.state === MainScratchState.behind) return { commit: prepared.commit, ran: true, passed: false, output: prepared.why, behind: true };
      const path = prepared.scratch;
      try {
        const started = await deps.host.call("checkStart", { path, command, timeoutMs }, { hostId, timeoutMs: CHECK_HOST_MARGIN_MS });
        let job = started.job;
        while (job.state === CheckJobState.running) {
          job = await deps.host.call("checkWait", { path, commit: started.commit, waitMs: CHECK_WAIT_SLICE_MS }, { hostId, timeoutMs: CHECK_WAIT_SLICE_MS + CHECK_HOST_MARGIN_MS });
        }
        // A job that ended with no exit says nothing of the commit: the read fails, the last health stays, and the next read runs it again.
        if (job.state === CheckJobState.lost) throw new Error(`the main check of ${repo.name} on ${shortCommit(prepared.commit)} ended with no exit`);
        return { commit: prepared.commit, ran: true, passed: job.exit === 0, output: job.output };
      } finally {
        await deps.host.call("mainCheckDone", { checkout, scratch: path }, { hostId });
      }
    };
    const main = await check(null, prior?.commit ?? null);
    const base = main.ran || !prior ? { commit: main.commit, passed: main.passed, output: lastLines(main.output) } : prior;
    const fixes: MainFix[] = [];
    if (!base.passed && !("behind" in main)) {
      // A new main commit can change what a task's commit passes: each is checked again.
      const known = main.ran ? [] : (prior?.fixes ?? []);
      for (const { threadId, worktree } of repo.tasks) {
        const before = known.find((fix) => fix.threadId === threadId) ?? null;
        // One task that cannot be read is no fix this time: the others in its repo are still read.
        const ran = await check(worktree, before?.commit ?? null).catch((cause) => {
          warnAwake(bb.log, `${threadId}'s commit is not checked against main`, cause);
          return null;
        });
        if (ran) fixes.push(ran.ran || !before ? { threadId, commit: ran.commit, passed: ran.passed } : before);
      }
    }
    const health: MainHealth = { checkout, name: repo.name, ...base, at: Date.now(), tasks: repo.tasks.map((each) => each.threadId), fixes };
    await bb.storage.kv.set(keyOf(checkout), health);
    return health;
  }

  let running: Promise<void> | null = null;
  /** Read every repo with open tasks whose project names a main check, one at a time; one that fails is logged and kept as last read. */
  async function refresh(): Promise<void> {
    running ??= (async () => {
      const read = new Set<string>();
      for (const [checkout, repo] of await reposWithTasks()) {
        const project = await deps.projectAt(checkout);
        if (!project?.mainCheck) continue;
        read.add(checkout);
        const timeoutMs = project.timeoutMinutes ? project.timeoutMinutes * MS_PER_MINUTE : MAIN_CHECK_MS;
        await readRepo(checkout, repo, project.mainCheck, timeoutMs).catch((cause) => warnAwake(bb.log, `main's health of ${checkout} is not read`, cause));
      }
      // A repo with no open task, or whose project no longer names a main check, holds no health and no waits.
      for (const key of await bb.storage.kv.list(PREFIX)) if (!read.has(key.slice(PREFIX.length))) await bb.storage.kv.delete(key);
      // What fixes main ranks its task: the sidebar and heavy-suite read the ranks again.
      bb.realtime.publish(RANKS_CHANGED, {});
      deps.changed();
    })().finally(() => {
      running = null;
    });
    return running;
  }

  bb.background.schedule("main-health", SLOW_READ_CRON, () => refresh().catch((cause) => warnAwake(bb.log, "main's health is not read", cause)));

  /** While a repo's main fails, each other open task there waits on the tasks whose last commit, merged onto main, passes: by waiter. */
  async function waits(): Promise<Map<string, string[]>> {
    const byWaiter = new Map<string, string[]>();
    for (const health of await all()) {
      if (health.passed) continue;
      const fixers = health.fixes.filter((fix) => fix.passed).map((fix) => fix.threadId);
      // A fixer waits on no other fixer: either one fixes main, and their own order goes between them.
      for (const threadId of health.tasks) {
        if (fixers.length > 0 && !fixers.includes(threadId)) byWaiter.set(threadId, [...(byWaiter.get(threadId) ?? []), ...fixers]);
      }
    }
    return byWaiter;
  }

  return { all, refresh, waits };
}

export type MainHealthDomain = ReturnType<typeof createMainHealth>;
