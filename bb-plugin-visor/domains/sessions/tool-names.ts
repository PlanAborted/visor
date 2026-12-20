// The plugin's names change at a load: work_ became visor_ for the sessions' tools, then the id work became visor, the
// task skill became /run-task and the chief's tools took the prefix visor_chief_. On a practice bb (2026-12-19) a session
// at rest listed the new names at its next turn by itself, while a session in a turn during the plugin's reload called an
// old name, got "Unsupported tool" and stopped. So on its first load with new names, the plugin restarts each task
// session and the chief when it is in a turn: it stops it and sends it on, naming the new tools. A thread at rest needs
// nothing, and a thread still being set up loses its first prompt to a stop. The names it restarted for are kept, so it
// runs once per renaming.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { code, type Notice } from "../../kernel/index.js";

/** The plugin's last renaming, by the newest prefix it gave: a change of it restarts the threads in a turn once. */
export const TOOL_NAMES = "visor_chief_";
/** Where the prefix of the last restart is kept. */
export const TOOL_NAMES_KEY = "tool-names";
/** bb's status of a thread in a turn past its setup. */
const IN_A_TURN = "active";
/** bb's statuses of a thread whose stop it confirmed. */
const STOPPED = ["idle", "error"];

/** What a session that was in a turn reads after its restart. */
export const RESTARTED: Notice = {
  title: "Your session restarted for the plugin's new tool names",
  lines: [
    `The plugin is now ${code("visor")}: its command is ${code("bb visor")}, its task skill ${code("/run-task")}, a session's tools ${code("visor_*")} and the chief's ${code("visor_chief_*")}.`,
    `A call to an old name (${code("bb work")}, ${code("/work")}, ${code("chief_*")}) fails.`, // name-check: stored text
  ],
  next: `Call ${code("visor_show")}, or ${code("visor_chief_tasks")} as the chief, and go on where you stood.`,
};

export interface ToolNamesDeps {
  /**
   * Mark a stop as the plugin's own: the idle it raises holds no task and sends no move, as the restart sends the session
   * on itself. It returns the unmark.
   */
  ownStop(threadId: string): () => void;
  notice(threadId: string, content: Notice): Promise<void>;
  /** Tell the chief of a session the restart missed; it throws while there is no chief to tell. */
  notifyChief(threadId: string, content: Notice): Promise<void>;
}

/** Restart once each of the given threads (the open tasks' sessions and the chief) that is in a turn; true when this load ran the restart. */
export async function restartForToolNames(bb: BbPluginApi, threadIds: readonly string[], deps: ToolNamesDeps): Promise<boolean> {
  if ((await bb.storage.kv.get<string>(TOOL_NAMES_KEY)) === TOOL_NAMES) return false;
  // Kept before the stops: a second pass would cut the turns this one sent on.
  await bb.storage.kv.set(TOOL_NAMES_KEY, TOOL_NAMES);
  for (const threadId of threadIds) {
    let unmark = () => {};
    try {
      const thread = await bb.sdk.threads.get({ threadId });
      if (thread.archivedAt || thread.status !== IN_A_TURN) continue;
      unmark = deps.ownStop(threadId);
      await bb.sdk.threads.stop({ threadId });
      // bb leaves a thread "stopping" when the machine cannot confirm the stop.
      const after = await bb.sdk.threads.get({ threadId });
      if (!STOPPED.includes(after.status)) throw new Error(`it is still ${after.status}`);
      await deps.notice(threadId, RESTARTED);
      // bb raised the stop's idle before the stop returned: a mark kept now would swallow the notice turn's own idle.
      unmark();
    } catch (cause) {
      unmark();
      bb.log.error(`the session of ${threadId} not restarted for the new tool names: ${String(cause)}`);
      await deps
        .notifyChief(threadId, {
          title: "A session was not restarted for the plugin's new tool names",
          lines: [`The plugin could not restart ${code(threadId)}: ${String(cause)}.`, "Its calls to the plugin's old names fail."],
          next: `Tell it with visor_chief_tell that the plugin is now ${code("bb visor")}, its skill ${code("/run-task")}, and to call ${code("visor_show")}.`,
        })
        .catch((told) => bb.log.error(`the chief not told of ${threadId}'s missed restart: ${String(told)}`));
    }
  }
  return true;
}
