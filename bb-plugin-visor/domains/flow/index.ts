// The flow domain: where each project's task time went over the last FLOW_WINDOW_MS, from start to landing. It reads
// every task that landed in the window, open or closed, and each machine's waits for its heavy-suite slot; the sums
// are read/flow.ts.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import type { HostClient, Phase, SlotWait, Task } from "../../model/index.js";
import { FLOW_WINDOW_MS, flowOf, type ProjectFlow } from "../../read/flow.js";

export interface FlowDeps {
  host: HostClient;
  readTask(threadId: string): Promise<Task | null>;
  /** Every task the plugin kept, open or closed (the tasks domain). */
  allThreads(): Promise<string[]>;
}

/** Each project's flow, and the machines whose slot waits could not be read: their waits count as building. */
export interface Flow {
  projects: ProjectFlow[];
  unreadHosts: string[];
}

export function createFlow(bb: BbPluginApi, deps: FlowDeps) {
  async function read(now = Date.now()): Promise<Flow> {
    const since = now - FLOW_WINDOW_MS;
    const tasks: { threadId: string; projectId: string; phases: Phase[] }[] = [];
    for (const threadId of await deps.allThreads()) {
      const task = await deps.readTask(threadId);
      if (!task?.phases.some((each) => each.phase === "landed" && each.at >= since)) continue;
      // A thread deleted from bb keeps its stored task, but no project to count it in.
      const thread = await bb.sdk.threads.get({ threadId }).catch((cause) => {
        bb.log.warn(`${threadId} is left out of the flow: its thread could not be read: ${String(cause)}`);
        return null;
      });
      if (thread) tasks.push({ threadId, projectId: thread.projectId, phases: task.phases });
    }
    // The slot waits sit on each machine that holds a project's folder.
    const hostIds = new Set((await bb.sdk.projects.list()).flatMap((project) => project.sources.flatMap((source) => ("hostId" in source ? [source.hostId] : []))));
    const waits: SlotWait[] = [];
    const unreadHosts: string[] = [];
    for (const hostId of hostIds) {
      try {
        waits.push(...(await deps.host.call("slotWaits", { since }, { hostId })).waits);
      } catch (cause) {
        bb.log.warn(`the slot waits of ${hostId} are not read: ${String(cause)}`);
        unreadHosts.push(hostId);
      }
    }
    return { projects: flowOf(tasks, waits, now), unreadHosts };
  }

  return { read };
}

export type FlowReader = ReturnType<typeof createFlow>;
