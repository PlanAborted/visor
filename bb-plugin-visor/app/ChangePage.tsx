// The page of a task's change, /plugins/visor/task/<thread id>/change: its files, and one of them open beside the list,
// or in its place where the page is narrow (/change/<repo>/<path>). The address names the file, so bb's own way back
// leads to the list, and from the list to the sheet the change was opened on.
import { useState, type ReactNode } from "react";
import { useBbNavigate, useRpc } from "@get-bb/plugin-sdk/app";
import { useIsCompactViewport } from "@/components/ui/hooks/use-compact-viewport";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../server";
import { count, type ChangeState, type Chapter, type Task } from "../model";
import { lineSaid, NOTES_FOLLOW, notesWay } from "../read/notes";
import { FILES_IN_VIEW, groupsOf, partChapters, type FileGroup } from "../read/chapters";
import { changePath, pagePath, TASK_PAGE_PATH, type ChangeFile as FileRef } from "../read/page";
import { bothSides, countsOf, isAdded, isRemoved, sizeOf } from "../read/patch";
import { CitedPath, usePathRoots } from "./CitedPath";
import { isRead, notesOf, useChangeState, useMarkRead } from "./change";
import { useRead, useTask, useTaskClosed, type Read } from "./data";
import { Reading } from "./frame";
import { sizeSaid, TaskDiff, useChange, type ChangedRepo } from "./TaskDiff";
import { BackRow, Button, ButtonBar, ChangeAside, ChangeFile, ChangeFoot, ChangeFrame, ChangeRepo, ChangeRow, ChangeSteps, ChangeTitle, EmptyState, ExternalLink, Failed, Fold, Hung, LinedDiff, NoteField, PressOver, SearchBox, sheetInk, sheetType, space, useAct, Words, type DiffLine } from "./ui";

/** A file of the change with the repo it is in. */
interface OpenFile extends FileRef {
  /** The repo's folder on the thread's machine, which names it in a read. */
  root: string;
  patch: string;
}

const wordOf = (patch: string) => (isAdded(patch) ? "new" : isRemoved(patch) ? "removed" : null);

/** One file's lines. The whole file is read beside its patch, so bb can open the lines around a change; the patch does not wait for it. */
function Lines({ threadId, file, wrap, state, chosen, onLine }: { threadId: string; file: OpenFile; wrap: boolean; state: Read<ChangeState>; chosen: DiffLine | null; onLine: ((line: DiffLine) => void) | null }) {
  const rpc = useRpc<typeof rpcContract>();
  const compact = useIsCompactViewport();
  const roots = usePathRoots(threadId);
  // A cited path names a linked repo's file with the repo's name first.
  const cited = roots.linked.some((repo) => repo.name === file.repo) ? `${file.repo}/${file.path}` : file.path;
  const sides = bothSides(file.patch);
  const { was, now } = sides ?? { was: null, now: null };
  const whole = useRead(async () => (was && now ? rpc.call("file_sides", { threadId, path: file.root, was, now }) : null), [rpc, threadId, file.root, was, now]);
  const contents = whole.at === "ready" && whole.data && sides ? { old: { path: sides.was, content: whole.data.was }, new: { path: sides.now, content: whole.data.now } } : null;
  const remove = useAct();
  return (
    <>
      <LinedDiff notes={notesOf(state, file)} chosen={chosen} said={lineSaid} onLine={onLine} onRemove={(id) => remove.run(() => rpc.call("change_unnote", { threadId, id }), {})} patch={file.patch} path={file.path} overflow={wrap ? "wrap" : "scroll"} showLineNumbers={!compact} {...(contents ? { experimental_fullFileContents: contents } : {})} />
      <div className={cn(space.px[4], space.py[3], sheetType.aside, sheetInk[2])}>
        <Failed reason={remove.error} />
        {whole.at === "failed" ? <p>The lines around the changes did not load: {whole.why}</p> : null}
        {isRemoved(file.patch) ? null : <CitedPath cited={cited} roots={roots} font="" ink={sheetInk[2]}>Open the file</CitedPath>}
      </div>
    </>
  );
}

/** One repo of the change as the list draws it: its groups, or its files alone while they are few. */
interface RepoFiles extends ChangedRepo {
  files: OpenFile[];
  groups: FileGroup<OpenFile>[] | null;
}

/** The chapters of a task's change: its report's own, else a swarm's parts; none before a report, or on one stored without them. */
const chaptersOf = (task: Task | null): readonly Chapter[] => {
  const told = task?.built?.body.chapters ?? [];
  return told.length > 0 ? told : partChapters(task?.swarm?.split ?? []);
};

