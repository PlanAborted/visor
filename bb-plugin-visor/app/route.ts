// How the user goes from page to page, and what a page keeps for their return. Every way into a task lands on its page (read/page.ts): a sidebar row links to the page, and bb's thread view of
// a task sends itself on to the page (a link from the chief's pane, a notification, a thread mention), unless it opens
// at a message: the chat inside the page cannot open at one.
import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { useBbContext, useBbNavigate } from "@get-bb/plugin-sdk/app";
import type { Task } from "../model";
import { namesMessage, PLUGIN_PANELS, TASK_PAGE_PATH } from "../read/page";
import { entryOf, recorded, stepsTo, type Trail } from "../read/trail";

/**
 * Runs in every thread view, and sends a task's thread on to its page, in place of the thread view in the history so
 * Back does not return to it. A thread with no task, the chief (whose task is null here) and a view opened at a
 * message stay in the thread view.
 */
export function useOpenOnPage(threadId: string, task: Task | null | undefined): void {
  const navigate = useBbNavigate();
  const hasTask = Boolean(task);
  useEffect(() => {
    if (hasTask && !namesMessage(window.location.hash, window.history.state)) navigate.toPluginPanel(TASK_PAGE_PATH, { subPath: threadId, replace: true });
  }, [hasTask, threadId, navigate]);
}

const TRAIL_KEY = "visor:trail";
/** The pages this window showed (read/trail.ts): a reload keeps them, as the browser keeps its history. */
export const trailNow = (): Trail => JSON.parse(window.sessionStorage.getItem(TRAIL_KEY) ?? "{}") as Trail;
export const entryNow = (): number | null => entryOf(window.history.state);

/** Keeps each page the window shows, from an overlay that bb draws again on each change of page. */
export function KeepTrail(): null {
  useBbContext();
  useEffect(() => {
    const at = entryNow();
    if (at !== null) window.sessionStorage.setItem(TRAIL_KEY, JSON.stringify(recorded(trailNow(), at, decodeURIComponent(window.location.pathname))));
  });
  return null;
}

/**
 * The way back to a page that the user leaves another one for: it goes back to that page where the window came from it, over
 * pages of the same panel or task alone, and else takes the place of the page they leave, so the browser's own Back never
 * returns to what they shut.
 */
export function useWayBack(): (panel: string, subPath?: string) => void {
  const navigate = useBbNavigate();
  return (panel, subPath) => {
    const by = stepsTo(trailNow(), entryNow(), PLUGIN_PANELS + (subPath ? `${panel}/${subPath}` : panel));
    if (by) window.history.go(-by);
    else navigate.toPluginPanel(panel, { subPath, replace: true });
  };
}

/** Shuts what stands over a page once the browser goes to another one. */
export function useShutOnBack(shut: () => void): void {
  useEffect(() => {
    window.addEventListener("popstate", shut);
    return () => window.removeEventListener("popstate", shut);
  }, [shut]);
}

/** How long out of view ends a visit to a page, in ms: our choice (2026-12-28), longer than a meal and shorter than a night. */
const AWAY_MS = 2 * 60 * 60_000;
const returns = new Set<() => void>();
/** Whether the user came back after that long, and touched nothing yet. */
let justBack = false;

/**
 * Runs `back` once the user comes back to a window that was out of view for hours, if `when` holds then, or as soon as it
 * holds before they touch anything: what the window holds is old until its reads land.
 */
export function useReturn(back: () => void, when = true): void {
  const last = useRef({ back, when });
  useEffect(() => {
    last.current = { back, when };
  });
  useEffect(() => {
    const run = () => {
      if (last.current.when) last.current.back();
    };
    returns.add(run);
    return () => void returns.delete(run);
  }, []);
  useEffect(() => {
    if (when && justBack) last.current.back();
  }, [when]);
}

