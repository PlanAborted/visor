// The user's switches: Automatic, which lets the chief take every decision a revert undoes in their place, the bell,
// which says whether bb notifies them at all, and whether a chat keeps its tool calls shown. They show on the right of a task page's title bar,
// and as header actions of the chief's thread.
import { useEffect, useMemo, useSyncExternalStore } from "react";
import {
  useBbNavigate,
  useRpc,
  type PluginNavPanelProps,
  type PluginRpcClient,
  type PluginThreadActionRegistration,
} from "@get-bb/plugin-sdk/app";
import { useIsCompactViewport } from "@/components/ui/hooks/use-compact-viewport";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import { ask } from "./ask";
import type { ChiefState } from "../model";
import { PagePart, pagePath, partOfPage, TASK_PAGE_PATH, threadOfPage } from "../read/page";
import { automaticItemOf, bellItemOf, toolCallsItemOf } from "../read/switches";
import type { rpcContract } from "../server";
import { createBell } from "./bell";
import { chiefReadSince, useChief } from "./chief";
import { useRead } from "./data";
import { shownAtOnce } from "./put-offs";
import { TaskMenuPress } from "./TaskMenu";
import { useToolCalls } from "./tool-calls";
import { Button, Failed, QuietIcon, sheetInk, sheetType, space, SwitchWord, useAct } from "./ui";

const windowBell = createBell();

/**
 * Whether bb notifies the user at all, on phone, desktop and web together, and the switch that flips it. on is null
 * until the state is read.
 */
function useBell() {
  const rpc = useRpc<typeof rpcContract>();
  const read = useRead((signal) => ask("notifications_get", null, signal), []);
  const known = useSyncExternalStore(windowBell.subscribe, windowBell.get);
  useEffect(() => {
    const look = () => {
      if (document.visibilityState === "visible") windowBell.look(async () => (await rpc.call("notifications_get", null)).on).catch(() => undefined);
    };
    window.addEventListener("focus", look);
    document.addEventListener("visibilitychange", look);
    return () => {
      window.removeEventListener("focus", look);
      document.removeEventListener("visibilitychange", look);
    };
  }, [rpc]);
  const on = known ?? (read.at === "ready" ? read.data.on : null);
  return {
    on,
    readFailed: read.at === "failed" ? `Notifications not read: ${read.why}` : null,
    /** Flips the channels, in every place that draws the bell at once, and keeps what bb answers. */
    turn: () => {
      const next = !(on ?? false);
      const { ends, takeBack } = windowBell.turn(next, async () => (await rpc.call("notifications_set", { on: next })).on);
      return shownAtOnce("Notifications did not switch", takeBack, () => ends);
    },
  };
}

/** Who a press just asked to decide, shown in every place at once until a read that began after it ended. */
interface Turned {
  on: boolean;
}
let turned: Turned | null = null;
const turnedListeners = new Set<() => void>();
function setTurned(next: Turned | null): void {
  turned = next;
  for (const listener of turnedListeners) listener();
}
const onTurned = (listener: () => void) => {
  turnedListeners.add(listener);
  return () => turnedListeners.delete(listener);
};

async function turnAutomatic(rpc: PluginRpcClient<typeof rpcContract>, on: boolean): Promise<void> {
  const mine: Turned = { on };
  setTurned(mine);
  // A later press stands: this one's end leaves it alone.
  const end = () => turned === mine && setTurned(null);
  await shownAtOnce("Who decides did not switch", end, () => rpc.call("chief_automatic", { on }));
  void chiefReadSince(rpc).then(end);
}

/** The chief as the user's last press left who decides. */
export function useShownChief(): ChiefState | null {
  const chief = useChief();
  const wanted = useSyncExternalStore(onTurned, () => turned);
  return useMemo(() => (chief && wanted ? { ...chief, automatic: wanted.on } : chief), [chief, wanted]);
}

/** Who decides, and the press that turns it. */
export function useAutomatic(automatic: boolean) {
  const rpc = useRpc<typeof rpcContract>();
  // oxlint-disable-next-line design-system/act-says-failure -- bb's toast says it (shownAtOnce)
  const press = useAct();
  return { on: automatic, pending: press.pending, turn: () => press.run(() => turnAutomatic(rpc, !automatic)) };
}

