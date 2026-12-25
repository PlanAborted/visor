// The holds of a swarm: a pause, a stop or a deferral of the lead reaches each open part, and the lead's return brings
// back those parts alone. A part's own hold stays what it was, and so does the session cap's pause of a lead, which
// frees a place and says nothing of the swarm.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { HoldHow, type Hold, type Task } from "../../model/index.js";
import { hasLanded, isWorking } from "../../read/move.js";
import type { SwarmDeps } from "./index.js";

/** Whether the lead's hold reached its parts: set once per hold, so a part the user brought back since stays back. */
const heldKey = (leadId: string) => `swarm-held:${leadId}`;

export type SwarmHolds = ReturnType<typeof createSwarmHolds>;

export function createSwarmHolds(bb: BbPluginApi, deps: Pick<SwarmDeps, "readTask" | "updateTask" | "waitTarget" | "isCapHold" | "stopLanding" | "landRested" | "forgetSent" | "moved">) {
  /** Each part still open and not in the swarm's branch. */
  async function openParts(lead: Task): Promise<{ thread: string; task: Task; working: boolean }[]> {
    const open = [];
    for (const thread of Object.values(lead.swarm?.threads ?? {})) {
      const target = await deps.waitTarget(thread);
      if (!target.thread || target.thread.archivedAt != null || !target.task || hasLanded(target.task)) continue;
      open.push({ thread, task: target.task, working: isWorking({ status: target.thread.status ?? "" }) });
    }
    return open;
  }

  /** Whether a part takes its lead's hold: one that carries a pause of the session cap does too, or the cap, which counts no part, would send it on while its swarm is held. */
  const takes = (part: Task) => part.hold === null || deps.isCapHold(part.hold);

  /** Hold a part in its lead's name: one at work is told to end its turn at a safe point. True when it worked. */
  async function pause(leadId: string, thread: string, why: string, whole: boolean): Promise<boolean> {
    const hold: Hold = { how: HoldHow.paused, by: "lead", why, at: Date.now(), resumes: "lead", quote: null, whole };
    const written = await deps.updateTask(thread, (latest) => (takes(latest) ? { ...latest, hold } : latest));
    if (written.hold?.at !== hold.at) return false;
    const working = isWorking(await bb.sdk.threads.get({ threadId: thread }));
    if (working) {
      const text = [
        `The lead of your swarm holds this part: ${why}`,
        "Bring what you are on to a safe point: commit what is verified, record the step with visor_step and your notes with visor_carry_over.",
        "Start nothing new, and end your turn with one line. The plugin sends you on when the hold ends.",
      ].join("\n");
      await bb.sdk.threads.send({ threadId: thread, mode: "steer-if-active", senderThreadId: leadId, input: [{ type: "text", text, mentions: [] }] });
    }
    // After the message, so a stop that fails leaves no held session at work.
    await deps.stopLanding(thread);
    return working;
  }

  /** End a hold the lead placed on a part, and send the part on. False when the hold is not the one meant. */
  async function resume(thread: string, whole: boolean): Promise<boolean> {
    let lifted = false;
    await deps.updateTask(thread, (latest) => {
      lifted = latest.hold?.by === "lead" && Boolean(latest.hold.whole) === whole;
      return lifted ? { ...latest, hold: null } : latest;
    });
    if (!lifted) return false;
    // The move it was last sent on is the one it left at the pause: it is sent again.
    await deps.forgetSent(thread);
    deps.landRested(thread);
    await deps.moved(thread);
    return true;
  }

  /** Bring the parts in step with their lead's hold: held once with it, and brought back once it ends. */
  async function follow(leadId: string): Promise<void> {
    const lead = await deps.readTask(leadId);
    if (!lead?.swarm) return;
    const hold = lead.hold && !deps.isCapHold(lead.hold) ? lead.hold : null;
    const reached = (await bb.storage.kv.get<boolean>(heldKey(leadId))) === true;
    if (Boolean(hold) === reached) return;
    const parts = await openParts(lead);
    if (hold) {
      await bb.storage.kv.set(heldKey(leadId), true);
      for (const part of parts) if (takes(part.task)) await pause(leadId, part.thread, `the whole swarm is ${hold.how}: ${hold.why}`, true);
    } else {
      await bb.storage.kv.delete(heldKey(leadId));
      for (const part of parts) await resume(part.thread, true);
    }
  }

  return { follow, pause, resume, openParts };
}
