// A task's diff, each changed file one row that opens on its own changes. A sheet holds it as its last part, and bb's
// Diff tab on the task's page whole.
import { useState, type ReactNode } from "react";
import { useBbNavigate } from "@get-bb/plugin-sdk/app";
import { cn } from "@/lib/utils";
import { ask } from "./ask";
import { count, type DiffRepo, type RepoChanges, type Task } from "../model";
import { FILES_IN_VIEW } from "../read/chapters";
import { notesOf, useChangeState } from "./change";
import { countsOf, isRemoved } from "../model/patch";
import { changePath, TASK_PAGE_PATH } from "../read/page";
import { useRead, useReadAgain, useTask, useThreadHost, type Read } from "./data";
import { useLive } from "./live";
import { CitedPath, type PathRoots } from "./CitedPath";
import { Reading } from "./frame";
import { Cause, control, Counts, Diff, ExternalLink, Fold, line, radius, rhythm, sheetInk, sheetType, space, TextLink, tone, type, useCause, type FoldPart } from "./ui";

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
      <div className={cn("flex min-w-0 flex-col", rhythm.title)}>
        {isRemoved(patch) ? null : <p className={control.fingerFlush}><CitedPath cited={path} roots={roots} font="" ink={sheetInk[2]}>Open the file</CitedPath></p>}
        <div className={cn("overflow-hidden", radius.box, line.all)}>
          <Diff patch={patch} path={path} />
        </div>
      </div>
    </Fold>
  );
}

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
      {changes.files.length === 0 ? <p className={sheetInk[2]}>No changes against {base}.</p> : null}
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
 * diff is shown, so the closed part can say how much it holds; each file's diff draws only when its row opens. `known`: what was read of it already.
 */
function RepoDiff({ threadId, repo, alone, only, own, known }: { threadId: string; known: RepoChanges | null; repo: DiffRepo; alone: boolean; only: readonly string[] | null; own: boolean }) {
  const asks = known === null;
  const answer = useRead(async (signal) => (asks ? ask("repo_changes", { threadId, path: repo.path }, signal) : null), [threadId, repo.path, asks]);
  const read: Read<RepoChanges | null> = known ? { at: "ready", data: known } : answer;
  const hostId = useThreadHost(threadId);
  const roots: PathRoots = { hostId, own: repo, linked: [] };
  // A step's files name a linked repo's file with the repo's name first, and the thread's own repo's without it.
  const kept = (path: string) => only === null || only.includes(own ? path : `${repo.name}/${path}`);
  const changes = read.at === "ready" && read.data ? { ...read.data, files: read.data.files.filter((file) => kept(file.path)) } : null;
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
    <section className={cn("flex min-w-0 flex-col", space.gap[1])}>
      <div className={cn("flex flex-wrap items-center", space.gapX[2])}>
        <h4 className={cn("font-semibold", sheetInk[1])}>{name}</h4>
        <span className={cn("flex items-center", space.gap[2], type.mono, sheetInk[2])}>{holds}</span>
      </div>
      {children}
    </section>
  );
}

function MissingDiff({ repo }: { repo: DiffRepo }) {
  const why = repo.missing ?? "";
  const [cause, at] = useCause<HTMLParagraphElement>(repo.name, null, why);
  return (
    <RepoPart name={repo.name} holds={<span className={tone.bad}>not read</span>}>
      <p ref={at} className={sheetInk[2]}>{cause === Cause.whole ? why : `What ${repo.name} changed is not read, for the same reason.`}</p>
    </RepoPart>
  );
}

/** How large a change is: "3 files, +24 -9", with how many repos it spans past one. */
export const sizeSaid = (files: readonly { patch: string }[], repos = 1): string => {
  const counts = files.map((file) => countsOf(file.patch));
  const sum = (of: "added" | "removed") => counts.reduce((total, each) => total + each[of], 0);
  return `${count(files.length, "file")}${repos > 1 ? ` in ${repos} projects` : ""}, +${sum("added")} -${sum("removed")}`;
};

/** One repo of a task's change and what it changed; null where that cannot be read, and the repo then says why (missing). */
export interface ChangedRepo {
  repo: DiffRepo;
  changes: RepoChanges | null;
}

/** What the task's change is read again for: a new report, its landing, and its merge. */
const changeStamp = (task: Task | null | undefined): string => [task?.built?.version, task?.land?.state === "landed", ...(task?.opened ?? []).map((pull) => pull.state)].join(" ");

