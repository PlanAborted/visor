// The user's two attention switches: Automatic, which lets the chief take every decision a revert undoes in their
// place, and the bell, which says whether bb notifies them at all. They show on the right of a task page's title bar,
// and as header actions of the chief's thread.
import { useEffect, useSyncExternalStore } from "react";
import {
  experimental_showErrorToast as showErrorToast,
  useRpc,
  type PluginRpcClient,
  type PluginThreadActionRegistration,
} from "@get-bb/plugin-sdk/app";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import type { ChiefState } from "../model";
import { automaticItemOf, bellItemOf } from "../read/switches";
import type { rpcContract } from "../server";
import { useChief } from "./chief";
import { useRead } from "./data";
import { Button, edge, Failed, fill, radius, space, tone, type, useAct } from "./ui";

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

/** The two switches on the right of a task page's title bar. */
export function ChiefSwitches() {
  const rpc = useRpc<typeof rpcContract>();
  const chief = useChief();
  const automaticPress = useAct();
  const bellPress = useAct();
  const bell = useBell();
  return (
    <span className={cn("flex min-w-0 shrink-0 items-center", space.gap[1])}>
      {chief === null ? null : (
        <Button
          kind="quiet"
          aria-pressed={chief.automatic}
          aria-label="Automatic"
          title={chief.automatic ? "Automatic on: the chief takes every decision a revert undoes" : "Automatic off: every decision waits for you"}
          aria-disabled={automaticPress.pending}
          className={cn("shrink-0 font-normal", space.gap[1], space.px[2], type.label, automaticPress.pending && "opacity-50")}
          onClick={() => automaticPress.run(() => switched("Automatic", () => rpc.call("chief_automatic", { on: !chief.automatic })))}
        >
          <span className={cn("size-1.5", radius.dot, chief.automatic ? fill.ink : cn("border", edge.strong))} />
          {/* On a phone the word gives way to the robot of the chief thread's header, so the task's name keeps its room. */}
          <Icon name="Bot" aria-hidden="true" className="size-3.5 md:hidden" />
          <span className="max-md:hidden">Automatic</span>
        </Button>
      )}
      {bell.on === null ? (
        <Failed reason={bell.readFailed} className="min-w-0 max-w-48 truncate" />
      ) : (
        <Button
          kind="quiet"
          iconOnly
          aria-label={bell.on ? "Notifications on" : "Notifications off"}
          title={bell.on ? "Notifications on: a press turns phone, desktop and web off" : "Notifications off: a press turns phone, desktop and web on"}
          aria-disabled={bellPress.pending}
          className={cn(!bell.on && tone.warn, bellPress.pending && "opacity-50")}
          onClick={() => bellPress.run(() => switched("Notifications", bell.turn))}
        >
          <Icon name={bell.on ? "push-notifications/ringing" : "push-notifications/off"} aria-hidden="true" className="size-3.5" />
        </Button>
      )}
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
