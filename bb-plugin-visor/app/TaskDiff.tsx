// A task's diff, one row per repo, each opening on its changed files. The Task and Evaluate tabs show it.
import { useState } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../server";
import { count, type DiffRepo, type RepoChanges } from "../model";
import { countsOf, useRead, useThreadHost } from "./data";
import { CitedPath, type PathRoots } from "./CitedPath";
import { Reading } from "./frame";
import { Diff, Disclosure, EmptyState, ExternalLink, ink, line, radius, SheetFold, space, TextLink, tone, type } from "./ui";

/** Past this many, a repo's other files wait behind one press: a 400-file diff stays a short list. */
const FILES_IN_VIEW = 10;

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
    <span className={cn("min-w-0 [overflow-wrap:anywhere]", type.code)}>
      <span className={ink[1]}>{path.slice(slash + 1)}</span>
      {slash > 0 ? <span className={cn(type.label, ink[3])}> {path.slice(0, slash)}</span> : null}
    </span>
  );
}

/** One changed file: its name and counts, one row that opens on its own diff, and in the row a link that opens the file in bb. */
function FileRow({ path, patch, roots }: { path: string; patch: string; roots: PathRoots }) {
  const { added, removed } = countsOf(patch);
  return (
    <div className={cn("flex min-w-0 items-start", space.gap[2])}>
      <div className="min-w-0 flex-1">
        <Disclosure
          label={<FileName path={path} />}
          trailing={
            <span className={cn("flex shrink-0 items-center", space.gap[2], type.label, type.mono)}>
              <Counts added={added} removed={removed} />
            </span>
          }
        >
          <div className={cn("overflow-hidden", radius.box, line.all)}>
            <Diff patch={patch} path={path} />
          </div>
        </Disclosure>
      </div>
      {/* The fold row's own height and padding, so Open sits on the row's line: a link inside the row's button would nest a press in a press. */}
      {REMOVED.test(patch) ? null : (
        <span className={cn("flex shrink-0 items-center max-md:min-h-11", space.py[1], type.body)}>
          <CitedPath cited={path} roots={roots} font={type.label} ink={ink[2]}>Open</CitedPath>
        </span>
      )}
    </div>
  );
}

/** A repo's changed files, the first FILES_IN_VIEW in view and the rest behind one press, and their page on GitHub when it has one. */
function RepoFiles({ changes, base, roots }: { changes: RepoChanges; base: string; roots: PathRoots }) {
  const [all, setAll] = useState(false);
  const shown = all ? changes.files : changes.files.slice(0, FILES_IN_VIEW);
  const more = changes.files.length - shown.length;
  return (
    <div className="flex min-w-0 flex-col">
      <p className={cn("flex min-w-0 items-center", space.gap[2], type.label, ink[2])}>
        <Icon name="GitBranch" aria-hidden="true" className="size-3.5 shrink-0" />
        <span className="min-w-0 truncate font-mono">{changes.branch}</span>
      </p>
      {changes.link ? (
        <p className={type.label}>
          <ExternalLink url={changes.link}>On GitHub</ExternalLink>
        </p>
      ) : null}
      {changes.files.length === 0 ? <EmptyState>No changes against {base}.</EmptyState> : null}
      {shown.map((file) => (
        <FileRow key={file.path} path={file.path} patch={file.patch} roots={roots} />
      ))}
      {more > 0 ? (
        <div>
          <TextLink className={type.label} onClick={() => setAll(true)}>
            Show {more} more {more === 1 ? "file" : "files"}
          </TextLink>
        </div>
      ) : null}
    </div>
  );
}

/**
 * A repo's changes, its worktree's or, once the task landed or merged, what it put on main: one row with its file count and totals, which opens on its files. They are read when the
 * diff is shown, so the folded row can say what it holds; each file's diff draws only when its row opens.
 */
