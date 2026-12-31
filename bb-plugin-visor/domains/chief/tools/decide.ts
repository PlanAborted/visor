// The chief's visor_chief_decide: what waits on a task, taken in the user's place. The checks every decision
// shares run first; then each kind of what waits has its own handler: a plan or a Built report, the
// intent interview, or a question.
import { z } from "zod";
import { taskRef } from "../../../read/lines.js";
import { CHIEF_CHANGED, itemKey, line, TAKEN_BACK, type Task } from "../../../model/index.js";
import { agreeKey, answerKey, builtIsUsers, CHIEF_APPROVE_TAKES_NO_NOTE, planIsUsers, workIsUsers } from "../../../read/asks.js";
import { brainstorms } from "../../../read/brainstorm.js";
import { awaitsAgreement, currentOf, yesIsUsers } from "../../../read/interview.js";
import { chiefRunStopped, landingStopped, SETUP_REFUSAL } from "../../../read/move.js";
import { chiefMayNot } from "../../../read/chief.js";
import { messageOf, refuse } from "../../../kernel/index.js";
import { automaticOf, type ChiefStore } from "../state.js";
import { keptPrecedent, LOOK_RULE, LookAct, lookFields } from "../../decisions/index.js";
import { stands } from "../../../read/stands.js";
import type { ChiefDeps } from "../index.js";
import { GOAL_DESCRIPTION, goalNamedSchema, heldRefusal, partRefusal, RULE_DESCRIPTION, ruleSchema, unpressedRefusal, type ChiefToolKit } from "./kit.js";

const parameters = z.object({
  task: z.string().min(1),
  decision: z.enum(["answer", "approve", "send-back"]).default("answer"),
  question: z.string().min(1).nullable().default(null),
  choice: z.number().int().min(0).nullable().default(null),
  branch: z.string().min(1).nullable().default(null),
  words: z.string().trim().min(1).nullable().default(null),
  choices: z.array(z.number().int().min(0)).default([]),
  note: z.string().trim().nullable().default(null),
  ...lookFields,
  reason: line,
  goal: goalNamedSchema,
  rule: ruleSchema.nullable().default(null),
});

/** A send-back's note with the rule it cites, so the session reads where the rule is written. */
const withRule = (note: string | null, rule: string | null) => (note && rule ? `${note} (${rule})` : note);

const THEIRS = "It is in the user's queue already: brought to them, or taken back from you. It is theirs.";

/** One visor_chief_decide call, once the checks every kind shares passed. */
interface Deciding {
  call: z.infer<typeof parameters>;
  each: NonNullable<Awaited<ReturnType<ChiefStore["standingOrGone"]>>>;
  task: Task;
  /** Automatic is On and the task is the chief's child. */
  onMine: boolean;
  /** Whether the item is the user's for good: taken back, or brought under Automatic. */
  theirs: (key: string) => boolean;
  /** The user's own earlier decision named as precedent. */
  earlier: Awaited<ReturnType<ChiefDeps["records"]["all"]>>[number] | undefined;
}

