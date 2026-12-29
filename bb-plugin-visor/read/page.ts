// The task page's address, /plugins/visor/task/<thread id>, and the view it shows.
import { itemKey, threadWaits, type DecidedKind, type Task } from "../model/index.js";
import { asksOf, mergeable, type AskKind } from "./asks.js";
import { runningGo } from "./goes.js";
import { waitingDecisions } from "./held.js";
import { hasLanded, isDeferredHold, moveKey, progressOf, promptKey, shownPane, stageInHand, type ThreadState } from "./move.js";
import { MESSAGE_KEY, stepKey, tabOfPane, waitingRow, workflowOf, type ListTab } from "./workflow.js";

/** The page's path under the plugin's panels: the thread's id follows it. */
export const TASK_PAGE_PATH = "task";

/** The plugin's id, as bb's routes name it: the page lives at /plugins/<id>/<path>/<thread id>. */
const PLUGIN_ID = "visor";

/** The plugin's panels as bb's routes name them. */
export const PLUGIN_PANELS = `/plugins/${PLUGIN_ID}/`;

/** The path of the page over every task. */
export const OVERVIEW = "overview";
/** The plugin's panels by their paths, as bb's bar and a way back to them name them. */
export const PANEL_NAMES: Readonly<Record<string, string>> = { [OVERVIEW]: "Overview", reviews: "Reviews", messages: "Messages", decisions: "Decisions" };

/** The address of a task's page, for a link that opens it in a new tab as the press opens it here. */
export function taskPageHref(threadId: string): string {
  return `${PLUGIN_PANELS}${TASK_PAGE_PATH}/${encodeURIComponent(threadId)}`;
}

/** The thread a page's address names: the first segment of its subPath, which bb keeps percent-encoded. */
export function threadOfPage(subPath: string): string {
  return decodeURIComponent(subPath.split("/")[0] ?? "");
}

/** What the address asks the page to show beside or in place of the sheet: the chat, the task's change, or, on a phone, what stands around the sheet. */
export const PagePart = { chat: "chat", about: "about", change: "change" } as const;
export type PagePart = (typeof PagePart)[keyof typeof PagePart];

/** The part a page's address names after the thread; null for the task's own page. */
export function partOfPage(subPath: string): PagePart | null {
  const part = subPath.split("/")[1];
  return Object.values(PagePart).find((each) => each === part) ?? null;
}

/** The part of the address that names one small row of a stage, whose own sheet a phone shows: /<thread id>/row/<key>. */
const ROW_PART = "row";

/** The key of the row a page's address names; null for any other view. */
export function rowOfPage(subPath: string): string | null {
  const [, part, key] = subPath.split("/").map(decodeURIComponent);
  return part === ROW_PART && key ? key : null;
}

/** The subPath of one small row's own sheet. bb encodes each segment. */
export const rowPath = (threadId: string, key: string): string => `${threadId}/${ROW_PART}/${key}`;

/** A file of the task's change, by its repo's name and its path there. */
export interface ChangeFile {
  repo: string;
  path: string;
}

/** The file of the change a page's address names after its part, as /<thread id>/change/<repo>/<path>; null for the list. */
export function fileOfPage(subPath: string): ChangeFile | null {
  const [, part, repo, ...path] = subPath.split("/").map(decodeURIComponent);
  return part === PagePart.change && repo && path.length > 0 ? { repo, path: path.join("/") } : null;
}

/** The subPath of a task's change, or of one file of it. bb encodes each segment. */
export const changePath = (threadId: string, file: ChangeFile | null = null): string => [threadId, PagePart.change, ...(file ? [file.repo, file.path] : [])].join("/");

export const pagePath = (threadId: string, part: PagePart | null = null): string => (part ? `${threadId}/${part}` : threadId);

/** The thread whose page bb shows, from bb's route: null on any other screen. */
export function pageThreadOf(page: { pluginId: string; path: string; subPath: string } | null): string | null {
  return page?.pluginId === PLUGIN_ID && page.path === TASK_PAGE_PATH ? threadOfPage(page.subPath) || null : null;
}

/** What bb's message links end with: the message's sequence in its thread. */
const MESSAGE_HASH = /^#msg=(0|[1-9]\d*)$/;

/**
 * Whether a thread view was opened at a message of its chat: by a message link, in the address's hash, or by bb's
 * search, in the state bb's router keeps with the history entry.
 */
