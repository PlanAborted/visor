// The repos domain: where a task's repos are. The thread's own repo, the repos a session links with their
// worktrees, the diff the Evaluate sheet shows of each, which repos hold commits ahead of their base (aheadOf), what a
// task's worktrees still hold (workLeft), which files hold a name a plan renames (namesIn), why a task may not write in a main checkout (mainCheckoutRefusal), the linked worktrees given back and a stray REBASE_HEAD cleared once the task is archived, and
// the bb visor commands that link a repo by hand.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { basename, isAbsolute, sep } from "node:path";
import { repoSchema, rpcContract, runsNoCheck, type DiffRepo, type HostClient, type Landing, type Left, type SplitPart, type Task } from "../../model/index.js";
import { messageOf, refuse, short, type Command } from "../../kernel/index.js";
import type { Changed } from "../../read/chapters.js";
import type { Hits } from "../../read/plan.js";
import { raised } from "../../read/tier.js";
import { allMerged } from "../../read/move.js";
import { findRanges, withRanges, type Place, type RangeReads } from "./ranges.js";
import type { Project, Settings } from "../settings/index.js";
import type { Tasks } from "../tasks/index.js";
import { mechanicRefusal } from "../../read/mechanic.js";

export interface ReposDeps {
  host: HostClient;
  readTask: Tasks["readTask"];
  updateTask: Tasks["updateTask"];
  allThreads: Tasks["allThreads"];
  /** The gh command for a folder (the settings domain). */
  ghFor: (path: string) => Promise<string>;
  projectAt: Settings["projectAt"];
}

/** A split with each repo by its folder's name, and whether one of its repos is in a work folder. */
export interface NamedSplit {
  split: SplitPart[];
  work: boolean;
}

/** What a finished task put on a repo's base: from base to head, and the page that shows it, when the record names one. */
type Range = { repo: string; base: string | null; head: string | null; link: string | null };

/** Why a swarm's part takes no second repo: each linked repo lands on its own main. */
export const PART_LINKS_NONE = "This task builds one part of a swarm, which lands on the swarm's branch in one repo: a linked repo would land on its own main. Name the change the other repo needs in your final response, for a task of its own.";

