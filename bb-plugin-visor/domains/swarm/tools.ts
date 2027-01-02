// The tools of a swarm's lead: read its parts, decide what waits on one, and steer one. Each checks that the caller
// leads the part, and a decision runs the same handler as the user's press, recorded as the lead's.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { messageOf, refuse } from "../../kernel/index.js";
import { count, line, type Decision, type RpcInput, type Task } from "../../model/index.js";
import { phaseUnderWay } from "../../read/flow.js";
import { hasLanded, isWorking, itemOf, landingStopped, moveOf, progressOf, SETUP_REFUSAL } from "../../read/move.js";
import { readPartsIn } from "../../read/swarm.js";
import { sentOnKey } from "../sessions/index.js";
import type { SwarmHolds } from "./holds.js";
import type { SwarmDeps } from "./index.js";
import { tookBack } from "../../read/takeback.js";
import { partWait } from "../../read/partwait.js";
import { partIsUsers } from "./rules.js";
import type { LeadWake } from "./wake.js";

export const LEAD_TOOLS = ["visor_swarm_parts", "visor_swarm_decide", "visor_swarm_tell", "visor_swarm_part"] as const;

/** The panes' decisions a lead takes on a part. */
export interface LeadHandlers {
  decision_answer(input: RpcInput<"decision_answer">): Promise<Task>;
  plan_decide(input: RpcInput<"plan_decide">): Promise<Task>;
  built_decide(input: RpcInput<"built_decide">): Promise<Task>;
  land_again(input: RpcInput<"land_again">): Promise<Task>;
}

const NOT_LEAD = "Only the lead of a swarm has this tool, and this thread leads none.";
const HELD_PART = "This part is held: nothing you decide or say reaches it before the hold ends. A hold of yours ends with visor_swarm_part resume, and the user's with their word.";
const HELD_LEAD = "Your swarm is held: its parts come back with it.";

const decideSchema = z.object({
  part: z.string().trim().min(1),
  decision: z.enum(["answer", "approve", "send-back"]),
  question: z.string().min(1).nullable().default(null),
  choice: z.number().int().min(0).nullable().default(null),
  choices: z.array(z.number().int().min(0)).default([]),
  note: z.string().trim().min(1).nullable().default(null),
  asked: z.string().min(1).nullable().default(null),
  reason: line,
});
type Call = z.infer<typeof decideSchema>;

export interface PartActs {
  holds: SwarmHolds;
  take(leadId: string, name: string, how: { drop: boolean; anyway: boolean }): Promise<Awaited<ReturnType<SwarmDeps["closeTask"]>>["left"] | null>;
}

