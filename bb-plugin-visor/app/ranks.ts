// Priority: Urgent, Normal and Later in every open task's menu, the sidebar row's right-click menu included: the user sets the
// task's priority, which wins over the chief's. The server keeps the levels (domains/ranks/).
import {
  experimental_THREAD_ACTION_GROUPS as THREAD_ACTION_GROUPS,
  useRpc,
  type PluginRpcClient,
  type PluginThreadActionRegistration,
} from "@get-bb/plugin-sdk/app";
import { PRIORITY, PRIORITY_LABEL, type Priority, type Ranked } from "../model";
import type { rpcContract } from "../server";
import { useRanks } from "./data";

interface PriorityData {
  rpc: PluginRpcClient<typeof rpcContract>;
  /** Each open task's level and place, by its thread: null until the first read answers, and no thread shows the levels before. */
  ranks: Map<string, Ranked> | null;
}

function usePriorityData(): PriorityData {
  return { rpc: useRpc<typeof rpcContract>(), ranks: useRanks().ranks };
}

function priorityAction(level: Priority, icon: "ChevronsUp" | "Minus" | "ChevronsDown"): PluginThreadActionRegistration<PriorityData> {
  const label = `Priority: ${PRIORITY_LABEL[level]}`;
  return {
    id: `priority-${level}`,
    title: label,
    icon,
    group: THREAD_ACTION_GROUPS.organize,
    useData: () => usePriorityData(),
    // Only a task that holds a level gets one: not the chief, a finished or closed task, or a thread with no task. Each
    // level shows even when the task holds it, so the user can fix a level the chief or a waiter set.
    item: ({ thread, data: { rpc, ranks } }) => {
      if (!ranks?.has(thread.id) || thread.archivedAt !== null) return null;
      return {
        label,
        icon,
        run: async () => {
          await rpc.call("priority_set", { threadId: thread.id, level });
        },
      };
    },
  };
}

export const urgentAction = priorityAction(PRIORITY.urgent, "ChevronsUp");
export const normalAction = priorityAction(PRIORITY.normal, "Minus");
export const laterAction = priorityAction(PRIORITY.later, "ChevronsDown");