/** Who decides, as a switch that says it in words, the tool calls and the bell: the end of a page's title bar at a desk. */
export function AttentionSwitches() {
  const chief = useShownChief();
  const automatic = useAutomatic(chief?.automatic ?? false);
  // oxlint-disable-next-line design-system/act-says-failure -- bb's toast says it (shownAtOnce)
  const bellPress = useAct();
  const bell = useBell();
  // oxlint-disable-next-line design-system/act-says-failure -- bb's toast says it (shownAtOnce)
  const callsPress = useAct();
  const calls = useToolCalls();
  return (
    <span className={cn("flex min-w-0 shrink-0 items-center", space.gap[3], sheetType.small, sheetInk[2])}>
      {chief === null ? null : (
        <SwitchWord
          on={automatic.on}
          title={automatic.on ? "The chief takes every decision a revert undoes. Press to decide everything yourself" : "Every decision waits for you. Press to let the chief take those a revert undoes"}
          disabled={automatic.pending}
          onClick={automatic.turn}
        >
          {automatic.on ? "The chief decides some things for you" : "You decide everything"}
        </SwitchWord>
      )}
      <QuietIcon
        aria-label={calls.shown ? "Tool calls shown" : "Tool calls folded"}
        title={calls.shown ? "Every chat shows its tool calls: a press folds them" : "Every chat folds its tool calls: a press keeps them shown"}
        disabled={callsPress.pending}
        onClick={() => callsPress.run(calls.turn)}
      >
        <Icon name={calls.shown ? "Eye" : "EyeOff"} aria-hidden="true" className="size-4" />
      </QuietIcon>
      {bell.on === null ? (
        <Failed reason={bell.readFailed} className="min-w-0 max-w-48 truncate" />
      ) : (
        <QuietIcon
          aria-label={bell.on ? "Notifications on" : "Notifications off"}
          title={bell.on ? "Notifications on: a press turns phone, desktop and web off" : "Notifications off: a press turns phone, desktop and web on"}
          disabled={bellPress.pending}
          onClick={() => bellPress.run(bell.turn)}
        >
          <Icon name={bell.on ? "push-notifications/ringing" : "push-notifications/off"} aria-hidden="true" className="size-4" />
          {bell.on ? null : "Off"}
        </QuietIcon>
      )}
    </span>
  );
}

/**
 * The end of a task page's title bar. On a phone the chat and the task's menu take the switches' place, and they stay in
 * the chief thread's header.
 */
export function TaskPageSwitches({ subPath }: PluginNavPanelProps) {
  const navigate = useBbNavigate();
  const compact = useIsCompactViewport();
  if (!compact) return <AttentionSwitches />;
  const threadId = threadOfPage(subPath);
  // The row at the top of the page leads out of the chat (TaskWay.tsx).
  const inChat = partOfPage(subPath) === PagePart.chat;
  return (
    <span className="flex items-center">
      {inChat ? null : (
        <Button kind="quiet" iconOnly aria-label="Chat" onClick={() => navigate.toPluginPanel(TASK_PAGE_PATH, { subPath: pagePath(threadId, PagePart.chat) })}>
          <Icon name="MessageSquare" aria-hidden="true" className="size-5" />
        </Button>
      )}
      <TaskMenuPress threadId={threadId} />
    </span>
  );
}

/** The chief thread's header holds every switch: bb draws them as one split button, in registration order (app.tsx). */
const HEADER_GROUP = "chief-switches";

interface AutomaticData {
  rpc: PluginRpcClient<typeof rpcContract>;
  chief: ChiefState | null;
}

export const automaticHeaderAction: PluginThreadActionRegistration<AutomaticData> = {
  id: "chief-automatic",
  title: "Automatic",
  icon: "Bot",
  group: HEADER_GROUP,
  placement: "header",
  useData: () => ({ rpc: useRpc<typeof rpcContract>(), chief: useShownChief() }),
  item: ({ thread, data: { rpc, chief } }) => {
    const item = automaticItemOf(thread.id, chief);
    if (!item) return null;
    return { label: item.label, detail: item.detail, icon: "Bot", run: () => turnAutomatic(rpc, !item.on) };
  },
};

interface BellData {
  chiefId: string | null;
  bell: ReturnType<typeof useBell>;
}

export const notificationsHeaderAction: PluginThreadActionRegistration<BellData> = {
  id: "chief-notifications",
  title: "Notifications",
  icon: "push-notifications/ringing",
  group: HEADER_GROUP,
  placement: "header",
  useData: () => ({ chiefId: useChief()?.threadId ?? null, bell: useBell() }),
  item: ({ thread, data: { chiefId, bell } }) => {
    const item = bellItemOf(thread.id, chiefId, bell);
    if (!item) return null;
    if (item.on === null) return { label: item.label, detail: item.detail, icon: "push-notifications/off", disabled: true, run: () => undefined };
    return {
      label: item.label,
      detail: item.detail,
      icon: item.on ? "push-notifications/ringing" : "push-notifications/off",
      run: bell.turn,
    };
  },
};

export const toolCallsHeaderAction: PluginThreadActionRegistration<{ chiefId: string | null; calls: ReturnType<typeof useToolCalls> }> = {
  id: "chief-tool-calls",
  title: "Tool calls",
  icon: "Eye",
  group: HEADER_GROUP,
  placement: "header",
  useData: () => ({ chiefId: useChief()?.threadId ?? null, calls: useToolCalls() }),
  item: ({ thread, data: { chiefId, calls } }) => {
    const item = toolCallsItemOf(thread.id, chiefId, calls.shown);
    return item && { label: item.label, detail: item.detail, icon: calls.shown ? "Eye" : "EyeOff", run: calls.turn };
  },
};
