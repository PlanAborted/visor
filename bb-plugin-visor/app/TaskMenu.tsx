// What the user can do with a task that is no answer to an ask: mark it urgent, leave it for later, pause Claude, end
// it. One menu behind a press of three dots: under the facts at a desk, and over the page from its foot on a phone,
// where the press stands in bb's title bar (ChiefSwitches.tsx).
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type MouseEvent } from "react";
import { experimental_useSidebarThreads as useSidebarThreads, useRpc } from "@get-bb/plugin-sdk/app";
import { PRIORITY, type Task } from "../model";
import { HoldPress, holdPressOf, isDeferredHold } from "../read/move";
import { titleKeysOf } from "../read/tickets";
import type { rpcContract } from "../server";
import { useMinute, useRanks, useSay, useTask, useTaskClosed } from "./data";
import { laterChoices, returnSaid } from "./defer-dates";
import { usePicking } from "./deferrals";
import { putOff, shownAtOnce, useShownDeferrals } from "./put-offs";
import { useShutOnBack } from "./route";
import { CloseNotice, useClose } from "./TaskClose";
import { GO_ON } from "./TaskMove";
import { motion } from "@/components/ui/motion";
import { cn } from "@/lib/utils";
import { Failed, frame, line, MenuPress, MenuSheet, PartMenu, PartMenuPress, radius, sheetInk, sheetType, space, useAct } from "./ui";

/** The thread whose menu is open over the page on a phone, or null: the press in bb's title bar opens it, the overlay draws it. */
let opened: string | null = null;
/** What an act of that menu did, said once it is gone: a phone's page and list can stay as they were. No menu is open while it stands, so the three dots open one at once. */
let done: string | null = null;
const listeners = new Set<() => void>();
function setMenu(threadId: string | null, said: string | null): void {
  opened = threadId;
  done = said;
  for (const listener of listeners) listener();
}
/** Takes the line back when what it said did not hold. */
export const unsay = (said: string): void => {
  if (done === said) setMenu(opened, null);
};
const setOpened = (threadId: string | null): void => setMenu(threadId, null);
/** Says near the foot of a phone's screen what an act on the task did, and shuts its menu, or none for null. Another task's menu that opened meanwhile stays. */
export const sayDone = (threadId: string | null, said: string): void => setMenu(opened === threadId ? null : opened, said);
export const putOffSaid = (until: number): string => `Put off until ${returnSaid(until, Date.now())}`;
/** How long that line stays, in ms: the four seconds Android gives its own short notes. */
const DONE_MS = 4000;
const listen = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export function useOpenedMenu(): [string | null, (threadId: string | null) => void] {
  return [useSyncExternalStore(listen, () => opened), setOpened];
}

/** Whether the user set the task aside: until a day, or until their word; and the press that brings it back. */
export function useSetAside(threadId: string, task: Task) {
  const rpc = useRpc<typeof rpcContract>();
  const say = useSay(threadId);
  const now = useMinute();
  const { deferrals } = useShownDeferrals();
  const until = deferrals?.[threadId]?.until ?? 0;
  const onWord = isDeferredHold(task.hold);
  // A word to Claude, or the start of a task saved for later, shows once it is sent. A date shows at once.
  const atOnce = !onWord && !task.hold?.saved;
  const bringBack = async (takeBack?: () => void): Promise<void> => {
    // A task saved for later never ran: its own ask starts it, with no word to go on.
    if (task.hold?.saved) await rpc.call("task_take_up", { threadId });
    else if (onWord) await say(GO_ON);
    else await putOff(rpc, threadId, null, takeBack);
  };
  return { aside: until > now || onWord, until, onWord, atOnce, bringBack };
}

/** `ended` takes what an act does, and shuts the menu: at the press, or once a message to Claude is sent. */
type Ended = (said: string) => void;

function LaterMenu({ threadId, shut, ended }: { threadId: string; shut: () => void; ended: Ended }) {
  const rpc = useRpc<typeof rpcContract>();
  const [, pickDay] = usePicking();
  const press = useAct();
  const [choices] = useState(() => laterChoices(new Date()));
  const later = (said: string, act: (takeBack: () => void) => Promise<unknown>) => press.run(() => (ended(said), act(() => unsay(said))));
  return (
    <PartMenu label="Bring it back" shut={shut}>
      {choices.map(({ label, until }) => (
        <PartMenuPress key={label} disabled={press.pending} onClick={() => later(putOffSaid(until), (takeBack) => putOff(rpc, threadId, until, takeBack))}>{label}</PartMenuPress>
      ))}
      <PartMenuPress disabled={press.pending} onClick={() => { shut(); pickDay(threadId); }}>On a day I pick</PartMenuPress>
      <PartMenuPress disabled={press.pending} onClick={() => later("Put off until you bring it back", (takeBack) => shownAtOnce("Not put off", takeBack, () => rpc.call("task_defer", { threadId })))}>When I say so</PartMenuPress>
      <PartMenuPress onClick={shut}>Never mind</PartMenuPress>
      <Failed reason={press.error} />
    </PartMenu>
  );
}