/** The change as its list draws it, repo by repo, the one that changed most first. */
function drawnOf(task: Task | null, repos: readonly ChangedRepo[]): RepoFiles[] {
  const linked = (task?.repos ?? []).map((repo) => repo.name);
  const lines = ({ changes }: ChangedRepo) => (changes?.files ?? []).reduce((sum, file) => sum + sizeOf(file.patch), 0);
  return [...repos].sort((one, other) => lines(other) - lines(one)).map(({ repo, changes }) => {
    const files = (changes?.files ?? []).map(({ path, patch }) => ({ repo: repo.name, root: repo.path, path, patch }));
    const groups = files.length > FILES_IN_VIEW ? groupsOf(files, chaptersOf(task), linked) : null;
    return { repo, changes, files: groups ? groups.flatMap((group) => group.files) : files, groups };
  });
}

const allOf = (repos: readonly RepoFiles[]): OpenFile[] => repos.flatMap((repo) => repo.files);
const isSame = (one: FileRef | null, other: FileRef): boolean => one !== null && one.repo === other.repo && one.path === other.path;

/** The files of the change under the repo each is in, chapter by chapter, with a search over them. `open`: the file beside the list. */
function FileList({ threadId, repos, open = null, onOpen }: { threadId: string; repos: readonly RepoFiles[]; open?: OpenFile | null; onOpen: (file: OpenFile) => void }) {
  const [query, setQuery] = useState("");
  const state = useChangeState(threadId);
  const row = (file: OpenFile) => (
    <ChangeRow key={`${file.root} ${file.path}`} path={file.path} word={wordOf(file.patch)} counts={countsOf(file.patch)} chosen={isSame(open, file)} read={isRead(state, file)} notes={notesOf(state, file).length} onOpen={() => onOpen(file)} />
  );
  const fold = (group: FileGroup<OpenFile>): ReactNode => {
    const read = group.files.filter((file) => isRead(state, file)).length;
    return (
      <Fold key={`${group.aside} ${group.title}`} title={group.title} holds={read > 0 ? `${read} of ${group.files.length} read` : count(group.files.length, "file")} under={group.why} selected={group.files.some((file) => isSame(open, file))}>
        <div>{group.files.map(row)}</div>
      </Fold>
    );
  };
  const words = query.trim().toLowerCase();
  const found = words ? allOf(repos).filter((file) => file.path.toLowerCase().includes(words)) : null;
  return (
    <>
      <SearchBox top label="Find a file" value={query} onType={setQuery} />
      {found ? (
        <div>
          <Words quiet>{found.length > 0 ? count(found.length, "file") : `No file of this change has "${query.trim()}" in its name.`}</Words>
          {found.map(row)}
        </div>
      ) : (
        repos.map(({ repo, changes, files, groups }) => (
          <ChangeRepo key={repo.name} name={repo.name} size={changes ? count(files.length, "file") : "not read"} aside={changes?.link ? <ExternalLink url={changes.link}>On GitHub</ExternalLink> : null}>
            {changes ? null : <Words quiet>{repo.missing}</Words>}
            {groups ? groups.filter((group) => !group.aside).map(fold) : files.map(row)}
            {groups?.some((group) => group.aside) ? <ChangeAside>Less to read</ChangeAside> : null}
            {groups?.filter((group) => group.aside).map(fold)}
          </ChangeRepo>
        ))
      )}
    </>
  );
}

/** The change in bb's side panel: its files while they are few, else the list, whose rows open the page. */
export function ChangeTab({ threadId }: { threadId: string }) {
  const read = useChange(threadId);
  const task = useTask(threadId);
  const navigate = useBbNavigate();
  return (
    <Reading read={read} what="The change">
      {(changed) => {
        const repos = drawnOf(task ?? null, changed);
        if (allOf(repos).length <= FILES_IN_VIEW) return <Hung><TaskDiff threadId={threadId} /></Hung>;
        return <Hung><FileList threadId={threadId} repos={repos} onOpen={(file) => navigate.toPluginPanel(TASK_PAGE_PATH, { subPath: changePath(threadId, file) })} /></Hung>;
      }}
    </Reading>
  );
}

export function ChangePage({ threadId, file }: { threadId: string; file: FileRef | null }) {
  const read = useChange(threadId);
  const task = useTask(threadId);
  return (
    <Reading read={read} what="The change">
      {/* The task says how the files are grouped, so none is drawn before it is read. */}
      {(repos) => (task === undefined ? null : <Change threadId={threadId} task={task} repos={drawnOf(task, repos)} file={file} />)}
    </Reading>
  );
}