export function registerLeadTools(bb: BbPluginApi, deps: SwarmDeps, wake: LeadWake, acts: PartActs): void {
  async function leadOf(threadId: string): Promise<(Task & { swarm: NonNullable<Task["swarm"]> }) | null> {
    const read = await deps.readTask(threadId);
    const task = read && (await readPartsIn(read, deps.readTask));
    return task?.swarm ? { ...task, swarm: task.swarm } : null;
  }

  async function openPart(swarm: NonNullable<Task["swarm"]>, name: string): Promise<{ thread: string; task: Task; working: boolean } | string> {
    const thread = swarm.threads[name];
    if (!thread) return swarm.split.some((each) => each.name === name) ? `The part ${name} has not started yet.` : `No part ${name}: the split names ${swarm.split.map((each) => each.name).join(", ")}.`;
    const target = await deps.waitTarget(thread);
    if (!target.thread || target.thread.archivedAt != null || !target.task) return `The part ${name} is closed: nothing reaches its session.`;
    if (target.task.setupFailed) return SETUP_REFUSAL;
    if (target.task.hold) return HELD_PART;
    return { thread, task: target.task, working: isWorking({ status: target.thread.status ?? "" }) };
  }

  function bodyOf(task: Task, item: ReturnType<typeof itemOf>) {
    if (item?.kind === "question") return { questions: task.decisions.filter((each) => each.status === "waiting") };
    if (item?.kind === "plan") return { plan: { version: task.plan!.version, ...task.plan!.body } };
    if (item?.kind === "built") return { built: { version: task.built!.version, ...task.built!.body, checks: task.built!.ran } };
    return landingStopped(task) ? { stopped: task.land!.detail } : null;
  }

  async function partRow(swarm: NonNullable<Task["swarm"]>, name: string) {
    const thread = swarm.threads[name];
    if (!thread) return { part: name, thread: null, state: "not started" };
    const { thread: listed, task } = await deps.waitTarget(thread);
    // It can land between the read of its lead and this one.
    if (swarm.landed.includes(name) || (task && hasLanded(task))) return { part: name, thread, state: "in" };
    if (!listed || listed.archivedAt != null) return { part: name, thread, state: "closed, not in" };
    if (!task) return { part: name, thread, state: "its record cannot be read" };
    const working = isWorking({ status: listed.status ?? "" });
    const move = moveOf(task, { working, pending: false });
    const wait = partWait(task, move, await bb.storage.kv.get<string>(sentOnKey(thread)));
    const { done, total } = progressOf(task.steps, false);
    return {
      part: name,
      thread,
      state: task.hold ? "held" : working ? "works" : "rests",
      steps: `${done} of ${total}`,
      waitsOnYou: wait?.what ?? null,
      ...(wait ? bodyOf(task, itemOf(task, move)) : {}),
      told: task.messages.filter((each) => each.by === "lead").map((each) => each.text),
    };
  }

  bb.agents.registerTool({
    name: LEAD_TOOLS[0],
    description:
      "Read the parts of the swarm you lead: each part of the split, its thread, where it stands (not started, works, rests, held, in, closed), its steps, and what of it waits on you, whole: its questions, its plan, its Built report with its checks, or why its merge stopped. The plugin starts the parts, orders them and tells you when one waits: never poll with this.",
    presentation: { label: { pending: "Reading the parts", completed: "Read the parts" } },
    parameters: z.object({ part: z.string().trim().min(1).nullable().default(null).describe("One part by its name; null for all.") }),
    async execute({ part }, { threadId }) {
      const lead = await leadOf(threadId);
      if (!lead) return refuse(NOT_LEAD);
      const names = [...new Set([...lead.swarm.split.map((each) => each.name), ...Object.keys(lead.swarm.threads)])];
      if (part && !names.includes(part)) return refuse(`No part ${part}: the split names ${names.join(", ")}.`);
      const rows = [];
      for (const name of part ? [part] : names) rows.push(await partRow(lead.swarm, name));
      return JSON.stringify({ branch: lead.swarm.branch, parts: rows }, null, 1);
    },
  });

  /**
   * The user's own answer that a decision of theirs rests on: to the question the lead asked for this part about this
   * very plan or report, or once the part's question or stop came up; where the user took back the lead's answer, to
   * that same question. Null when there is none.
   */
  function userAnswer(lead: Task, call: Call, item: NonNullable<ReturnType<typeof itemOf>>, since: number, back: Decision | undefined): Decision | null {
    const answer = call.asked ? lead.decisions.find((each) => each.id === call.asked) : undefined;
    if (answer?.status !== "answered" || answer.answeredBy !== "user" || answer.part !== call.part) return null;
    if (back) return answer.id === back.id ? answer : null;
    if (item.kind === "plan" || item.kind === "built") return answer.about.includes(item.key) ? answer : null;
    return answer.askedAt < since ? null : answer;
  }
  /** Whether the lead passes on the very option the user picked, which changes the decision the part's question names. */
  function passesChange(answer: Decision | null, question: Decision | undefined, choice: number | null): boolean {
    const picked = answer?.choice == null ? undefined : answer.options[answer.choice];
    const passed = choice === null ? undefined : question?.options[choice];
    return picked?.replaces === true && picked.label === passed?.label && answer?.precedent === question?.precedent;
  }
  const saidOf = (answer: Decision) => `The user answered "${[answer.choice === null ? null : answer.options[answer.choice]?.label, answer.note].filter(Boolean).join(": ")}" to "${answer.question}".`;

  async function carryOut(call: Call, thread: string, task: Task, item: NonNullable<ReturnType<typeof itemOf>>): Promise<string> {
    const { part, decision, choice, choices, note } = call;
    if (item.kind === "question") {
      if (decision !== "answer" || choice === null) throw new Error("A question takes decision answer, with choice, an option's number from 0.");
      await deps.handlers.decision_answer({ threadId: thread, id: item.id, choice, note });
      return `Answered: ${part} goes on with it.`;
    }
    if (decision === "answer") throw new Error("Only a question takes answer. This takes approve or send-back.");
    if (item.kind === "plan" || item.kind === "built") {
      if (decision === "send-back" && !note) throw new Error("To send it back, note says what to change.");
      if (item.kind === "plan") await deps.handlers.plan_decide({ threadId: thread, version: item.version, decision, choices, note });
      else await deps.handlers.built_decide({ threadId: thread, version: item.version, decision, note });
      if (decision === "send-back") return `Sent back: ${part} works on your note.`;
      return item.kind === "plan" ? `Approved: ${part} builds on.` : `Accepted: the plugin merges ${part} into ${task.part!.branch} now, and tells you only if the merge stops.`;
    }
    if (!landingStopped(task)) throw new Error("Nothing there takes a decision: steer the part with visor_swarm_tell.");
    if (decision !== "approve") throw new Error("A stopped merge takes approve, which runs it again. To have the part fix it first, steer it with visor_swarm_tell.");
    await deps.handlers.land_again({ threadId: thread });
    return `The merge of ${part} runs again.`;
  }

  bb.agents.registerTool({
    name: LEAD_TOOLS[1],
    description:
      "Decide what waits on a part of the swarm you lead: answer its question (choice, an option's number from 0; question, its id, when several wait), approve or send back its plan (choices for the plan's decisions) or its Built report (send-back takes note, what to change), or approve a stopped merge, which runs it again. Approving a report merges the part into the swarm's branch; a part that changed a file the split does not give it is refused. Decide from the agreed intent and the split, with the reason in one line, which the part and the record keep. What a revert does not undo, or what changes the intent, is the user's: ask them once with visor_ask, with part, under the swarm's name, then decide with asked, that question's id. The user can take back an answer of yours to a part's question, until you accept that part's report: the question then waits on them on your own record, under the same id, and you decide it with that id as asked once they answered.",
    presentation: { label: { pending: "Deciding on a part", completed: "Decided on a part" } },
    parameters: decideSchema,
    async execute(call, { threadId }) {
      const lead = await leadOf(threadId);
      if (!lead) return refuse(NOT_LEAD);
      const open = await openPart(lead.swarm, call.part);
      if (typeof open === "string") return refuse(open);
      const { thread, task, working } = open;
      const first = itemOf(task, moveOf(task, { working, pending: false }));
      if (!first) return refuse(`Nothing on ${call.part} waits on you now.`);
      if (call.question && first.kind !== "question") return refuse(`No question of ${call.part} waits.`);
      const item = call.question ? { ...first, id: call.question } : first;
      const question = item.kind === "question" ? task.decisions.find((each) => each.id === item.id) : undefined;
      if (item.kind === "question" && question?.status !== "waiting") return refuse(`No question ${item.id} of ${call.part} waits.`);
      const theirs = call.decision === "send-back" ? null : partIsUsers(lead, task, item);
      const back = question && tookBack(lead, call.part, question.id);
      const answer = userAnswer(lead, call, item, question?.askedAt ?? phaseUnderWay(task.phases)?.at ?? 0, back);
      if (call.asked && !answer) return refuse(`${call.asked} is no question of yours for ${call.part} that the user answered about what waits now: visor_show lists yours. Ask again with visor_ask, with the part, when its plan or report is a new version.`);
      if (theirs && !answer) return refuse(`${theirs} It is the user's: ${back ? `once they answered, decide with asked "${back.id}".` : `ask them once with visor_ask, with part "${call.part}", then decide with asked, that question's id.`}`);
      if (back && answer?.choice != null && answer.choice !== call.choice) return refuse(`The user chose "${answer.options[answer.choice]?.label}" on ${back.id}: pass that on, with choice ${answer.choice}.`);
      try {
        const done = await deps.asLead([call.reason, answer && saidOf(answer)].filter(Boolean).join(" "), passesChange(answer, question, call.choice), () => carryOut(call, thread, task, item));
        await wake.forget(threadId, thread);
        return done;
      } catch (cause) {
        return refuse(messageOf(cause));
      }
    },
  });

  bb.agents.registerTool({
    name: LEAD_TOOLS[2],
    description:
      "Steer a part of the swarm you lead, or several with the same words, at any time: a working session gets it in its running turn, and one that rests goes on. Pass on here what the user's answer or another part's work changes for it. It decides nothing that waits: a question, a plan or a report goes through visor_swarm_decide. The part's record keeps the words.",
    presentation: { label: { pending: "Steering a part", completed: "Steered a part" } },
    parameters: z.object({ part: z.union([z.string().trim().min(1), z.array(z.string().trim().min(1)).min(1)]), steer: z.string().trim().min(1) }),
    async execute({ part, steer }, { threadId }) {
      const lead = await leadOf(threadId);
      if (!lead) return refuse(NOT_LEAD);
      const names = [...new Set([part].flat())];
      const refused: string[] = [];
      for (const name of names) {
        const open = await openPart(lead.swarm, name);
        if (typeof open === "string") {
          refused.push(open);
          continue;
        }
        const text = `The lead of your swarm steers: ${steer}\nThis answers no question, plan or report of yours that waits. Take it into your work, and say in your final response what you changed for it.`;
        try {
          await bb.sdk.threads.send({ threadId: open.thread, mode: "steer-if-active", senderThreadId: threadId, input: [{ type: "text", text, mentions: [] }] });
        } catch (cause) {
          refused.push(`${name} did not get it: ${messageOf(cause)}`);
          continue;
        }
        await deps.updateTask(open.thread, (latest) => ({ ...latest, messages: [...latest.messages, { by: "lead" as const, text: steer, at: Date.now() }] }));
        await wake.forget(threadId, open.thread);
      }
      if (refused.length === names.length) return refuse(refused.join("\n"));
      return ["Sent. You are told when a part needs you.", ...(refused.length > 0 ? ["Not told:", ...refused.map((each) => `- ${each}`)] : [])].join("\n");
    },
  });

  async function takePart(leadId: string, lead: NonNullable<Awaited<ReturnType<typeof leadOf>>>, name: string, drop: boolean, anyway: boolean): Promise<string> {
    const { swarm } = lead;
    if (swarm.landed.includes(name)) throw new Error(`The part ${name} is in ${swarm.branch}: it stays in.`);
    if (!swarm.split.some((each) => each.name === name)) throw new Error(`No part ${name}: the split names ${swarm.split.map((each) => each.name).join(", ")}.`);
    if (!drop && !swarm.threads[name]) throw new Error(`The part ${name} has not started yet: the plugin starts it once it can run.`);
    const needing = drop ? swarm.split.filter((each) => !swarm.landed.includes(each.name) && each.needs.some((need) => need.part === name)).map((each) => each.name) : [];
    if (needing.length > 0) throw new Error(`${needing.join(" and ")} need${needing.length === 1 ? "s" : ""} a step of ${name}: revise the split first, so that no part needs it.`);
    const left = await acts.take(leadId, name, { drop, anyway });
    if (left) {
      const what = left.map((each) => each.problem ?? `${each.branch}: ${count(each.files, "file")} not committed, ${count(each.commits, "commit")} that ${each.base} lacks`);
      throw new Error(`Nothing was closed: the worktree of ${name} holds work that would go with it. ${what.join(". ")}. Take what you want to keep, or have the part commit it and note its branch, then give anyway true.`);
    }
    return drop
      ? `Dropped: ${name} is closed and out of the split in force. Give its work to another part with a revision of the split, or ask the user with visor_ask when a requirement goes with it.`
      : `Closed: the plugin starts ${name} again from ${swarm.branch}, on the split in force.`;
  }

  bb.agents.registerTool({
    name: LEAD_TOOLS[3],
    description:
      "Restart, drop, pause or resume one part of the swarm you lead. restart: a part that is stuck after you steered it once closes, and the plugin starts it again on a fresh worktree of the swarm's branch, on the split in force. drop: the part closes and leaves the split; give its work to another part with a revision of the split, or ask the user when a requirement goes with it. Both are refused while the part's worktree holds work the branch lacks, unless anyway, which gives that work up. pause: the part ends its turn at a safe point and is sent on no more, until your resume or the user's word. resume ends a pause of yours, never the user's hold. A hold of your own task holds every part by itself, and its end brings them back.",
    presentation: { label: { pending: "Changing a part", completed: "Changed a part" } },
    parameters: z.object({
      part: z.string().trim().min(1),
      act: z.enum(["restart", "drop", "pause", "resume"]),
      reason: line.describe("Why, in one line: a paused part is told it."),
      anyway: z.boolean().default(false).describe("With restart or drop: give up the work its worktree holds that the branch lacks."),
    }),
    async execute({ part, act, reason, anyway }, { threadId }) {
      const lead = await leadOf(threadId);
      if (!lead) return refuse(NOT_LEAD);
      if (lead.hold && !deps.isCapHold(lead.hold)) return refuse(HELD_LEAD);
      try {
        if (act === "restart" || act === "drop") return await takePart(threadId, lead, part, act === "drop", anyway);
        if (act === "pause") {
          const open = await openPart(lead.swarm, part);
          if (typeof open === "string") return refuse(open);
          return (await acts.holds.pause(threadId, open.thread, reason, false)) ? `Paused: ${part} ends its turn at a safe point.` : `Paused: ${part} rests, and nothing sends it on.`;
        }
        const thread = lead.swarm.threads[part];
        if (!thread) return refuse(`The part ${part} has not started.`);
        return (await acts.holds.resume(thread, false)) ? `Resumed: ${part} goes on.` : refuse(`${part} is under no pause of yours.`);
      } catch (cause) {
        return refuse(messageOf(cause));
      }
    },
  });
}