function RepoDiff({ threadId, repo, open, only, own }: { threadId: string; repo: DiffRepo; open: boolean; only: readonly string[] | null; own: boolean }) {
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
  return (
    <Disclosure
      defaultOpen={open}
      label={<span className={cn("min-w-0 truncate font-medium", type.body, ink[1])}>{repo.name}</span>}
      trailing={
        <span className={cn("flex shrink-0 items-center", space.gap[2], type.label, type.mono, ink[2])}>
          {read.at === "failed" ? (
            <span className={tone.bad}>not read</span>
          ) : changes ? (
            <>
              {files} {files === 1 ? "file" : "files"}
              <Counts added={totals.added} removed={totals.removed} />
            </>
          ) : (
            "reading"
          )}
        </span>
      }
    >
      <Reading read={read} what={`The changes in ${repo.name}`}>{() => (changes ? <RepoFiles changes={changes} base={repo.base} roots={roots} /> : null)}</Reading>
    </Disclosure>
  );
}

/** A landed or merged repo whose changes cannot be read: its row says why. */
function MissingDiff({ repo }: { repo: DiffRepo }) {
  return (
    <Disclosure
      label={<span className={cn("min-w-0 truncate font-medium", type.body, ink[1])}>{repo.name}</span>}
      trailing={<span className={cn("shrink-0", type.label, type.mono, tone.bad)}>not read</span>}
    >
      <EmptyState>{repo.missing}</EmptyState>
    </Disclosure>
  );
}

/** How large a repo's change is: "3 files, +24 -9". */
const sizeSaid = (files: readonly { patch: string }[]): string => {
  const counts = files.map((file) => countsOf(file.patch));
  const sum = (of: "added" | "removed") => counts.reduce((total, each) => total + each[of], 0);
  return `${count(files.length, "file")}, +${sum("added")} -${sum("removed")}`;
};

/** How large the task's change is, by repo and in all, once it is read: a sheet says it before the diff opens. A repo that is not read has none. */
export function useDiffSize(threadId: string): { whole: string | null; of: (repo: string) => string | null } {
  const rpc = useRpc<typeof rpcContract>();
  const read = useRead(async () => {
    const repos = (await rpc.call("task_repos", { threadId })).filter((repo) => !repo.missing);
    return Promise.all(repos.map(async (repo) => ({ repo: repo.name, files: (await rpc.call("repo_changes", { threadId, path: repo.path })).files })));
  }, [rpc, threadId]);
  const changed = read.at === "ready" ? read.data.filter((each) => each.files.length > 0) : [];
  return {
    whole: changed.length === 0 ? null : sizeSaid(changed.flatMap((each) => each.files)),
    of: (name) => {
      const found = changed.find((each) => each.repo === name);
      return found ? sizeSaid(found.files) : null;
    },
  };
}

/** The task's diff as a line of a sheet that opens, with how large it is. */
export function DiffFold({ threadId }: { threadId: string }) {
  const { whole } = useDiffSize(threadId);
  return <SheetFold label={whole ? `The diff: ${whole}` : "The diff"}><TaskDiff threadId={threadId} /></SheetFold>;
}

/**
 * The task's diff, one row per repo: once landed or merged, each repo's changes on main; else the thread's own repo
 * first, then each linked one. A lone repo opens. `only` keeps the files a step names.
 */
export function TaskDiff({ threadId, only = null }: { threadId: string; only?: readonly string[] | null }) {
  const rpc = useRpc<typeof rpcContract>();
  const read = useRead(() => rpc.call("task_repos", { threadId }), [rpc, threadId]);
  return (
    <Reading read={read} what="The task's repos">
      {(repos) => (
        <div className="flex min-w-0 flex-col">
          {repos.map((repo, index) =>
            repo.missing ? (
              <MissingDiff key={repo.name} repo={repo} />
            ) : (
              <RepoDiff key={repo.path} threadId={threadId} repo={repo} open={repos.length === 1} only={only} own={index === 0} />
            ),
          )}
        </div>
      )}
    </Reading>
  );
}