export function namesMessage(hash: string, historyState: unknown): boolean {
  const found = (historyState as { usr?: { searchMessageSeq?: unknown } | null } | null)?.usr?.searchMessageSeq;
  return MESSAGE_HASH.test(hash) || typeof found === "number";
}

/** The panel id of the task page, which bb's side panel tabs of the page name as their context. */
export const TASK_PAGE_ID = "task";

/** Whether a task made from research keeps the research's answer, which its page opens though no stage of its own holds it. */
export const readsReplaced = (task: Pick<Task, "kind" | "replaced"> | null | undefined): boolean => Boolean(task && task.kind !== "answer" && task.replaced);

export function viewOf<Stage extends string>(kept: string | null, stages: readonly Stage[], inHand: NoInfer<Stage>): Stage {
  return stages.find((stage) => stage === kept) ?? inHand;
}

/** One thing that waits on the user in a view of the page. */
export interface PageAsk {
  /** Its name, which changes when the thing does: a question's id, a plan's version. */
  key: string;
  /** The view it is decided in. */
  opens: ListTab;
  /** The key of the list's row whose See press shows it. */
  row: string;
}

/** The artifact each kind of ask decides, whose version names the ask. */
const DECIDES: Partial<Record<AskKind, DecidedKind>> = { plan: "plan", built: "built", agree: "answer", open: "pulls", post: "replies", send: "outgoing" };

/** The names of what an ask of this kind asks now: one per question or command, else the one thing it decides. */
function askKeys(task: Task, kind: AskKind, text: string): string[] {
  if (kind === "question" || kind === "go") {
    return waitingDecisions(task)
      .filter((decision) => (decision.command !== null) === (kind === "go"))
      .map((decision) => itemKey("question", decision.id));
  }
  const decides = DECIDES[kind];
  const artifact = decides && task[decides];
  if (decides && artifact) return [itemKey(decides, artifact.version)];
  // A merge says the same words for a later pull request of the repo, or a later commit: its address and head tell them apart.
  const pull = kind === "merge" ? mergeable(task) : null;
  return [pull ? itemKey("move", `${text}@${pull.url}@${pull.head}`) : moveKey(task, text)];
}

/**
 * What waits on the user in a view of the page, in the order they take it: each ask, then what is theirs and no ask,
 * a stopped landing and a step of their own. A closed task and a deferred one ask nothing.
 */
export function pageAsks(task: Task, thread: ThreadState): PageAsk[] {
  if (thread.archived || isDeferredHold(task.hold)) return [];
  const rows = workflowOf(task, thread);
  const asks = asksOf(task, thread.working, thread.open).flatMap(({ entry, text }) => {
    // A drafted message has a view of its own, whatever stage is in hand.
    const opens = entry.kind === "send" ? MESSAGE_KEY : tabOfPane(shownPane(task, entry.pane));
    // An ask with no See press, such as a merge while another pull request runs its checks, shows its view from the top.
    const row = waitingRow(rows, opens)?.key ?? opens;
    return askKeys(task, entry.kind, text).map((key) => ({ key, opens, row }));
  });
  const beside: PageAsk[] = [];
  // A second stop says the same words: the time it stopped tells the two apart. One that waits on another task's fix lands again by itself.
  if (task.land?.state === "stopped" && threadWaits(task.waits).length === 0) beside.push({ key: itemKey("move", `land-stopped@${task.land.at}`), opens: "land", row: "land" });
  const { next } = progressOf(task.steps, hasLanded(task));
  // A question on the Build stage takes the stage's own row: the step keeps its row under it.
  const step = waitingRow(rows.find((row) => row.key === "build")?.rows ?? [], "build")?.key;
  if (next?.step.owner === "you" && step === stepKey(next.number - 1)) beside.push({ key: itemKey("move", `${step}: ${next.step.title}`), opens: "build", row: step });
  // A terminal that asks for input stops until it has it, so it comes first, on the stage in hand, whose sheet holds the command.
  const stages = rows.filter((row) => row.key !== MESSAGE_KEY);
  const hand = stages[Math.min(stageInHand(task, false), stages.length - 1)];
  const prompt: PageAsk[] = hand && runningGo(task)?.goAsks ? [{ key: promptKey(task), opens: hand.opens ?? "build", row: hand.key }] : [];
  return [...prompt, ...asks, ...beside];
}

/** The ask the page opens on: the first one the user has not had in front of them yet, or null to leave the view as it is. */
export function openingOf(asks: readonly PageAsk[], seen: ReadonlySet<string>): PageAsk | null {
  return asks.find((ask) => !seen.has(ask.key)) ?? null;
}
