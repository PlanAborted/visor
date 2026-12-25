// A task's diff, each changed file one row that opens on its own changes. A sheet holds it as its last part, and bb's
// Diff tab on the task's page whole.
import { useState, type ReactNode } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../server";
import { count, type DiffRepo, type RepoChanges } from "../model";
import { countsOf, useRead, useThreadHost } from "./data";
import { CitedPath, type PathRoots } from "./CitedPath";
import { Reading } from "./frame";
import { Diff, EmptyState, ExternalLink, Fold, line, radius, sheetInk, sheetType, space, TextLink, tone, type, type FoldPart } from "./ui";

/** Past this many, a repo's other files wait behind one press: the diff ends a sheet, and 400 files stay a short list. */
const FILES_IN_VIEW = 5;

function Counts({ added, removed }: { added: number; removed: number }) {
  return (
    <>
      {added > 0 ? <span className={tone.ok}>+{added}</span> : null}
      {removed > 0 ? <span className={tone.bad}>-{removed}</span> : null}
    </>
  );
}

/** A patch that removes its file: the file is gone from the repo, so nothing opens. */
const REMOVED = /^\+\+\+ \/dev\/null$/m;

/** A file by its name, its folder quiet after it: the name is what a reader looks for. */
function FileName({ path }: { path: string }) {
  const slash = path.lastIndexOf("/");
  return (
    <span className="min-w-0 [overflow-wrap:anywhere]">
      {path.slice(slash + 1)}
      {slash > 0 ? <span className={cn("font-normal", sheetInk[2])}> {path.slice(0, slash)}</span> : null}
    </span>
  );
}

/** One changed file: its name and counts, one row that opens on its own diff, with a link over it that opens the file in bb. */
function FileRow({ path, patch, roots }: { path: string; patch: string; roots: PathRoots }) {
  const { added, removed } = countsOf(patch);
  return (
    <Fold
      title={<FileName path={path} />}
      holds={
        <span className={cn("inline-flex items-center", space.gap[2], type.mono)}>
          <Counts added={added} removed={removed} />
        </span>
      }
    >
      {REMOVED.test(patch) ? null : <p><CitedPath cited={path} roots={roots} font="" ink={sheetInk[2]}>Open the file</CitedPath></p>}
      <div className={cn("overflow-hidden", radius.box, line.all)}>
        <Diff patch={patch} path={path} />
      </div>
    </Fold>
  );
}

/** A repo's changed files, the first FILES_IN_VIEW in view and the rest behind one press, and their page on GitHub when it has one. */
function RepoFiles({ changes, base, roots }: { changes: RepoChanges; base: string; roots: PathRoots }) {
  const [all, setAll] = useState(false);
  const shown = all ? changes.files : changes.files.slice(0, FILES_IN_VIEW);
  const more = changes.files.length - shown.length;
  return (
    <div className="flex min-w-0 flex-col">
      <p className={cn("flex min-w-0 flex-wrap items-center", space.gapX[2], sheetInk[2])}>
        <span data-branch="" className="min-w-0 truncate font-mono">{changes.branch}</span>
        {changes.link ? <ExternalLink url={changes.link}>On GitHub</ExternalLink> : null}
      </p>
      {changes.files.length === 0 ? <EmptyState>No changes against {base}.</EmptyState> : null}
      {shown.map((file) => (
        <FileRow key={file.path} path={file.path} patch={file.patch} roots={roots} />
      ))}
      {more > 0 ? (
        <div>
          <TextLink onClick={() => setAll(true)}>
            Show {more} more {more === 1 ? "file" : "files"}
          </TextLink>
        </div>
      ) : null}
    </div>
  );
}

/**
 * A repo's changes, its worktree's or, once the task landed or merged, what it put on main: its name, file count and totals over its files, or, for the task's only repo, the files alone. They are read when the
 * diff is shown, so the closed part can say how much it holds; each file's diff draws only when its row opens.
 */
function RepoDiff({ threadId, repo, alone, only, own }: { threadId: string; repo: DiffRepo; alone: boolean; only: readonly string[] | null; own: boolean }) {
  const rpc = useRpc<typeof rpcContract>();
  const read = useRead(() => rpc.call("repo_changes", { threadId, path: repo.path }), [rpc, threadId, repo.path]);
  const hostId = useThreadHost(threadId);
  const roots: PathRoots = { hostId, own: repo, linked: [] };
  // A step's files name a linked repo's file with the repo's name first, and the thread's own repo's without it.
  const kept = (path: string) => only === null || only.includes(own ? path : `${repo.name}/${path}`);
  const changes = read.at === "ready" ? { ...read.data, files: read.data.files.filter((file) => kept(file.path)) } : null;
  const totals = (changes?.files ?? []).reduce(
    (sum, file) => {
      const counts = countsOf(file.patch);
      return { added: sum.added + counts.added, removed: sum.removed + counts.removed };
    },
    { added: 0, removed: 0 },
  );
  const files = changes?.files.length ?? 0;
  const drawn = <Reading read={read} what={`The changes in ${repo.name}`}>{() => (changes ? <RepoFiles changes={changes} base={repo.base} roots={roots} /> : null)}</Reading>;
  if (alone) return drawn;
  return (
    <RepoPart
      name={repo.name}
      holds={
        read.at === "failed" ? (
          <span className={tone.bad}>not read</span>
        ) : changes ? (
          <>
            {files} {files === 1 ? "file" : "files"}
            <Counts added={totals.added} removed={totals.removed} />
          </>
        ) : (
          "reading"
        )
      }
    >
      {drawn}
    </RepoPart>
  );
}

