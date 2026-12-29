// The pages this window showed, by the number bb's router gives each entry of the browser's history, and where a way back
// leads from one of them. app/route.ts keeps the trail; the browser's own list is not read, as Safari has none before 26.2.
import { changePath, pagePath, partOfPage, PLUGIN_PANELS, rowOfPage, rowPath, TASK_PAGE_PATH, threadOfPage, type ChangeFile, type PagePart } from "./page.js";

/** Each page by its entry's number. A number that is missing is a page bb showed and visor was not told of. */
export type Trail = Readonly<Record<number, string>>;

/** The page at an entry, once the window shows it. What stood after it is gone, or is told again when it shows. */
export function recorded(trail: Trail, at: number, path: string): Trail {
  return { ...Object.fromEntries(Object.entries(trail).filter(([index]) => Number(index) < at)), [at]: path };
}

/** The number bb's router keeps with an entry of the history; null on one it did not make. */
export function entryOf(state: unknown): number | null {
  const at = (state as { idx?: unknown } | null)?.idx;
  return typeof at === "number" ? at : null;
}

/** One visit to a task's page: from the press that opened it until another press opens a page of a task. */
export interface Visit {
  id: string;
  threadId: string;
  /** The router's name of the entry the visit stands on, and the entry's number. */
  key: string | null;
  at: number | null;
  /** Whether that entry shows the task's own page, and none of its parts. */
  bare: boolean;
}

/**
 * The visit an entry of a task's page belongs to. `kept`: the visit the entry holds, as the user came back to it or
 * reloaded it. A press on the task leads to its own page on a later entry, also from its open page or one of its parts.
 * The parts of the page stay in the visit they were opened in, and so does what takes the place of an entry: the way back
 * out of a part, or bb, which writes the address anew once the user turns to the page's pane.
 */
export function visitAt(last: Visit | null, here: Omit<Visit, "id">, kept: string | null): Visit {
  const stays = last?.threadId === here.threadId && (!here.bare || (here.at ?? 0) <= (last.at ?? 0));
  return { ...here, id: kept ?? (stays ? last.id : `${here.key ?? ""}@${here.at ?? ""}`) };
}

export const PlaceKind = { panel: "panel", task: "task", thread: "thread", other: "other" } as const;
/** What an address shows: a panel of visor's by its path, a task or a thread of bb's by its id, or another page of bb's. */
export type Place = { kind: "panel"; panel: string } | { kind: "task" | "thread"; threadId: string } | { kind: "other" };

const THREAD = /\/threads\/([^/]+)/;

export function placeOf(path: string | undefined): Place {
  if (path?.startsWith(PLUGIN_PANELS)) {
    const [panel = "", ...rest] = path.slice(PLUGIN_PANELS.length).split("/");
    const threadId = panel === TASK_PAGE_PATH ? threadOfPage(rest.join("/")) : "";
    return threadId ? { kind: PlaceKind.task, threadId } : { kind: PlaceKind.panel, panel };
  }
  const threadId = path && THREAD.exec(path)?.[1];
  return threadId ? { kind: PlaceKind.thread, threadId } : { kind: PlaceKind.other };
}

const isTask = (place: Place, threadId: string): boolean => place.kind === PlaceKind.task && place.threadId === threadId;
const isSame = (one: Place, other: Place): boolean => JSON.stringify(one) === JSON.stringify(other);

/** How many entries back `path` stands, through pages of the same panel, or of the same task, alone; null when it does not. */
export function stepsTo(trail: Trail, at: number | null, path: string): number | null {
  if (at === null) return null;
  const wanted = placeOf(path);
  for (let by = 1; by <= at; by += 1) {
    const page = trail[at - by];
    if (page === path) return by;
    if (!isSame(placeOf(page), wanted)) return null;
  }
  return null;
}

/** The last page the user had open that is not this task's, nor bb's own view of its thread, and how many entries back it stands; null when there is none. */
function outOf(trail: Trail, at: number | null, threadId: string): { by: number; place: Place } | null {
  for (let by = 1; by <= (at ?? 0); by += 1) {
    const place = placeOf(trail[at! - by]);
    if (!("threadId" in place && place.threadId === threadId)) return { by, place };
  }
  return null;
}

/** The subPath of the sheet of this task the user was last on, a stage's or a small row's own: its other parts were opened over it. */
function sheetUnder(trail: Trail, at: number | null, threadId: string): string {
  for (let by = 1; by <= (at ?? 0) && isTask(placeOf(trail[at! - by]), threadId); by += 1) {
    const subPath = trail[at! - by]!.slice(`${PLUGIN_PANELS}${TASK_PAGE_PATH}/`.length);
    const row = rowOfPage(subPath);
    if (row !== null) return rowPath(threadId, row);
    if (partOfPage(subPath) === null) break;
  }
  return pagePath(threadId);
}

/** What a phone's page of a task shows, from its address. */
export interface Shown {
  threadId: string;
  part: PagePart | null;
  file: ChangeFile | null;
  /** The small row whose own sheet shows. */
  row: string | null;
}

export const WayTo = { out: "out", task: "task", stage: "stage", change: "change" } as const;
/**
 * Where the row at the top of a task's page leads: out of the task, to its own sheet, to the stage a small row's sheet
 * was opened from, or to the list of the change. `path`: the subPath to open where the history does not hold it.
 */
export type Way =
  | { to: "out"; by: number | null; place: Place }
  | { to: "task"; path: string }
  | { to: "stage"; path: string }
  | { to: "change"; path: string };

/** `lead`: the task that leads the swarm this one is a part of. `home`: the panel over every task. */
export function wayOf(trail: Trail, at: number | null, { threadId, part, file, row }: Shown, lead: string | null, home: string): Way {
  if (file) return { to: WayTo.change, path: changePath(threadId) };
  if (row !== null) return { to: WayTo.stage, path: pagePath(threadId) };
  const out = outOf(trail, at, threadId);
  if (part === null) return out ? { to: WayTo.out, ...out } : { to: WayTo.out, by: null, place: lead ? { kind: PlaceKind.task, threadId: lead } : { kind: PlaceKind.panel, panel: home } };
  // The chat or the change opened from another page goes back there, and not to a sheet the user never saw.
  return out?.by === 1 ? { to: WayTo.out, ...out } : { to: WayTo.task, path: sheetUnder(trail, at, threadId) };
}