export function createRepos(bb: BbPluginApi, deps: ReposDeps) {
  const { host, readTask, updateTask, allThreads, ghFor, projectAt } = deps;

  async function environmentOf(threadId: string) {
    const thread = await bb.sdk.threads.get({ threadId });
    return thread.environmentId ? bb.sdk.environments.get({ environmentId: thread.environmentId }) : null;
  }
  /** The branch the thread's own work is counted from: its swarm's for a part, else bb's default branch. */
  const ownBase = (task: Pick<Task, "part"> | null, environment: { defaultBranch?: string | null; mergeBaseBranch?: string | null }): string | null =>
    task?.part?.branch ?? environment.defaultBranch ?? environment.mergeBaseBranch ?? null;
  async function placeOf(threadId: string): Promise<{ hostId: string; path: string }> {
    const environment = await environmentOf(threadId);
    if (!environment) throw new Error("The thread has no environment");
    if (!environment.path) throw new Error("The thread's environment has no folder");
    return { hostId: environment.hostId, path: environment.path };
  }
  /** The thread's main checkout: its own folder, or for a worktree the checkout git shares it with; null when the thread has no folder. */
  async function checkoutOf(threadId: string): Promise<string | null> {
    const environment = await environmentOf(threadId);
    if (!environment?.path) return null;
    if (!environment.isWorktree) return environment.path;
    return (await host.call("repoRoot", { path: environment.path }, { hostId: environment.hostId })).checkout;
  }
  /** Whether the thread runs in a project's git checkout itself, not a worktree: its commits would go on the checkout's branch. */
  async function inCheckout(threadId: string): Promise<boolean> {
    const environment = await environmentOf(threadId);
    return Boolean(environment?.isGitRepo && !environment.isWorktree);
  }
  const folderRoots = new Map<string, string>();
  /**
   * Every folder a task works in whose thread runs at a place: its own worktree, then each repo it linked. The root of a folder is asked of its
   * machine once, as three git runs answer it, and the ranks read every open task's folders on each task write.
   */
  async function foldersOf({ hostId, path }: Place, task: Task): Promise<string[]> {
    const key = `${hostId}:${path}`;
    const root = folderRoots.get(key) ?? (await host.call("repoRoot", { path }, { hostId })).root;
    folderRoots.set(key, root);
    return [root, ...task.repos.map((repo) => repo.path)];
  }
  /** Each repo of the task by name: the thread's own first, then the linked ones. */
  async function reposOf(threadId: string, task: Task) {
    const place = await placeOf(threadId);
    const own = await host.call("repoRoot", { path: place.path }, { hostId: place.hostId });
    return {
      hostId: place.hostId,
      repos: [
        { name: own.name, path: own.root },
        ...task.repos.map((repo) => ({ name: repo.name, path: repo.path })),
      ],
    };
  }
  /**
   * A finished task's repos: each repo's main checkout, the bb project folder of its name, from the range's base to its
   * head. A range whose base or head was not recorded, or whose checkout is no project folder (gone), has no diff to show.
   */
  async function rangeRepos(threadId: string, ranges: Range[]): Promise<{ hostId: string; repos: DiffRepo[] }> {
    const checkoutOf = await checkouts();
    let hostId = "";
    const repos: DiffRepo[] = [];
    for (const range of ranges) {
      const place = checkoutOf(range.repo);
      if (!range.base || !range.head || !place) {
        const missing = range.base && range.head ? `No bb project folder named ${range.repo} holds its commits.` : "The plugin did not record what it changed on main.";
        repos.push({ name: range.repo, path: "", base: "", head: null, link: null, missing });
        continue;
      }
      hostId = place.hostId;
      repos.push({ name: range.repo, path: place.path, base: range.base, head: range.head, link: range.link, missing: null });
    }
    return { hostId, repos };
  }

  /** Each repo's main checkout by its name: the bb project folder whose folder name it is. */
  async function checkouts(): Promise<(repo: string) => Place | null> {
    const places = (await bb.sdk.projects.list()).flatMap((project) =>
      project.sources.flatMap((source) => (source.type === "local_path" && "path" in source ? [{ path: source.path, hostId: source.hostId }] : [])),
    );
    return (repo) => places.find((place) => basename(place.path) === repo) ?? null;
  }

  /** Fill the range each past landing or merged pull request lacks, and log each fill and each miss. */
  async function fillPastRanges(): Promise<void> {
    const checkoutOf = await checkouts();
    const reads: RangeReads = {
      checkoutOf,
      landedBase: async (place, head, branch) => (await host.call("landedBase", { path: place.path, head, branch }, { hostId: place.hostId })).base,
      mergeCommit: async (place, url) => (await host.call("pullMergeCommit", { path: place.path, gh: await ghFor(place.path), url }, { hostId: place.hostId })).commit,
    };
    for (const threadId of await allThreads()) {
      const task = await readTask(threadId).catch((cause: unknown) => (bb.log.warn(`range not filled for ${threadId}: ${String(cause)}`), null));
      if (!task) continue;
      const found = await findRanges(task, reads);
      for (const miss of found.missed) bb.log.warn(`range not filled for ${threadId}: ${miss}`);
      if (found.bases.size === 0 && found.merges.size === 0) continue;
      await updateTask(threadId, (latest) => withRanges(latest, found));
      bb.log.info(`range filled for ${threadId}: ${found.bases.size} landed ${found.bases.size === 1 ? "base" : "bases"}, ${found.merges.size} merge ${found.merges.size === 1 ? "commit" : "commits"}`);
    }
  }
  void fillPastRanges().catch((cause) => bb.log.warn(`past ranges not filled: ${String(cause)}`));

  /**
   * The repos whose diff a task shows: once landed, what the landing put on main; once every pull request merged, what
   * each merge commit put on its base; else the thread's own first, against its base (ownBase), then the linked ones.
   */
  async function diffRepos(threadId: string): Promise<{ hostId: string; repos: DiffRepo[] }> {
    const task = await readTask(threadId);
    // A task opened again shows its new work against its base, as before its first report.
    if (task?.land?.state === "landed" && task.land.commits.length > 0 && !task.reopened) {
      return rangeRepos(threadId, task.land.commits.map((landed) => ({ repo: landed.repo, base: landed.base, head: landed.commit, link: null })));
    }
    if (task && allMerged(task)) {
      return rangeRepos(
        threadId,
        task.opened.map((pull) => ({ repo: pull.repo, base: pull.mergeCommit && `${pull.mergeCommit}^`, head: pull.mergeCommit, link: pull.url })),
      );
    }
    const environment = await environmentOf(threadId);
    const linked = (task?.repos ?? []).map((repo) => ({ ...repo, head: null, link: null, missing: null }));
    if (!environment) return { hostId: "", repos: linked };
    const base = ownBase(task, environment);
    const own =
      environment.path && base
        ? [{ name: (await host.call("repoRoot", { path: environment.path }, { hostId: environment.hostId })).name, path: environment.path, base, head: null, link: null, missing: null }]
        : [];
    return { hostId: environment.hostId, repos: [...own, ...linked] };
  }

  /** One of those repos by its path. Its range is the task's record, never the caller's, who names the repo alone. */
  async function diffRepoAt(threadId: string, path: string): Promise<{ hostId: string; repo: DiffRepo }> {
    const { hostId, repos } = await diffRepos(threadId);
    const repo = repos.find((each) => each.path === path && each.missing === null);
    if (!repo) throw new Error("That repo is not one of this task's");
    return { hostId, repo };
  }

  async function changedFiles(threadId: string): Promise<Changed[]> {
    const { hostId, repos } = await diffRepos(threadId);
    const read = repos.filter((repo) => repo.missing === null).map(async (repo) => (await changesOf(hostId, repo)).files.map((file) => ({ repo: repo.name, ...file })));
    return (await Promise.all(read)).flat();
  }
  const changesOf = (hostId: string, { path, base, head }: DiffRepo) =>
    head ? host.call("landedChanges", { path, base, head }, { hostId }) : host.call("repoChanges", { path, base }, { hostId });

  /** The files of the task's repos that hold each name, on their base branch: a linked repo's start with its name. */
  async function namesIn(threadId: string, names: readonly string[]): Promise<Hits[]> {
    const { hostId, repos: listed } = await diffRepos(threadId);
    const repos = listed.filter((repo) => repo.missing === null);
    if (repos.length === 0) throw new Error("The task has no repo with a base branch to search for the names it renames.");
    const linked = new Set((await readTask(threadId))?.repos.map((repo) => repo.path));
    return Promise.all(
      names.map(async (name) => ({
        name,
        files: (
          await Promise.all(
            repos.map(async (repo) =>
              (await host.call("namesIn", { path: repo.path, base: repo.base, name }, { hostId })).files.map((file) => (linked.has(repo.path) ? `${repo.name}/${file}` : file)),
            ),
          )
        ).flat(),
      })),
    );
  }

  /**
   * The repos of a task whose branch holds commits ahead of its base: the
   * thread's own, against its base (ownBase), then the linked ones. A repo
   * that cannot be read counts as ahead, so a failed read never drops its work.
   */
  async function aheadOf(threadId: string, task: Task): Promise<string[]> {
    const environment = await environmentOf(threadId);
    if (!environment) throw new Error("The thread has no environment");
    if (!environment.path) throw new Error("The thread's environment has no folder");
    const own = await host.call("repoRoot", { path: environment.path }, { hostId: environment.hostId });
    const repos = [{ name: own.name, path: own.root, base: ownBase(task, environment) }, ...task.repos];
    const ahead: string[] = [];
    for (const repo of repos) {
      const commits = repo.base
        ? await host.call("workLeft", { path: repo.path, base: repo.base }, { hostId: environment.hostId }).then(
            (read) => read.commits,
            (cause) => {
              bb.log.warn(`commits of ${repo.name} not read for ${threadId}: ${String(cause)}`);
              return null;
            },
          )
        : null;
      if (commits !== 0) ahead.push(repo.name);
    }
    return ahead;
  }

  /**
   * What the worktrees of a task still hold when it is closed. The thread's
   * own worktree counts when bb made it, since bb removes it once the thread
   * is archived; a checkout stays. A linked repo's worktree always counts. A
   * repo whose pull request merged has landed, whatever its branch says. A
   * worktree that cannot be read counts as holding work.
   */
  async function workLeft(threadId: string, task: Task | null): Promise<Left[]> {
    const environment = await environmentOf(threadId);
    if (!environment) return [];
    const worktrees = [
      ...(environment.managed && environment.isWorktree && environment.path
        ? [{ name: null, path: environment.path, base: ownBase(task, environment) }]
        : []),
      ...(task?.repos ?? []),
    ];
    const left: Left[] = [];
    for (const worktree of worktrees) {
      const name = worktree.name ?? worktree.path.split("/").at(-1) ?? worktree.path;
      try {
        if (!worktree.base) throw new Error("bb names no default branch for it");
        const read = await host.call("workLeft", { path: worktree.path, base: worktree.base }, { hostId: environment.hostId });
        const merged = task?.opened.some((pull) => pull.repo === name && pull.state === "merged") === true;
        const commits = merged ? 0 : read.commits;
        if (read.files > 0 || commits > 0) left.push({ ...read, repo: name, commits, problem: null });
      } catch (cause) {
        left.push({ repo: name, branch: "", base: worktree.base ?? "", files: 0, commits: 0, problem: `Not read: ${short(cause)}` });
      }
    }
    return left;
  }

  /** Link a repo to the task by its main checkout: a worktree, its env files, and the leave to edit there. */
  async function linkRepo(threadId: string, source: string): Promise<string> {
    if ((await readTask(threadId))?.part) throw new Error(PART_LINKS_NONE);
    const place = await placeOf(threadId);
    const own = await host.call("repoRoot", { path: place.path }, { hostId: place.hostId });
    const linked = await host.call(
      "linkRepo",
      { source, primary: own.root, branch: own.branch, threadId },
      { hostId: place.hostId, timeoutMs: 120_000 },
    );
    if (linked.name === own.name) throw new Error(`${linked.name} is the thread's own repo`);
    let rose = false;
    const task = await updateTask(threadId, (task) => {
      const repos = [
        ...task.repos.filter((repo) => repo.name !== linked.name),
        { name: linked.name, path: linked.path, base: linked.base },
      ];
      // A second repo makes the task medium at least: its light plan no longer covers it.
      const tier = task.tier ? raised(task.tier, { level: "medium", why: `it changes ${1 + repos.length} repos` }) : null;
      rose = task.tier?.level === "light" && tier?.level !== "light";
      return { ...task, repos, tier };
    });
    return `${linked.name} is linked at ${linked.path}, on branch ${own.branch}, cut from ${linked.base}.${
      linked.copied.length > 0 ? ` Copied: ${linked.copied.join(", ")}.` : ""
    } Work and commit there as in your own repo. Its dependencies are not installed.${
      rose && task.tier
        ? ` The task is now ${task.tier.level}: ${task.tier.why}. Propose a plan with visor_propose_plan before you go on.`
        : ""
    }`;
  }

  /** The bb project whose folder on a machine is this one, or holds it; null when none does. */
  async function projectHolding(hostId: string, folder: string): Promise<{ projectId: string; project: string; path: string } | null> {
    const holding = (await sourcesOn(hostId)).filter((each) => folder === each.path || folder.startsWith(`${each.path}${sep}`));
    return holding.sort((one, other) => other.path.length - one.path.length)[0] ?? null;
  }

  /**
   * Why a change task may not write in a repo's main checkout, with where it writes instead: a commit there is on main
   * before the user accepted it. Null for a repo outside every bb project's folder, such as a practice one.
   */
  async function mainCheckoutRefusal(threadId: string, task: Task, checkout: string): Promise<string | null> {
    const place = await placeOf(threadId);
    const holder = await projectHolding(place.hostId, checkout);
    if (!holder) return null;
    const held = `${checkout} is a project's main checkout, and a task's change stays on its own branch until its report is accepted.`;
    const own = await host.call("repoRoot", { path: place.path }, { hostId: place.hostId });
    if (own.checkout === checkout) return `${held} Write in this task's own worktree: ${own.root}.`;
    const linked = task.repos.find((repo) => repo.name === basename(checkout));
    if (linked) return `${held} Write in this task's worktree of it: ${linked.path}.`;
    if (task.part) return `${held} ${PART_LINKS_NONE}`;
    return `${held} Call visor_link_repo with project "${holder.path === checkout ? holder.project : checkout}": it makes a worktree on a branch named like yours. Write and commit there.`;
  }

  /** Each bb project's folder on a machine. */
  async function sourcesOn(hostId: string): Promise<{ projectId: string; project: string; path: string }[]> {
    return (await bb.sdk.projects.list()).flatMap((project) =>
      project.sources.flatMap((each) => (each.type === "local_path" && each.hostId === hostId && "path" in each ? [{ projectId: project.id, project: project.name, path: each.path }] : [])),
    );
  }

  /** The main checkout of a repo on a machine and its bb project, by the project's name or the folder's; or why there is none. */
  async function sourceOf(hostId: string, name: string): Promise<{ projectId: string; path: string } | string> {
    const sources = await sourcesOn(hostId);
    const same = (one: string) => one.toLowerCase() === name.toLowerCase();
    const found = sources.find((each) => same(each.project)) ?? sources.find((each) => same(basename(each.path)));
    return found ?? `No bb project named ${name} on this machine. The projects are: ${[...new Set(sources.map((each) => each.project))].join(", ")}.`;
  }

  /**
   * Why a part cannot build in a repo, or null: with no quick check each part would run the whole check, which runs once,
   * at the swarm's end, and one swarm ends in one way.
   */
  function partPlaceRefusal(checkout: string, project: Project | null, landing: Landing | null): string | null {
    if ((project?.landing ?? null) !== landing) return `${checkout} lands by ${project?.landing ?? "nothing its project names"}, and this task by ${landing ?? "nothing its project names"}: one swarm ends in one way. Give that repo a task of its own.`;
    if (project?.crunch || project?.quickCheck || (project?.check && runsNoCheck(project.check))) return null;
    return `The project of ${checkout} names no quickCheck in the visor plugin's projects setting, so each part would run its whole check. Pick it yourself, the part of the check that a change reaches, set it as "quickCheck" on that entry as visor's settings/README.md says, and propose again.`;
  }

  /** A split with each repo by its folder's name, and none for the lead's own, so one repo has one name; or why a part cannot build in its repo. */
  async function splitRepos(threadId: string, split: readonly SplitPart[]): Promise<NamedSplit | string> {
    if (split.length === 0) return { split: [], work: false };
    const place = await placeOf(threadId);
    const own = await host.call("repoRoot", { path: place.path }, { hostId: place.hostId });
    const lead = await projectAt(own.checkout);
    const checkouts = new Set<string>();
    const named: SplitPart[] = [];
    for (const part of split) {
      if (!part.repo || part.repo.toLowerCase() === own.name.toLowerCase()) {
        named.push({ ...part, repo: null });
        checkouts.add(own.checkout);
        continue;
      }
      const source = await sourceOf(place.hostId, part.repo);
      if (typeof source === "string") return `${part.name}: ${source}`;
      const name = basename(source.path);
      named.push({ ...part, repo: name === own.name ? null : name });
      checkouts.add(name === own.name ? own.checkout : source.path);
    }
    let work = false;
    for (const checkout of checkouts) {
      const project = await projectAt(checkout);
      const refused = partPlaceRefusal(checkout, project, lead?.landing ?? null);
      if (refused) return refused;
      work ||= project?.work === true;
    }
    return { split: named, work };
  }

  /** Where a part of a swarm starts from: its lead's own worktree of the part's repo, linked to the lead first when it is another one. */
  async function leadPlace(leadId: string, repo: string | null): Promise<{ projectId: string; hostId: string; worktree: string }> {
    const { hostId, path } = await placeOf(leadId);
    if (!repo) return { projectId: (await bb.sdk.threads.get({ threadId: leadId })).projectId, hostId, worktree: path };
    const source = await sourceOf(hostId, repo);
    if (typeof source === "string") throw new Error(source);
    const linked = async () => (await readTask(leadId))?.repos.find((each) => each.name === repo);
    if (!(await linked())) await linkRepo(leadId, source.path);
    const worktree = (await linked())?.path;
    if (!worktree) throw new Error(`${repo} is not linked to the lead's task`);
    return { projectId: source.projectId, hostId, worktree };
  }

  bb.agents.registerTool({
    name: "visor_link_repo",
    description:
      "Bring another repo into this task, by the name of its bb project, or by its folder's absolute path when it lies in a project's folder and is no project itself. It gets a worktree on a branch named like yours, cut from its default branch, with its env files, and you can then edit and commit there. Use it when the task changes that repo.",
    presentation: { label: { pending: "Linking a repo", completed: "Linked a repo" } },
    parameters: z.object({ project: z.string().trim().min(1) }),
    async execute({ project }, { threadId }) {
      const mechanic = mechanicRefusal(await readTask(threadId));
      if (mechanic) return refuse(mechanic);
      if ((await readTask(threadId))?.kind === "answer") return refuse("An answer task changes no repo, so it links none: read the repo by its path.");
      const { hostId } = await placeOf(threadId);
      const source = isAbsolute(project)
        ? (await projectHolding(hostId, project)) ? { path: project } : `${project} lies in no bb project's folder on this machine.`
        : await sourceOf(hostId, project);
      if (typeof source === "string") return refuse(source);
      try {
        return await linkRepo(threadId, source.path);
      } catch (cause) {
        return refuse(messageOf(cause));
      }
    },
  });

  /**
   * bb tears down an archived thread's worktree only when git shows no operation in progress. A worktree that still
   * holds work keeps its REBASE_HEAD, so bb's teardown keeps the work too.
   */
  async function clearStrayRebase(threadId: string, task: Task | null): Promise<void> {
    const environment = await environmentOf(threadId);
    if (!environment?.managed || !environment.isWorktree || !environment.path) return;
    const left = await workLeft(threadId, task ? { ...task, repos: [] } : null);
    if (left.length > 0) {
      bb.log.warn(`kept the git state of ${environment.path}: it holds work`);
      return;
    }
    const { cleared } = await host.call("clearStrayRebase", { path: environment.path }, { hostId: environment.hostId });
    if (cleared) bb.log.info(`cleared a stray REBASE_HEAD in ${environment.path}`);
  }

  // A task that is archived gives its linked worktrees back, unless one still holds work.
  bb.events.on("thread.archived", ({ thread }) => {
    void (async () => {
      const task = await readTask(thread.id);
      await clearStrayRebase(thread.id, task).catch((cause) => bb.log.warn(`REBASE_HEAD not cleared for ${thread.id}: ${String(cause)}`));
      if (!task || task.repos.length === 0) return;
      const { hostId } = await placeOf(thread.id);
      for (const repo of task.repos) {
        try {
          // A worktree whose folder is gone names no checkout: the project folder of its name still holds git's record of it.
          const source = await host.call("repoRoot", { path: repo.path }, { hostId }).then(
            ({ checkout }) => checkout,
            async (cause) => {
              const place = (await checkouts())(repo.name);
              if (!place) throw cause;
              return place.path;
            },
          );
          const result = await host.call("unlinkRepo", { source, path: repo.path }, { hostId });
          if (!result.removed) bb.log.warn(`kept ${repo.path}: ${result.reason}`);
        } catch (cause) {
          bb.log.warn(`${repo.path} not given back: ${String(cause)}`);
        }
      }
    })().catch((cause) => bb.log.warn(`cleanup failed for ${thread.id}: ${String(cause)}`));
  });

  const handlers = {
    repo_changes: async ({ threadId, path }: z.output<(typeof rpcContract)["repo_changes"]["input"]>) => {
      const { hostId, repo } = await diffRepoAt(threadId, path);
      const changes = await changesOf(hostId, repo);
      return { ...changes, link: repo.link ?? changes.link };
    },
    file_sides: async ({ threadId, path, was, now }: z.output<(typeof rpcContract)["file_sides"]["input"]>) => {
      const { hostId, repo } = await diffRepoAt(threadId, path);
      return host.call("fileSides", { path, base: repo.base, head: repo.head, was, now }, { hostId });
    },
    task_repos: async ({ threadId }: z.output<(typeof rpcContract)["task_repos"]["input"]>) => (await diffRepos(threadId)).repos,
  };

  const commands: Command[] = [
    {
      name: "link",
      usage: [
        ["bb visor link <thread-id> <checkout>", "Link another repo to the task: makes its worktree"],
        ["bb visor link <thread-id> <name> <path> <base>", "Record a worktree that already exists"],
      ],
      help: { summary: "Link another repo's worktree to a task", usage: "bb visor link <thread-id> <name> <path> <base>" },
      reads: false,
      thread: true,
      async run([threadId, ...rest]) {
        if (rest.length === 1 && rest[0]) {
          try {
            return { exitCode: 0, stdout: await linkRepo(threadId!, rest[0]) };
          } catch (cause) {
            return { exitCode: 1, stderr: messageOf(cause) };
          }
        }
        if (rest.length !== 3) return null;
        const repo = repoSchema.safeParse({ name: rest[0], path: rest[1], base: rest[2] });
        if (!repo.success) return { exitCode: 1, stderr: repo.error.message };
        if ((await readTask(threadId!))?.part) return { exitCode: 1, stderr: PART_LINKS_NONE };
        await updateTask(threadId!, (task) => ({
          ...task,
          repos: [...task.repos.filter((each) => each.path !== repo.data.path), repo.data],
        }));
        return { exitCode: 0, stdout: "Linked." };
      },
    },
  ];

  return { placeOf, checkouts, checkoutOf, inCheckout, mainCheckoutRefusal, foldersOf, reposOf, aheadOf, changedFiles, workLeft, linkRepo, splitRepos, leadPlace, namesIn, handlers, commands };
}

export type Repos = ReturnType<typeof createRepos>;