/** How far each box of a page was scrolled, by its way down from the page's root, and what the page showed then. */
interface Place {
  shows: string;
  tops: Map<string, number>;
}
/** Kept while the window lives, until the user is away for hours: the page is then a new visit's. */
const places = new Map<string, Place>();

// The window hears it whatever page it shows, as the page the user opens next is a new visit's too.
if (typeof document !== "undefined") {
  let hiddenAt = document.visibilityState === "hidden" ? Date.now() : null;
  document.addEventListener("visibilitychange", () => {
    const left = hiddenAt;
    hiddenAt = document.visibilityState === "hidden" ? Date.now() : null;
    if (left === null || hiddenAt !== null || Date.now() - left <= AWAY_MS) return;
    justBack = true;
    places.clear();
    for (const run of returns) run();
  });
  for (const touch of ["pointerdown", "keydown"]) document.addEventListener(touch, () => (justBack = false), true);
}
/** How long a page may take to be as long as it was, in ms. Past it the user reads from where they are. */
const GROWS_WITHIN_MS = 2000;

const wayTo = (root: Element, box: Element): string => {
  const steps: number[] = [];
  for (let each = box; each !== root; each = each.parentElement!) steps.unshift([...each.parentElement!.children].indexOf(each));
  return steps.join(" ");
};
const boxAt = (root: Element, way: string): Element | undefined => (way === "" ? root : way.split(" ").reduce<Element | undefined>((each, step) => each?.children[Number(step)], root));

const MOVES = ["pointerdown", "wheel", "keydown"] as const;

/**
 * Keeps where the user stood in a page, `name`, and puts them back there once it opens again showing the same, `shows`.
 * A box that stood there before the page took that name stays where it is. What a page draws late is waited for, until
 * the user moves. Null keeps nothing, and `puts` false only keeps.
 */
export function useKeptPlace(name: string | null, shows = "", puts = true): RefObject<HTMLDivElement | null> {
  const page = useRef<HTMLDivElement>(null);
  const now = useRef({ shows, puts });
  useLayoutEffect(() => {
    now.current = { shows, puts };
  }, [shows, puts]);
  const drawn = useRef<MutationObserver | null>(null);
  useLayoutEffect(() => () => drawn.current?.disconnect(), []);
  useLayoutEffect(() => {
    const root = page.current;
    if (!root) return;
    const comes = (records: MutationRecord[]) => records.flatMap((record) => [...record.addedNodes]);
    // What the page drew with this name is still in the observer, as it is told only after this effect.
    const came = drawn.current ? comes(drawn.current.takeRecords()) : null;
    drawn.current?.disconnect();
    const kept = name === null || !now.current.puts ? undefined : places.get(name);
    const due = new Map(kept?.shows === now.current.shows ? kept.tops : []);
    const put = () => {
      for (const [way, top] of due) {
        const box = boxAt(root, way);
        if (!box || (came && !came.some((node) => node.contains(box))) || box.scrollHeight - box.clientHeight < top) continue;
        box.scrollTop = top;
        due.delete(way);
      }
    };
    const stop = () => due.clear();
    drawn.current = new MutationObserver((records) => {
      if (due.size === 0) return;
      came?.push(...comes(records));
      put();
    });
    drawn.current.observe(root, { childList: true, subtree: true });
    if (name === null) return;
    const late = setTimeout(stop, GROWS_WITHIN_MS);
    for (const move of MOVES) root.addEventListener(move, stop, { capture: true, passive: true });
    const keep = ({ target }: Event) => {
      if (!(target instanceof Element)) return;
      const place = places.get(name);
      const tops = place?.shows === now.current.shows ? place.tops : new Map<string, number>();
      places.set(name, { shows: now.current.shows, tops: tops.set(wayTo(root, target), target.scrollTop) });
    };
    root.addEventListener("scroll", keep, true);
    put();
    return () => {
      stop();
      clearTimeout(late);
      for (const move of MOVES) root.removeEventListener(move, stop, true);
      root.removeEventListener("scroll", keep, true);
    };
  }, [name]);
  return page;
}