/** One of several repos in a diff: its name and how much it changed, over its files. A heading and no fold, so a file opens one level in. */
function RepoPart({ name, holds, children }: { name: string; holds: ReactNode; children: ReactNode }) {
  return (
    <section className={cn("flex min-w-0 flex-col", space.gap[1], space.pb[3])}>
      <div className={cn("flex flex-wrap items-center", space.gapX[2])}>
        <h4 className={cn("font-semibold", sheetInk[1])}>{name}</h4>
        <span className={cn("flex items-center", space.gap[2], type.mono, sheetInk[2])}>{holds}</span>
      </div>
      {children}
    </section>
  );
}

/** A landed or merged repo whose changes cannot be read: it says why. */
function MissingDiff({ repo }: { repo: DiffRepo }) {
  return (
    <RepoPart name={repo.name} holds={<span className={tone.bad}>not read</span>}>
      <p className={sheetInk[2]}>{repo.missing}</p>
    </RepoPart>
  );
}

/** How large a repo's change is: "3 files, +24 -9". */
const sizeSaid = (files: readonly { patch: string }[]): string => {
  const counts = files.map((file) => countsOf(file.patch));
  const sum = (of: "added" | "removed") => counts.reduce((total, each) => total + each[of], 0);
  return `${count(files.length, "file")}, +${sum("added")} -${sum("removed")}`;
};

/** How large the task's change is, by repo and in all, once it is read: a sheet says it over the diff. `none`: every repo was read, and nothing changed. */
export function useDiffSize(threadId: string, wanted = true): { whole: string | null; of: (repo: string) => string | null; none: boolean } {
  const rpc = useRpc<typeof rpcContract>();
  const read = useRead(async () => {
    const all = wanted ? await rpc.call("task_repos", { threadId }) : [];
    const repos = all.filter((repo) => !repo.missing);
    const files = await Promise.all(repos.map(async (repo) => ({ repo: repo.name, files: (await rpc.call("repo_changes", { threadId, path: repo.path })).files })));
    return { files, missing: all.length > repos.length };
  }, [rpc, threadId, wanted]);
  const changed = read.at === "ready" ? read.data.files.filter((each) => each.files.length > 0) : [];
  return {
    whole: changed.length === 0 ? null : sizeSaid(changed.flatMap((each) => each.files)),
    of: (name) => {
      const found = changed.find((each) => each.repo === name);
      return found ? sizeSaid(found.files) : null;
    },
    none: read.at === "loading" || (read.at === "ready" && changed.length === 0 && !read.data.missing),
  };
}

/** The task's diff, the last part of a sheet, with how large it is; null while nothing says that anything changed. A failed read shows, with its reason. */
export function useDiffPart(threadId: string, wanted = true): FoldPart | null {
  const { whole, none } = useDiffSize(threadId, wanted);
  return none ? null : { title: "The diff", holds: whole, spread: true, body: <TaskDiff threadId={threadId} /> };
}

/**
 * The task's diff, repo by repo: once landed or merged, each repo's changes on main; else the thread's own repo
 * first, then each linked one. A lone repo is its files, with no heading of its own. `only` keeps the files a step names.
 */
export function TaskDiff({ threadId, only = null }: { threadId: string; only?: readonly string[] | null }) {
  const rpc = useRpc<typeof rpcContract>();
  const read = useRead(() => rpc.call("task_repos", { threadId }), [rpc, threadId]);
  return (
    <Reading read={read} what="The task's repos">
      {(repos) => (
        <div className={cn("flex min-w-0 flex-col", sheetType.aside, sheetInk[1])}>
          {repos.map((repo, index) =>
            repo.missing ? (
              <MissingDiff key={repo.name} repo={repo} />
            ) : (
              <RepoDiff key={repo.path} threadId={threadId} repo={repo} alone={repos.length === 1} only={only} own={index === 0} />
            ),
          )}
        </div>
      )}
    </Reading>
  );
}
