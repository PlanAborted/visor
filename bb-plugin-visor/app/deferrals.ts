// Defer and Undefer in every thread's menu, the sidebar row's right-click menu included: the user sets a thread aside
// until a date, and brings it back. The server keeps each deferral (domains/deferrals/).
import { useSyncExternalStore } from "react";
import {
  useRpc,
  type PluginRpcClient,
  type PluginThreadActionRegistration,
} from "@get-bb/plugin-sdk/app";
import type { Deferral } from "../model";
import type { rpcContract } from "../server";
import { CHOICES, type ChoiceId } from "./defer-dates";
import { useChief } from "./chief";
import { useDeferrals } from "./data";

type Deferrals = Record<string, Deferral>;
interface DeferData {
  rpc: PluginRpcClient<typeof rpcContract>;
  /** Null until the first read answers: no thread shows Defer or Undefer before it knows which. */
  deferrals: Deferrals | null;
  /** The chief's thread is never deferred: every task is its child. */
  chiefId: string | null;
}

/** The choice that asks for a date in a popup (DeferDialog) instead of setting one. */
const PICK = "pick";

/** The thread whose date the popup asks for, or null while it is closed: the menu opens it, the popup reads it. */
let picking: string | null = null;
const pickingListeners = new Set<() => void>();
function setPicking(threadId: string | null): void {
  picking = threadId;
  for (const listener of pickingListeners) listener();
}
export function usePicking(): [string | null, (threadId: string | null) => void] {
  const threadId = useSyncExternalStore(
    (listener) => {
      pickingListeners.add(listener);
      return () => pickingListeners.delete(listener);
    },
    () => picking,
  );
  return [threadId, setPicking];
}

export const untilText = (until: number) =>
  `Until ${new Date(until).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}`;

function useDeferData(): DeferData {
  return { rpc: useRpc<typeof rpcContract>(), deferrals: useDeferrals().deferrals, chiefId: useChief()?.threadId ?? null };
}

/**
 * The task section of bb's thread menu: Defer, Hold and the Priority levels, in registration order (app.tsx). bb sorts
 * groups by string and draws a separator between them, so this name places the section after bb's state group (Pin,
 * Notifications) and before its organize group (Rename).
 */
export const TASK_ACTION_GROUP = "1_task";

export const deferAction: PluginThreadActionRegistration<DeferData> = {
  id: "defer",
  title: "Defer",
  icon: "Clock",
  group: TASK_ACTION_GROUP,
  useData: () => useDeferData(),
  item: ({ thread, data: { rpc, deferrals, chiefId } }) => {
    if (deferrals === null || thread.archivedAt !== null || thread.id === chiefId) return null;
    const deferral = deferrals[thread.id];
    if (deferral) {
      return {
        label: "Undefer",
        detail: untilText(deferral.until),
        icon: "Clock",
        run: async () => {
          await rpc.call("defer_clear", { threadId: thread.id });
        },
      };
    }
    return {
      label: "Defer",
      icon: "Clock",
      choices: {
        heading: "Defer until",
        items: [
          ...(Object.keys(CHOICES) as ChoiceId[]).map((id) => ({ id, label: CHOICES[id].label })),
          { id: PICK, label: "Pick a date…" },
        ],
      },
      run: async ({ value }) => {
        if (value === PICK) return setPicking(thread.id);
        await rpc.call("defer_set", { threadId: thread.id, until: CHOICES[value as ChoiceId].until(new Date()) });
      },
    };
  },
};
