// The user's two attention switches: Automatic, which lets the chief take every decision a revert undoes in their
// place, and the bell, which says whether bb notifies them at all. They show on the right of a task page's title bar,
// and as header actions of the chief's thread.
import { useEffect, useSyncExternalStore } from "react";
import {
  experimental_showErrorToast as showErrorToast,
  useBbNavigate,
  useRpc,
  type PluginNavPanelProps,
  type PluginRpcClient,
  type PluginThreadActionRegistration,
} from "@get-bb/plugin-sdk/app";
import { useIsCompactViewport } from "@/components/ui/hooks/use-compact-viewport";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import type { ChiefState } from "../model";
import { PagePart, pagePath, partOfPage, TASK_PAGE_PATH, threadOfPage } from "../read/page";
import { automaticItemOf, bellItemOf } from "../read/switches";
import type { rpcContract } from "../server";
import { useChief } from "./chief";
import { useRead } from "./data";
import { TaskMenuPress } from "./TaskMenu";
import { Button, Failed, QuietIcon, sheetInk, sheetType, space, SwitchWord, useAct } from "./ui";

/**
 * The bell's state read last, by a press or by a look back at the window (bb's settings or another device may switch
 * it), shared by every place that draws the bell so a press in one shows in all.
 */
let lastKnown: boolean | null = null;
const knownListeners = new Set<() => void>();
function onKnown(listener: () => void): () => void {
  knownListeners.add(listener);
  return () => knownListeners.delete(listener);
}
function setKnown(on: boolean): void {
  lastKnown = on;
  for (const listener of knownListeners) listener();
}

/**
 * Whether bb notifies the user at all, on phone, desktop and web together, and the switch that flips it. on is null
 * until the state is read.
 */
function useBell() {
  const rpc = useRpc<typeof rpcContract>();
  const read = useRead(() => rpc.call("notifications_get", null), [rpc]);
  const known = useSyncExternalStore(onKnown, () => lastKnown);
  useEffect(() => {
    const look = () => {
      if (document.visibilityState === "visible") rpc.call("notifications_get", null).then(({ on }) => setKnown(on), () => undefined);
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
    /** Flips the channels and keeps what bb answers; rejects when the switch fails. */
    turn: async () => setKnown((await rpc.call("notifications_set", { on: !on })).on),
  };
}

/**
 * Runs a switch's press. A failure shows as bb's error toast, which a phone shows as text: the title bar has no room
 * for a reason, and bb only logs a header action's failure.
 */
async function switched(what: string, task: () => Promise<unknown>): Promise<void> {
  try {
    await task();
  } catch (error) {
    showErrorToast({ error, fallbackMessage: `${what} did not switch.` });
  }
}

/** Who decides, as a switch that says it in words, and the bell: the end of a page's title bar at a desk. */
export function AttentionSwitches() {
  const rpc = useRpc<typeof rpcContract>();
  const chief = useChief();
  // oxlint-disable-next-line design-system/act-says-failure -- bb's toast says it (switched)
  const automaticPress = useAct();
  // oxlint-disable-next-line design-system/act-says-failure -- bb's toast says it (switched)
  const bellPress = useAct();
  const bell = useBell();
  return (
    <span className={cn("flex min-w-0 shrink-0 items-center", space.gap[3], sheetType.small, sheetInk[2])}>
      {chief === null ? null : (
        <SwitchWord
          on={chief.automatic}
          title={chief.automatic ? "The chief takes every decision a revert undoes. Press to decide everything yourself" : "Every decision waits for you. Press to let the chief take those a revert undoes"}
          disabled={automaticPress.pending}
          onClick={() => automaticPress.run(() => switched("Who decides", () => rpc.call("chief_automatic", { on: !chief.automatic })))}
        >
          {chief.automatic ? "The chief decides some things for you" : "You decide everything"}
        </SwitchWord>
      )}
      {bell.on === null ? (
        <Failed reason={bell.readFailed} className="min-w-0 max-w-48 truncate" />
      ) : (
        <QuietIcon
          aria-label={bell.on ? "Notifications on" : "Notifications off"}
          title={bell.on ? "Notifications on: a press turns phone, desktop and web off" : "Notifications off: a press turns phone, desktop and web on"}
          disabled={bellPress.pending}
          onClick={() => bellPress.run(() => switched("Notifications", bell.turn))}
        >
          <Icon name={bell.on ? "push-notifications/ringing" : "push-notifications/off"} aria-hidden="true" className="size-4" />
          {bell.on ? null : "Off"}
        </QuietIcon>
      )}
    </span>
  );
}

/**
 * The end of a task page's title bar. On a phone the chat and the task's menu take the switches' place, and both stay in
 * the chief thread's header.
 */
export function TaskPageSwitches({ subPath }: PluginNavPanelProps) {
  const navigate = useBbNavigate();
  const compact = useIsCompactViewport();
  if (!compact) return <AttentionSwitches />;
  const inChat = partOfPage(subPath) === PagePart.chat;
  return (
    <span className="flex items-center">
      <Button
        kind="quiet"
      iconOnly
      aria-label="Chat"
      aria-pressed={inChat}
      onClick={() => navigate.toPluginPanel(TASK_PAGE_PATH, { subPath: pagePath(threadOfPage(subPath), inChat ? null : PagePart.chat) })}
    >
      <Icon name="MessageSquare" aria-hidden="true" className="size-5" />
    </Button>
    <TaskMenuPress threadId={threadOfPage(subPath)} />
    </span>
  );
}

/** The chief thread's header holds both switches: bb draws them as one split button, in registration order (app.tsx). */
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
  useData: () => ({ rpc: useRpc<typeof rpcContract>(), chief: useChief() }),
  item: ({ thread, data: { rpc, chief } }) => {
    const item = automaticItemOf(thread.id, chief);
    if (!item) return null;
    return { label: item.label, detail: item.detail, icon: "Bot", run: () => switched("Automatic", () => rpc.call("chief_automatic", { on: !item.on })) };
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
      run: () => switched("Notifications", bell.turn),
    };
  },
};
