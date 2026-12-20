// Hold and Resume in every open task's menu, the sidebar row's right-click menu included, beside Defer: Hold pauses the
// task at a safe point as the chief's hold does (domains/chief/state.ts), and only the user's word resumes it. Resume
// sends that word, as the Held line's press in the task's pane does.
import {
  experimental_THREAD_ACTION_GROUPS as THREAD_ACTION_GROUPS,
  useRpc,
  useSdk,
  type PluginRpcClient,
  type PluginThreadActionRegistration,
} from "@get-bb/plugin-sdk/app";
import type { Task } from "../model";
import type { rpcContract } from "../server";
import { HoldPress, holdPressOf } from "../read/move";
import { useChief } from "./chief";
import { useAllTasks } from "./data";
import { GO_ON } from "./TaskMove";

interface HoldData {
  rpc: PluginRpcClient<typeof rpcContract>;
  sdk: ReturnType<typeof useSdk>;
  /** Each task by its thread: null until the first read answers, and no thread shows Hold or Resume before it. */
  tasks: Record<string, Task> | null;
  /** The chief's thread is never held: it holds the tasks. */
  chiefId: string | null;
}

export const holdAction: PluginThreadActionRegistration<HoldData> = {
  id: "hold",
  title: "Hold",
  icon: "Pause",
  group: THREAD_ACTION_GROUPS.state,
  useData: () => ({ rpc: useRpc<typeof rpcContract>(), sdk: useSdk(), tasks: useAllTasks().tasks, chiefId: useChief()?.threadId ?? null }),
  item: ({ thread, data: { rpc, sdk, tasks, chiefId } }) => {
    const press = holdPressOf(tasks?.[thread.id], thread.archivedAt !== null, thread.id === chiefId);
    if (press === null) return null;
    if (press === HoldPress.resume) {
      return {
        label: "Resume",
        icon: "Play",
        run: async () => {
          await sdk.threads.send({ threadId: thread.id, mode: "queue-if-active", input: [{ type: "text", text: GO_ON, mentions: [] }] });
        },
      };
    }
    return {
      label: "Hold",
      icon: "Pause",
      run: async () => {
        await rpc.call("task_hold", { threadId: thread.id });
      },
    };
  },
};
