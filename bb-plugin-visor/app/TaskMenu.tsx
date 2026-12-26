// What the user can do with a task that is no answer to an ask: mark it urgent, leave it for later, pause Claude, end
// it. One menu behind a press of three dots: under the facts at a desk, and over the page from its foot on a phone,
// where the press stands in bb's title bar (ChiefSwitches.tsx).
import { useCallback, useState, useSyncExternalStore } from "react";
import { experimental_useSidebarThreads as useSidebarThreads, useRpc } from "@get-bb/plugin-sdk/app";
import { PRIORITY, type Task } from "../model";
import { HoldPress, holdPressOf, isDeferredHold } from "../read/move";
import { titleKeysOf } from "../read/tickets";
import type { rpcContract } from "../server";
import { useDeferrals, useMinute, useRanks, useSay, useTask, useTaskClosed } from "./data";
import { laterChoices } from "./defer-dates";
import { usePicking } from "./deferrals";
import { CloseNotice, useClose } from "./TaskClose";
import { GO_ON } from "./TaskMove";
import { Failed, MenuPress, MenuSheet, PartMenu, PartMenuPress, useAct } from "./ui";

/** The thread whose menu is open over the page on a phone, or null: the press in bb's title bar opens it, the overlay draws it. */
let opened: string | null = null;
const listeners = new Set<() => void>();
function setOpened(threadId: string | null): void {
  opened = threadId;
  for (const listener of listeners) listener();
}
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
  const { deferrals } = useDeferrals();
  const until = deferrals?.[threadId]?.until ?? 0;
  const onWord = isDeferredHold(task.hold);
  const bringBack = () => {
    // A task saved for later never ran: its own ask starts it, with no word to go on.
    if (task.hold?.saved) return rpc.call("task_take_up", { threadId });
    return onWord ? say(GO_ON) : rpc.call("defer_clear", { threadId });
  };
  return { aside: until > now || onWord, until, onWord, bringBack };
}

/** When a task set aside comes back. */
function LaterMenu({ threadId, shut }: { threadId: string; shut: () => void }) {
  const rpc = useRpc<typeof rpcContract>();
  const [, pickDay] = usePicking();
  const press = useAct();
  const [choices] = useState(() => laterChoices(new Date()));
  const later = (act: () => Promise<unknown>) => press.run(() => act().then(shut));
  return (
    <PartMenu label="Bring it back" shut={shut}>
      {choices.map(({ label, until }) => (
        <PartMenuPress key={label} disabled={press.pending} onClick={() => later(() => rpc.call("defer_set", { threadId, until }))}>{label}</PartMenuPress>
      ))}
      <PartMenuPress disabled={press.pending} onClick={() => { shut(); pickDay(threadId); }}>On a day I pick</PartMenuPress>
      <PartMenuPress disabled={press.pending} onClick={() => later(() => rpc.call("task_defer", { threadId }))}>When I say so</PartMenuPress>
      <PartMenuPress onClick={shut}>Never mind</PartMenuPress>
      <Failed reason={press.error} />
    </PartMenu>
  );
}

export function TaskMenu({ threadId, task, label, shut }: { threadId: string; task: Task; label: string; shut: () => void }) {
  const rpc = useRpc<typeof rpcContract>();
  const say = useSay(threadId);
  const { ranks } = useRanks();
  const { aside, bringBack } = useSetAside(threadId, task);
  const [choosing, setChoosing] = useState(false);
  const press = useAct();
  const close = useClose(threadId);
  if (choosing) return <LaterMenu threadId={threadId} shut={shut} />;
  const take = (act: () => Promise<unknown>) => press.run(() => act().then(shut));
  const level = ranks?.get(threadId)?.level;
  const urgent = level === PRIORITY.urgent;
  const hold = holdPressOf(task, false, false);
  return (
    <PartMenu label={label} shut={shut}>
      {level === undefined ? null : (
        <PartMenuPress disabled={press.pending} onClick={() => take(() => rpc.call("priority_set", { threadId, level: urgent ? PRIORITY.normal : PRIORITY.urgent }))}>
          {urgent ? "Not urgent any more" : "Mark urgent"}
        </PartMenuPress>
      )}
      {aside ? (
        <PartMenuPress disabled={press.pending} onClick={() => take(bringBack)}>Bring it back</PartMenuPress>
      ) : (
        <PartMenuPress disabled={press.pending} onClick={() => setChoosing(true)}>For later</PartMenuPress>
      )}
      {hold === null ? null : (
        <PartMenuPress disabled={press.pending} onClick={() => take(() => (hold === HoldPress.resume ? say(GO_ON) : rpc.call("task_hold", { threadId })))}>
          {hold === HoldPress.resume ? "Let Claude go on" : "Pause Claude"}
        </PartMenuPress>
      )}
      <PartMenuPress disabled={press.pending || close.busy} onClick={close.press}>{close.label}</PartMenuPress>
      <CloseNotice left={close.left} error={close.error} />
      <Failed reason={press.error} />
    </PartMenu>
  );
}

/** The name a menu goes by, on its press and over its rows. */
export const TASK_MENU = "What you can do with this task";

/** The press in a phone's title bar. */
export function TaskMenuPress({ threadId }: { threadId: string }) {
  const task = useTask(threadId);
  const closed = useTaskClosed(threadId);
  const [open, setOpen] = useOpenedMenu();
  if (!task || closed) return null;
  return <MenuPress label={TASK_MENU} open={open === threadId} onClick={() => setOpen(open === threadId ? null : threadId)} />;
}

/** The menu over the page on a phone, at its foot. */
export function TaskMenuOverlay() {
  const [threadId, setOpen] = useOpenedMenu();
  const shut = useCallback(() => setOpen(null), [setOpen]);
  return threadId === null ? null : <OpenedMenu key={threadId} threadId={threadId} shut={shut} />;
}

function OpenedMenu({ threadId, shut }: { threadId: string; shut: () => void }) {
  const task = useTask(threadId);
  const { threads } = useSidebarThreads();
  const title = threads.find((each) => each.id === threadId)?.displayTitle;
  return task ? <MenuSheet shut={shut}><TaskMenu threadId={threadId} task={task} label={(title && titleKeysOf(title, task.keys).rest) || TASK_MENU} shut={shut} /></MenuSheet> : null;
}
