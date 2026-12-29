// The line at the end of a chat: what Claude thinks while its turn runs, or what it waits for, with a clock. It stands in
// the place of bb's "Working..." in bb's own thread view and on a task's page alike.
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { TurnState } from "../model";
import { chatAsksOf } from "../read/beside";
import { countedNow, liveLineOf } from "../read/now";
import { clockedFor, clockStep, lastedFor } from "../read/time";
import { useChief, useRowSaid } from "./chief";
import { useClock, useMove, useNow, useTask, useThreadState } from "./data";
import { Mark, sheetInk, sheetType, space } from "./ui";

// No slot of bb's reaches its own sign or rows (experimental_timelineRenderer draws the body of a plugin's own rows alone), so this
// file and QuietChat.tsx rest on bb's markup, which the walk of a chat proves (ui-gallery/walk/task.mjs).
const LIST = '[data-timeline-row-list="top-level"]';
/** bb's "Working...", which it keeps beside the list, shut, while no turn runs. */
const WORKING = '[data-motion="shine"]';
const LINE = "data-visor-live";
/** How far above the list bb keeps that sign: 3 in bb 0.52.1. Past it, bb moved it and its own sign stays. */
const CLIMB = 5;

/** Hides bb's sign where the line stands: a line that has nothing to say leaves it. */
export const LIVE_LINE_CSS = `:has(> [${LINE}] > *) > :not(:has(${LIST})):has(${WORKING}) { display: none !important; }`;

/** The element that holds both the list and bb's sign, or null where bb draws none. */
function placeOf(list: Element): Element | null {
  let holds = list.parentElement;
  for (let up = 0; holds && up < CLIMB; up += 1, holds = holds.parentElement) {
    if ([...holds.children].some((child) => !child.contains(list) && child.querySelector(WORKING))) return holds;
  }
  return null;
}

interface Chat {
  threadId: string;
  host: Element;
}

/** Each chat on the page, with a place for its line as the last thing bb draws there. bb names the thread in each row's id. */
function chatsOf(): Chat[] {
  return [...document.querySelectorAll(LIST)].flatMap((list) => {
    const threadId = /^thr_\w+/.exec(list.querySelector("[data-timeline-row-id]")?.getAttribute("data-timeline-row-id") ?? "")?.[0];
    const place = threadId ? placeOf(list) : null;
    if (!threadId || !place) return [];
    let host = place.querySelector(`:scope > [${LINE}]`);
    if (!host) {
      host = document.createElement("div");
      host.setAttribute(LINE, "");
      // bb holds a plugin's styles to its own regions, and its thread view is none.
      host.setAttribute("data-bb-plugin", "visor");
      place.append(host);
    }
    return [{ threadId, host }];
  });
}

const same = (before: readonly Chat[], now: readonly Chat[]) => before.length === now.length && before.every((chat, index) => chat.host === now[index]!.host && chat.threadId === now[index]!.threadId);

/** The chats the page shows now, looked for again at most once a frame as bb changes the page. */
function useChats(): Chat[] {
  const [chats, setChats] = useState<Chat[]>([]);
  useEffect(() => {
    let asked = 0;
    const look = () => {
      asked = 0;
      const now = chatsOf();
      setChats((before) => (same(before, now) ? before : now));
    };
    const watch = new MutationObserver(() => (asked ||= requestAnimationFrame(look)));
    watch.observe(document.body, { childList: true, subtree: true });
    look();
    return () => {
      watch.disconnect();
      cancelAnimationFrame(asked);
      for (const host of document.querySelectorAll(`[${LINE}]`)) host.remove();
    };
  }, []);
  return chats;
}

function LiveLine({ threadId }: { threadId: string }) {
  const { now: read, failed } = useNow(threadId, true);
  const { background, pending } = useThreadState(threadId);
  const task = useTask(threadId);
  const move = useMove(threadId, task);
  const said = useRowSaid(threadId, task);
  const chief = useChief();
  const at = useClock(clockStep(true));
  const now = useMemo(() => read && countedNow(read, background === true), [read, background]);
  // After a failed read its last words are old: bb's own sign stands instead.
  if (!now || failed) return null;
  const asks = chatAsksOf(threadId, move, said?.say ?? null, chief);
  const line = liveLineOf(now, asks && { ...asks, card: pending }, at);
  if (!line) return null;
  const time = line.since === null ? null : (line.waits ? lastedFor : clockedFor)(at - line.since);
  return (
    <div className={cn("flex", space.gap[2], space.py[2])}>
      <Mark name={line.waits ? "waits" : "thinks"} />
      {/* A turn that runs keeps the room of the longest line, so the next takes its place and nothing moves. */}
      <div className={cn("min-w-0", now.turn === TurnState.running && "min-h-[4lh]", sheetType.aside, sheetInk[2])}>
        <div className="line-clamp-3">{line.text}</div>
        <div className={cn("tabular-nums", sheetType.small)}>{[time, line.notYours ? "nothing for you to do" : null].filter(Boolean).join(", ")}</div>
      </div>
    </div>
  );
}

export function LiveLines() {
  return useChats().map(({ threadId, host }) => createPortal(<LiveLine threadId={threadId} />, host, threadId));
}