/** How the chief judges what it may decide: its instructions name the moment, and this holds the rules for it. */
const JUDGING = `

How you judge. Read the task with visor_chief_tasks and its task (with full true when it is the interview's question, the intent written back, a plan or a Built report, whose body the summary leaves out), and search visor_decisions (the session may have named a precedent).
- With their Automatic switch Off (automatic in visor_chief_tasks), it is a question a revert undoes: decide only when a decision the user took themselves clearly answers the same question, with its id and your reason. If none does, visor_chief_bring.
- With Automatic On, on your own children, it is any decision a revert undoes. Decide it from the user's agreed intent and their record, as they would, with the reason in one line. Send a plan or a report back with a note when it misses their intent. When their intent and record do not settle it, or their words ask to decide it themselves, visor_chief_bring it with your guess: it is theirs then.
- Question the shape, not only the lines. A large or repeated plan holds a design (body.design): read which shape won, against what, and why. Send it back when its cases share something it does not use, when a standard tool does what it builds, or when its proof tests end to end what one test of the shared code would prove. On its report, look again: a mechanism of our own that the design does not name goes back, and a run longer than the time the design states is a finding to fix, never a drift to accept.
- A report's drifts, its departures from the plan, are yours to judge at every tier, and the user only reads them: accept a drift that serves their agreed intent, and send the report back with a note naming each drift that breaks that intent or a written rule (STANDARDS.md, an ADR, a CLAUDE.md). Read its internal choices too: one that is a drift is judged as one. What a report did not see work (unverified) is yours to judge like a drift; its work for later (followUps) waits on no one.
- A report that lists a real-system change no step made (notDone) is the user's, and so is a plan whose steps change a settings profile or the policy file: may says bring.
- A task in a work folder wakes you for what it asks only for its Built report, to bring: all of it is the user's.
- A landing that stopped stays yours until a run you start stops again: a stop on your own run is the user's. Its detail ends with the land command's last lines. When a second run can clear its reason (a host that went, a check cut off), run it again at once with approve. When its reason is a fault (a failing check, a conflict, a fault in the setup), have it fixed first: steer the session when the fix is its task's, and its rest wakes you again; otherwise visor_chief_start a fix task on that cause, in the project of the cause, with unblocks naming every stopped task on that cause (one stopped on your own run too): each then waits off the user's On you, and the plugin lands it again once the fix lands, so neither decide nor bring it.
- A landing stopped because the accepted report gives no landTitle, or no landTitles entry for a linked repo, the title of the one commit main gets, never lands on a rerun: the session reports again with the title, and the user accepts that report.`;

