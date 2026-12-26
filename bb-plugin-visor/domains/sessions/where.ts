// Where a new task runs: the one rule the chief's start and Build this share. In a git project a change task starts on
// the project's default environment, a worktree bb cuts from the project's own checkout, so it builds on local commits
// not yet on origin; an answer or mechanic task reads a fresh worktree cut from origin's default branch, so it shows no
// pull request but its own. A folder with no git takes an answer or mechanic task in place, and refuses a change task,
// which could write no file there. A missing folder takes no task.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { count, KIND_NAME, type HostClient, type TaskKind } from "../../model/index.js";
import { messageOf } from "../../kernel/index.js";
import type { SpawnEnvironment } from "./index.js";

/** What a project's folder is to git. */
export const FolderGit = { repo: "repo", plain: "plain", missing: "missing" } as const;
export type FolderGit = (typeof FolderGit)[keyof typeof FolderGit];

/** A folder on a host. */
export interface Folder {
  hostId: string;
  path: string;
}

export type FolderGitOf = (folder: Folder) => Promise<FolderGit>;

/** What git says in a folder outside any repo. */
const NOT_GIT = /not a git repository/i;
/** What git says when its -C folder does not exist. */
const NO_FOLDER = /cannot change to .*No such file or directory/i;

/** What a folder is to git, read on its host. Any failure but git's own answer that it is not a repo, or not there, throws. */
export const folderGitOf =
  (host: HostClient): FolderGitOf =>
  async ({ hostId, path }) =>
    host.call("repoRoot", { path }, { hostId }).then(
      () => FolderGit.repo,
      (cause: unknown) => {
        const message = messageOf(cause);
        if (NOT_GIT.test(message)) return FolderGit.plain;
        if (NO_FOLDER.test(message)) return FolderGit.missing;
        throw cause;
      },
    );

type Project = Awaited<ReturnType<BbPluginApi["sdk"]["projects"]["list"]>>[number];

const foldersOf = (project: Project): Folder[] => project.sources.flatMap((source) => ("path" in source ? [{ hostId: source.hostId, path: source.path }] : []));

/** Whether a folder lies inside another. */
const isInside = (path: string, parent: string) => path.startsWith(`${parent.replace(/\/+$/, "")}/`);

/** Why a change task cannot start in a folder with no git, and the projects inside it to start it in instead. */
function plainRefusal(project: Project, folder: Folder, projects: readonly Project[]): string {
  const inside = projects.filter((each) => each.id !== project.id && foldersOf(each).some((other) => isInside(other.path, folder.path)));
  const instead = inside.length
    ? `Start it in the bb project of the repo it changes: ${inside.map((each) => each.name).join(", ")}.`
    : "No bb project lies inside it.";
  return `The bb project ${project.name} is at ${folder.path}, which is not a git repo: a change task there can write no file. ${instead} For a repo with no bb project, add it with bb project create --name <name> --root <repo folder>, then start the task there.`;
}

/** A fresh worktree of the repo on this host, cut from origin's default branch. */
export const freshWorktree = (hostId: string): SpawnEnvironment => ({ type: "host", hostId, workspace: { type: "managed-worktree", baseBranch: { kind: "default" } } });

/** A worktree of the repo on this host, cut from one branch of it: a swarm's, which only the laptop holds. */
export const worktreeFrom = (hostId: string, branch: string): SpawnEnvironment => ({ type: "host", hostId, workspace: { type: "managed-worktree", baseBranch: { kind: "named", name: branch } } });

/** A project to start a task in, every bb project, and the task's kind. */
export interface TaskAt {
  project: Project;
  projects: readonly Project[];
  kind: TaskKind;
}

/** Where a task starts, or why it cannot start there, with its folder read on its host. */
export type WhereTaskRuns = (at: TaskAt) => Promise<SpawnEnvironment | string>;

/** Where a task of this kind starts in this project, or why it cannot start there. */
export async function whereTaskRuns({ project, projects, kind, gitOf }: TaskAt & { gitOf: FolderGitOf }): Promise<SpawnEnvironment | string> {
  const source = project.sources.find((each) => each.isDefault) ?? project.sources[0];
  if (!source || !("path" in source)) {
    return kind === "change" ? { type: "project-default" } : `The bb project ${project.name} names no folder to start ${KIND_NAME[kind]} in.`;
  }
  const folder = { hostId: source.hostId, path: source.path };
  switch (await gitOf(folder)) {
    case FolderGit.repo:
      return kind === "change" ? { type: "project-default" } : freshWorktree(folder.hostId);
    case FolderGit.plain:
      return kind === "change" ? plainRefusal(project, folder, projects) : { type: "host", hostId: folder.hostId, workspace: { type: "unmanaged", path: folder.path } };
    case FolderGit.missing:
      return `The bb project ${project.name} is at ${folder.path}, which does not exist: no task can start there. Point the project at its folder in bb, or start the task in another project.`;
  }
}

/** What says whether a folder holds the setup, and how far its main is behind origin. */
export interface SetupReads {
  holdsSetup(source: Folder): Promise<boolean>;
  originAhead(source: Folder): Promise<{ base: string; ahead: number }>;
}

/** Why a task in the setup would start on old code, or null: its main lacks commits origin's holds, or the fetch failed. */
export async function setupStale({ holdsSetup, originAhead }: SetupReads, project: { sources: readonly object[] }): Promise<string | null> {
  for (const source of project.sources as readonly (Folder | { hostId: string })[]) {
    if (!("path" in source)) continue;
    const { hostId, path } = source;
    if (!(await holdsSetup({ hostId, path }))) continue;
    try {
      const { base, ahead } = await originAhead({ hostId, path });
      if (ahead > 0) {
        return `${path}'s ${base} lacks ${count(ahead, "commit")} that origin's ${base} holds: a task there would build on old code. The sync's pull brings it in step; start the task once it has.`;
      }
    } catch (cause) {
      return `Cannot read whether ${path} is in step with origin: ${messageOf(cause)}. A task there could build on old code: start it once the fetch reads.`;
    }
  }
  return null;
}