/** A note being written on a line, in the place of the file's foot. */
function NoteFoot({ threadId, file, line, onEnd }: { threadId: string; file: OpenFile; line: DiffLine; onEnd: () => void }) {
  const rpc = useRpc<typeof rpcContract>();
  const act = useAct();
  const [text, setText] = useState("");
  const keep = () => act.run(async () => {
    await rpc.call("change_note", { threadId, note: { repo: file.repo, path: file.path, ...line, text: text.trim() } });
    onEnd();
  }, {});
  return (
    <ChangeFoot>
      <p>{file.path.slice(file.path.lastIndexOf("/") + 1)}, {lineSaid(line)}</p>
      <NoteField autoFocus value={text} onChange={(event) => setText(event.target.value)} placeholder="What should change here?" aria-label="Your note" />
      <Failed reason={act.error} />
      <ButtonBar>
        <Button disabled={act.pending} onClick={onEnd}>Never mind</Button>
        <Button kind="primary" pending={act.pending} disabled={act.pending || text.trim() === ""} onClick={keep}>Keep the note</Button>
      </ButtonBar>
    </ChangeFoot>
  );
}

/** Under the list: the one press that sends every note, what came of it, or why this change takes none. */
function SendFoot({ threadId, notes, way }: { threadId: string; notes: number; way: ReturnType<typeof notesWay> }) {
  const rpc = useRpc<typeof rpcContract>();
  const act = useAct();
  const [sent, setSent] = useState(0);
  if ("refusal" in way) return <ChangeFoot><p>{way.refusal}</p>{notes > 0 ? <p>{count(notes, "note")} not sent.</p> : null}</ChangeFoot>;
  if (notes === 0) return sent > 0 ? <ChangeFoot><p role="status">Sent to Claude: {count(sent, "note")}.</p></ChangeFoot> : null;
  const send = () => act.run(async () => {
    await rpc.call("change_send", { threadId });
    setSent(notes);
  }, {});
  return (
    <ChangeFoot>
      <Failed reason={act.error} />
      <Button kind="primary" disabled={act.pending} onClick={send}>
        <PressOver loud label={`Send ${count(notes, "note")} to Claude`} working={act.pending} follows={NOTES_FOLLOW[way.way]} />
      </Button>
    </ChangeFoot>
  );
}

function Change({ threadId, task, repos, file }: { threadId: string; task: Task | null; repos: readonly RepoFiles[]; file: FileRef | null }) {
  const navigate = useBbNavigate();
  const compact = useIsCompactViewport();
  const [wrap, setWrap] = useState(compact);
  const files = allOf(repos);
  const at = file ? files.findIndex((each) => each.repo === file.repo && each.path === file.path) : 0;
  const open = files[at] ?? null;
  // The first file stands beside a wide list before any press, which is no look at it.
  const state = useChangeState(threadId);
  useMarkRead(threadId, state, file ? open : null);
  const closed = useTaskClosed(threadId);
  const way = task ? notesWay(task, closed) : null;
  const takes = way !== null && "way" in way;
  const [writing, setWriting] = useState<{ file: string; line: DiffLine } | null>(null);
  const name = open ? `${open.root} ${open.path}` : "";
  const line = writing?.file === name ? writing.line : null;
  // A step to the next file takes the place of the one open, so the way back leads to the list from any of them.
  const show = (to: FileRef | null, replace = false) => navigate.toPluginPanel(TASK_PAGE_PATH, { subPath: changePath(threadId, to), replace });
  return (
    <ChangeFrame
      open={file !== null}
      list={
        <>
          <div>
            <BackRow onClick={() => navigate.toPluginPanel(TASK_PAGE_PATH, { subPath: pagePath(threadId) })}>Back to the task</BackRow>
            <ChangeTitle size={sizeSaid(files, new Set(files.map((each) => each.root)).size)} says={task?.built?.body.outcome ?? null} />
          </div>
          {files.length === 0 && repos.every((each) => each.changes) ? <EmptyState>This task changed no file.</EmptyState> : null}
          <FileList threadId={threadId} repos={repos} open={file || !compact ? open : null} onOpen={show} />
        </>
      }
      foot={way ? <SendFoot threadId={threadId} notes={notesOf(state).length} way={way} /> : null}
      file={
        open ? (
          <ChangeFile
            path={open.path}
            word={wordOf(open.patch)}
            counts={countsOf(open.patch)}
            wrap={wrap}
            onWrap={() => setWrap(!wrap)}
            onClose={() => show(null)}
            foot={line ? <NoteFoot key={`${name} ${line.side} ${line.line}`} threadId={threadId} file={open} line={line} onEnd={() => setWriting(null)} /> : <ChangeSteps before={files[at - 1]?.path ?? null} after={files[at + 1]?.path ?? null} at={at + 1} of={files.length} onStep={(by) => show(files[at + by]!, file !== null)} />}
          >
            <Lines key={name} threadId={threadId} file={open} wrap={wrap} state={state} chosen={line} onLine={takes ? (pressed) => setWriting({ file: name, line: pressed }) : null} />
          </ChangeFile>
        ) : file ? (
          <div className={space.m[6]}><EmptyState>{file.path} is not in this change any more.</EmptyState></div>
        ) : null
      }
    />
  );
}