export function registerDecide(kit: ChiefToolKit): void {
  const { deps, store, notChief, unreadRefusal, readGoal, citedRule } = kit;
  const { bb, records } = deps;
  const { brought, standingOrGone } = store;

  /** The look at the earlier decisions before the chief decides something on a task, whose own decisions it leaves out. */
  async function unlooked({ task, precedent, against }: Deciding["call"], question: string, options: readonly string[]) {
    const unread = await deps.precedents.refusal(store.id()!, LookAct.Decide, [{ question, options, precedent, against }], task);
    return unread === null ? null : refuse(unread);
  }

  /** The refusal of an answer the chief itself says goes against a decision the user took, or null. */
  async function opposes({ against }: Deciding["call"]) {
    const old = (await records.all()).find((one) => one.id === keptPrecedent(against));
    return old?.by === "user" ? refuse(`That answer goes against decision ${old.id}, which the user took: only they change it. Bring them the question with visor_chief_bring.`) : null;
  }

  async function decideArtifact({ call, task, onMine, theirs }: Deciding, item: { kind: "plan" | "built"; key: string; version: number }) {
    const { task: id, decision: verdict, choices, note, reason } = call;
    if (!onMine) return refuse("The user's Automatic switch is Off, or the task is not your child: a plan or a report is theirs. Bring it with visor_chief_bring.");
    const left = item.kind === "built" && task.built ? builtIsUsers(task.built.body) : null;
    if (left) return refuse(`${left} Bring it with visor_chief_bring.`);
    const settings = item.kind === "plan" && verdict === "approve" && task.plan ? planIsUsers(task.plan.body) : null;
    if (settings) return refuse(`The plan is the user's: ${settings}. Bring it with visor_chief_bring.`);
    if (theirs(item.key)) return refuse(THEIRS);
    const unread = unreadRefusal(id, item.key);
    if (unread) return unread;
    if (verdict === "answer") return refuse(`A ${item.kind} takes approve or send-back.`);
    if (verdict === "send-back" && !note) return refuse("To send it back, note says what to change.");
    const cited = verdict === "send-back" && note ? await citedRule(note, call.rule) : { line: null };
    if (typeof cited === "string") return refuse(cited);
    const [about, parts] =
      item.kind === "plan" ? [task.plan?.body.intent, task.plan?.body.approach] : [task.built?.body.outcome, task.built?.body.drifts];
    const unlook = await unlooked(call, about ?? "", (parts ?? []).map((part) => part.text));
    if (unlook) return unlook;
    try {
      await deps.asChief(reason, () =>
        item.kind === "plan"
          ? deps.handlers.plan_decide({ threadId: id, version: item.version, decision: verdict, choices, note: withRule(note, cited.line) })
          : deps.handlers.built_decide({ threadId: id, version: item.version, decision: verdict, note: withRule(note, cited.line) }),
      );
    } catch (cause) {
      return refuse(messageOf(cause));
    }
    bb.realtime.publish(CHIEF_CHANGED, {});
    return `Done in the user's place, and recorded as your decision under their Automatic switch. Give the user the line ${taskRef(id)}, with your reason in one sentence.`;
  }

  async function decideIntent({ call, task, onMine, theirs }: Deciding) {
    const { task: id, decision: verdict, branch, words, reason } = call;
    if (brainstorms(task) || yesIsUsers(task.interview)) {
      return refuse(`That task's intent comes from a brainstorm: what the user likes, and their yes to what it found, are theirs to say, Automatic or not. A round that waits is in their queue already: give them the task's line ${taskRef(id)}, and never your guess.`);
    }
    if (!onMine) {
      return refuse(`The session asks the user what they mean, in their own words, while their Automatic switch is Off or the task is not your child. Give them the task's line ${taskRef(id)}.`);
    }
    const interview = task.interview;
    const current = currentOf(interview);
    try {
      if (verdict === "approve") {
        if (!interview || !awaitsAgreement(interview) || interview.statedAt === null) {
          return refuse(`The intent is not written back yet${current ? `: the interview asks ${current.id} first` : ""}.`);
        }
        const key = agreeKey(interview.statedAt);
        if (theirs(key)) return refuse(THEIRS);
        const unread = unreadRefusal(id, key);
        if (unread) return unread;
        const unlook = await unlooked(call, interview.understanding?.purpose ?? interview.ask, interview.understanding?.done ?? []);
        if (unlook) return unlook;
        const statedAt = interview.statedAt;
        await deps.asChief(reason, () => deps.handlers.intent_agree({ threadId: id, statedAt }));
      } else if (verdict === "answer") {
        const answered = branch ?? current?.id;
        if (!answered) return refuse("The interview asks no branch now: name the branch you answer.");
        const named = interview?.branches.find((one) => one.id === answered);
        if (named && theirs(answerKey(named))) return refuse(THEIRS);
        const unread = named && unreadRefusal(id, answerKey(named));
        if (unread) return unread;
        const unlook = named && (await unlooked(call, named.question, Array.isArray(named.changes) ? named.changes.map((row) => row.answer) : []));
        if (unlook) return unlook;
        const opposed = await opposes(call);
        if (opposed) return opposed;
        await deps.asChief(reason, () => deps.handlers.intent_answer({ threadId: id, id: answered, words }));
      } else {
        return refuse("The interview takes answer (a branch, with words or null to take the session's take) or approve (the intent written back).");
      }
    } catch (cause) {
      return refuse(messageOf(cause));
    }
    bb.realtime.publish(CHIEF_CHANGED, {});
    return verdict === "approve"
      ? `Agreed the intent in the user's place, and recorded it. Give the user the line ${taskRef(id)}, with what the task will do in one sentence.`
      : "Answered in the user's place, and recorded it. The session keeps the rest of the tree right; you are woken for its next question.";
  }

  /** A stopped landing: run again under Automatic on the chief's child, as the user's Try again does. */
  async function decideLanding({ call, task, onMine, theirs }: Deciding, key: string) {
    const { task: id, decision: verdict, reason } = call;
    if (!onMine) return refuse("The user's Automatic switch is Off, or the task is not your child: a stopped landing is theirs. Bring it with visor_chief_bring.");
    if (theirs(key)) return refuse(THEIRS);
    if (chiefRunStopped(task)) return refuse("The landing you ran again stopped again: it is the user's. Bring it with visor_chief_bring.");
    if (verdict !== "approve") return refuse("A stopped landing takes approve, which lands it again.");
    try {
      await deps.asChief(reason, () => deps.handlers.land_again({ threadId: id }));
    } catch (cause) {
      return refuse(messageOf(cause));
    }
    bb.realtime.publish(CHIEF_CHANGED, {});
    return `The landing runs again, as the user's Try again as it is press does. If it stops again, it goes to the user. Give the user the line ${taskRef(id)}, with why you ran it again in one sentence.`;
  }

  /** A session's question: answered from the user's earlier decision, or under Automatic on the chief's child. */
  async function decideQuestion({ call, each, task, onMine, theirs, earlier }: Deciding) {
    const { task: id, decision: verdict, question, choice, reason } = call;
    const item = each.item;
    if (!question) {
      return refuse(`What waits on that task is "${each.move.text}". ${item?.kind === "question" ? "Name its question." : "It is the user's: bring it with visor_chief_bring."}`);
    }
    const decision = task.decisions.find((one) => one.id === question);
    if (!decision) return refuse(`No question ${question} on thread ${id}. Use the id visor_chief_tasks gives for that task.`);
    if (theirs(itemKey("question", question))) return refuse(THEIRS);
    if (decision.status === "withdrawn") return refuse(`The session withdrew that question: ${decision.why ?? "no reason kept"}.`);
    if (decision.status !== "waiting") return refuse("That question is already answered.");
    if (verdict !== "answer" || choice === null) return refuse("A question takes decision answer, with choice.");
    const mayNot = chiefMayNot(decision, onMine);
    if (mayNot) return refuse(mayNot);
    const option = decision.options[choice];
    if (!option) return refuse(`No option ${choice + 1}.`);
    const unlook = await unlooked(call, decision.question, decision.options.map((one) => one.label));
    if (unlook) return unlook;
    const opposed = await opposes(call);
    if (opposed) return opposed;
    if (!onMine) {
      if (!earlier) return refuse("With the user's Automatic switch Off, answer only from their own earlier decision: give its id as precedent, or bring it.");
      if (!["question", "plan-choice", "typed"].includes(earlier.kind)) {
        return refuse(`A ${earlier.kind} decision is not precedent for a question. Bring it with visor_chief_bring.`);
      }
    }
    let replaces: string | null;
    try {
      replaces = await deps.precedents.replacedWith({ answer: option, precedent: decision.precedent, by: "chief", threadId: id, item: itemKey("question", question) });
    } catch (cause) {
      return refuse(messageOf(cause));
    }
    await deps.notice(
      id,
      {
        title: `The chief answered: ${decision.question}`,
        lines: [
          `The chief answered in the user's place: ${option.label}.`,
          earlier
            ? `It rests on the user's earlier decision ${earlier.id} ("${earlier.question}" -> ${earlier.choice}). ${reason}`
            : `It decides under the user's Automatic switch: ${reason}`,
        ],
        next: "Go on with this answer. The user can take it back; if they do, you are told.",
      },
      { mode: "steer-if-active" },
    );
    await deps.updateTask(id, (latest) => ({
      ...latest,
      decisions: latest.decisions.map((one) =>
        one.id === question
          ? { ...one, status: "answered" as const, answeredBy: "chief" as const, choice, note: null, answeredAt: Date.now() }
          : one,
      ),
    }));
    await deps.remember(id, task, [
      {
        item: itemKey("question", question),
        kind: "question",
        question: decision.question,
        options: decision.options.map((one) => one.label),
        choice: option.label,
        recommended: choice === 0,
        reversible: decision.reversible,
        by: "chief",
        precedent: earlier?.id ?? null,
        replaces,
        reason,
      },
    ]);
    bb.realtime.publish(CHIEF_CHANGED, {});
    return `Answered "${option.label}" and recorded it. Give the user the line ${taskRef(id, question)}, with your reason in one sentence${earlier ? ": the earlier question it rests on, by what it asked" : ""}.`;
  }

  bb.agents.registerTool({
    name: "visor_chief_decide",
    description:
      "Take what waits on a task in the user's place. With their Automatic switch Off: only answer a question a revert undoes, with precedent, the id of the user's own decision in the record (visor_decisions) that answers the same question. With Automatic On: also the intent interview (answer with branch, or none for the branch it asks now, and words or null to take the session's take; approve to agree the intent written back), a question that changes no code, a plan (approve, with choices for its decisions, or send-back with note) a Built report (approve, or send-back with note naming each drift you reject; on a project that lands on main, approve lands it, and its land command may push that main), and a stopped landing (approve runs it again; it stays yours until a run you started stops, which is the user's), from the user's agreed intent and their record. Nothing of a task in a work folder, and a Go, an open, a post, a merge, a one-way question, a Built report that lists a real-system change not made, an answer task's answer and its switch to a change task (Build it) stay the user's: bring them. reason says in one line what in their intent or record decides it. An approve takes no note. But for a stopped landing, " +
      LOOK_RULE +
      " Here precedent is a decision the user took themselves, in force: one of the chief's or a lead's is none. The user sees each of these and can take it back. " +
      GOAL_DESCRIPTION +
      " The record keeps it beside your reason. For a send-back's note: " +
      RULE_DESCRIPTION +
      JUDGING,
    presentation: { label: { pending: "Deciding in the user's place", completed: "Decided in the user's place" } },
    parameters,
    async execute(call, { threadId }) {
      const { task: id } = call;
      const precedent = keptPrecedent(call.precedent);
      const denied = notChief(threadId);
      if (denied) return denied;
      if (call.decision === "approve" && call.note) return refuse(CHIEF_APPROVE_TAKES_NO_NOTE);
      const each = await standingOrGone(id);
      if (!each?.task) return refuse(`No task on thread ${id}.`);
      const leads = partRefusal(each.task);
      if (leads) return refuse(leads);
      if (each.held) return refuse(heldRefusal(each.held));
      if (each.task.setupFailed) return refuse(SETUP_REFUSAL);
      const work = workIsUsers(each.task);
      if (work) return refuse(`What waits on this task is the user's: ${work}. Bring it with visor_chief_bring.`);
      const automatic = await automaticOf(bb);
      // Automatic reaches the chief's own children, the tasks it is woken for: another task's decisions stay the user's.
      const onMine = automatic && each.thread.parentThreadId === store.id();
      // What the user took back is theirs for good; under Automatic, so is what you brought them. Checked on the item decided.
      const kept = await brought();
      const theirs = (key: string) => {
        const one = kept.find((each) => each.threadId === id && each.item === key);
        return one !== undefined && (onMine || one.why === TAKEN_BACK);
      };
      const all = precedent ? await records.all() : [];
      const earlier = all.find((one) => one.id === precedent);
      if (precedent) {
        if (!earlier) return refuse(`No decision ${precedent} in the record. Search with visor_decisions.`);
        if (earlier.by !== "user" || !stands(earlier, all)) {
          return refuse("That decision is not one the user took themselves, or it no longer stands. Only their own decisions in force are precedent.");
        }
      }
      if (earlier?.unpressed) return refuse(unpressedRefusal(earlier.id));
      const served = await readGoal(call.goal);
      if (typeof served === "string") return refuse(served);
      const deciding: Deciding = { call: { ...call, reason: `${call.reason} Goal: ${served.label}.` }, each, task: each.task, onMine, theirs, earlier };
      const item = each.item;
      if (item?.kind === "plan" || item?.kind === "built") return decideArtifact(deciding, { kind: item.kind, key: item.key, version: item.version });
      if (item?.kind === "move" && each.move.ask === "answer") return decideIntent(deciding);
      if (item?.kind === "move" && landingStopped(each.task)) return decideLanding(deciding, item.key);
      return decideQuestion(deciding);
    },
  });
}