export function TaskMenu({ threadId, task, label, shut, ended = shut }: { threadId: string; task: Task; label: string; shut: () => void; ended?: Ended }) {
  const rpc = useRpc<typeof rpcContract>();
  const say = useSay(threadId);
  const { ranks } = useRanks();
  const { aside, atOnce, bringBack } = useSetAside(threadId, task);
  const [choosing, setChoosing] = useState(false);
  const press = useAct();
  const close = useClose(threadId);
  const closed = useTaskClosed(threadId);
  if (choosing) return <LaterMenu threadId={threadId} shut={shut} ended={ended} />;
  const send = (said: string, act: () => Promise<unknown>) => press.run(() => act().then(() => ended(said)));
  const take = (said: string, act: (takeBack: () => void) => Promise<unknown>) => press.run(() => (ended(said), act(() => unsay(said))));
  const level = ranks?.get(threadId)?.level;
  const urgent = level === PRIORITY.urgent;
  const hold = holdPressOf(task, false, false);
  return (
    <PartMenu label={label} shut={shut}>
      {level === undefined ? null : (
        <PartMenuPress disabled={press.pending} onClick={() => take(urgent ? "Not urgent any more" : "Marked urgent", (takeBack) => shownAtOnce("The priority did not change", takeBack, () => rpc.call("priority_set", { threadId, level: urgent ? PRIORITY.normal : PRIORITY.urgent })))}>
          {urgent ? "Not urgent any more" : "Mark urgent"}
        </PartMenuPress>
      )}
      {aside ? (
        <PartMenuPress disabled={press.pending} onClick={() => (atOnce ? take("It is back", bringBack) : send("It is back", bringBack))}>Bring it back</PartMenuPress>
      ) : (
        <PartMenuPress disabled={press.pending} onClick={() => setChoosing(true)}>For later</PartMenuPress>
      )}
      {hold === null ? null : (
        <PartMenuPress disabled={press.pending} onClick={() => (hold === HoldPress.resume ? send("Claude goes on", () => say(GO_ON)) : take("Claude is paused", (takeBack) => shownAtOnce("Claude is not paused", takeBack, () => rpc.call("task_hold", { threadId }))))}>
          {hold === HoldPress.resume ? "Let Claude go on" : "Pause Claude"}
        </PartMenuPress>
      )}
      <PartMenuPress disabled={press.pending || close.busy || closed} onClick={close.press}>{close.label}</PartMenuPress>
      <CloseNotice left={close.left} error={close.error} />
      <Failed reason={press.error} />
    </PartMenu>
  );
}

export const TASK_MENU = "What you can do with this task";

/** The press in a phone's title bar. */
export function TaskMenuPress({ threadId }: { threadId: string }) {
  const task = useTask(threadId);
  const closed = useTaskClosed(threadId);
  const [open, setOpen] = useOpenedMenu();
  // Its room stands before the task is read, so the press beside it stays where it is.
  if (task === undefined && !closed) return <span className="size-11" />;
  if (!task || closed) return null;
  return <MenuPress label={TASK_MENU} open={open === threadId} onClick={() => setOpen(open === threadId ? null : threadId)} />;
}

/** The menu over the page on a phone, at its foot. */
export function TaskMenuOverlay() {
  const [threadId, setOpen] = useOpenedMenu();
  const said = useSyncExternalStore(listen, () => done);
  const shut = useCallback(() => setOpen(null), [setOpen]);
  if (threadId !== null) return <OpenedMenu key={threadId} threadId={threadId} shut={shut} />;
  return said === null ? null : <DoneLine key={said} said={said} shut={shut} />;
}

/** It stands over the message box or the bar at the foot, and a tap on it reaches the page under it. */
function DoneLine({ said, shut }: { said: string; shut: () => void }) {
  useEffect(() => {
    const timer = setTimeout(shut, DONE_MS);
    return () => clearTimeout(timer);
  }, [shut]);
  return <p role="status" className={cn("pointer-events-none fixed inset-x-3 bottom-[calc(136px+env(safe-area-inset-bottom))] z-50", motion.rise, radius.box, line.all, space.px[4], space.py[3], frame.menu, frame.letters, sheetType.body, sheetInk[1])}>{said}</p>;
}

function OpenedMenu({ threadId, shut }: { threadId: string; shut: () => void }) {
  const task = useTask(threadId);
  const closed = useTaskClosed(threadId);
  const { threads } = useSidebarThreads();
  const title = threads.find((each) => each.id === threadId)?.displayTitle;
  const ended = useCallback((said: string) => sayDone(threadId, said), [threadId]);
  useShutOnBack(shut);
  // Its end is read from bb: the press that ends a task closes no menu.
  useEffect(() => {
    if (closed) ended("The task is ended");
  }, [closed, ended]);
  // A finger held on a row opens this menu under itself, and its release then clicks what it is on: only a press that
  // began on the menu counts. A key's click has no detail.
  const begun = useRef(false);
  const onClickCapture = (event: MouseEvent) => {
    if (begun.current || event.detail === 0) return;
    event.preventDefault();
    event.stopPropagation();
  };
  return task ? <div className="contents" onPointerDownCapture={() => (begun.current = true)} onClickCapture={onClickCapture}><MenuSheet shut={shut}><TaskMenu threadId={threadId} task={task} label={(title && titleKeysOf(title, task.keys).rest) || TASK_MENU} shut={shut} ended={ended} /></MenuSheet></div> : null;
}