/** Every repo of the task's change, read whole, and again once it is another one or bb's connection returns. */
export function useChange(threadId: string, wanted = true): Read<ChangedRepo[]> {
  const task = useTask(threadId);
  const stamp = changeStamp(task);
  // The change is read beside the task and not after it: the first version of the task is the one it was read for.
  const [first, setFirst] = useState<string | null>(null);
  if (task && first === null) setFirst(stamp);
  const later = first !== null && stamp !== first ? stamp : null;
  const [read, again] = useReadAgain(async (signal) => {
    const repos = wanted ? await ask("task_repos", { threadId }, signal) : [];
    return Promise.all(repos.map(async (repo) => ({ repo, changes: repo.missing ? null : await ask("repo_changes", { threadId, path: repo.path }, signal) })));
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- another stamp is another change to read
  }, [threadId, wanted, later]);
  useLive([], again);
  return read;
}

/** How large the task's change is, by repo and in all, once it is read: a sheet says it over the diff. `none`: every repo was read, and nothing changed. */
export function useDiffSize(threadId: string, wanted = true): { whole: string | null; files: number; of: (repo: string) => string | null; none: boolean; read: Read<ChangedRepo[]> } {
  const read = useChange(threadId, wanted);
  const changed = read.at === "ready" ? read.data.filter((each) => each.changes && each.changes.files.length > 0) : [];
  const files = changed.flatMap((each) => each.changes!.files);
  return {
    read,
    whole: files.length === 0 ? null : sizeSaid(files, changed.length),
    files: files.length,
    of: (name) => {
      const found = changed.find((each) => each.repo.name === name);
      return found ? sizeSaid(found.changes!.files) : null;
    },
    none: read.at === "loading" || (read.at === "ready" && changed.length === 0 && read.data.every((each) => each.changes)),
  };
}

/**
 * The task's change, the last part of a sheet, with how large it is: its files while they are few and hold no note,
 * else the row that opens its page. Null while nothing says that anything changed. A failed read shows, with its reason.
 */
export function useDiffPart(threadId: string, wanted = true): FoldPart | null {
  const { whole, files, none, read } = useDiffSize(threadId, wanted);
  const notes = notesOf(useChangeState(threadId)).length;
  const navigate = useBbNavigate();
  if (none) return null;
  if (files > FILES_IN_VIEW || notes > 0) return { title: "The change", holds: notes > 0 ? `${whole}, ${count(notes, "note")} not sent` : whole, go: () => navigate.toPluginPanel(TASK_PAGE_PATH, { subPath: changePath(threadId) }), body: null };
  return { title: "The change", holds: whole, spread: true, body: <Reading read={read} what="The change">{(changed) => <TaskDiff threadId={threadId} known={changed} />}</Reading> };
}

/**
 * The task's diff, repo by repo: once landed or merged, each repo's changes on main; else the thread's own repo
 * first, then each linked one. A lone repo is its files, with no heading of its own. `only` keeps the files a step names.
 * `known`: the change as the caller read it whole, which is then not read again.
 */
export function TaskDiff({ threadId, only = null, known }: { threadId: string; only?: readonly string[] | null; known?: readonly ChangedRepo[] }) {
  return known ? <ReposDiff threadId={threadId} only={only} repos={known} /> : <ReadDiff threadId={threadId} only={only} />;
}

function ReadDiff({ threadId, only }: { threadId: string; only: readonly string[] | null }) {
  const read = useRead((signal) => ask("task_repos", { threadId }, signal), [threadId]);
  return <Reading read={read} what="The task's repos">{(repos) => <ReposDiff threadId={threadId} only={only} repos={repos.map((repo) => ({ repo, changes: null }))} />}</Reading>;
}

function ReposDiff({ threadId, only, repos }: { threadId: string; only: readonly string[] | null; repos: readonly ChangedRepo[] }) {
  return (
    <div className={cn("flex min-w-0 flex-col", rhythm.inner, sheetType.aside, sheetInk[1])}>
      {repos.length === 0 ? <p className={sheetInk[2]}>bb has no folder that holds these changes.</p> : null}
      {repos.map(({ repo, changes }, index) =>
        repo.missing ? (
          <MissingDiff key={repo.name} repo={repo} />
        ) : (
          <RepoDiff key={repo.path} threadId={threadId} repo={repo} alone={repos.length === 1} only={only} own={index === 0} known={changes} />
        ),
      )}
    </div>
  );
}
