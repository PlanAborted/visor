// Taking a decision back: the user's own press, or what the chief decided in their place. The decision waits on the user
// again, as if nobody had taken it, and withdraw.ts then withdraws what was written after it. A one-way act (a command,
// a landing, a pull request opened or merged, a message sent) is never taken back: what it did stands outside visor.
import { INTENT_ITEM, itemKey, parseItem, type DecisionRecord, type Task } from "../model/index.js";
import { agreeKey, answerKey, reactKey } from "./asks.js";
import { brainstormRuns, roundNow } from "./brainstorm.js";
import { AGREED_BY_CHIEF } from "./interview.js";
import { hasLanded } from "./move.js";
import { buildStageOf } from "./workflow.js";

/** What of a decision's record tells what it reopens. */
export type Taken = Pick<DecisionRecord, "kind" | "item" | "by" | "choice">;

/** The kinds of record a press that is taken back opens again; a plan's choices and a report's departures go with them, and Decided for you hides them. */
const GROUP: Partial<Record<DecisionRecord["kind"], string>> = { plan: "plan", built: "built" };

/**
 * What the task becomes once the user takes back a decision, the chief's or their own: the decision waits on
 * them again, under key (the item On you shows), and waits says where. task is null when the task
 * moved on since (a newer version, an answer given again); refusal says why it cannot be taken back.
 */
export function reopen(task: Task, record: Taken & { question?: string }): { task: Task | null; key: string; waits: string; refusal: string | null } {
  const none = { task: null, key: "", waits: "", refusal: null };
  const { by } = record;
  const { kind: what, id: which } = parseItem(record.item ?? "");
  switch (GROUP[record.kind] ?? record.kind) {
    case "question": {
      // A record kept before items were recorded names its question only by its words.
      const decision = task.decisions.find(
        (each) => each.answeredBy === by && each.status === "answered" && each.command === null && each.toChange === null && (record.item ? each.id === which : each.question === record.question),
      );
      if (!decision) return none;
      return {
        task: {
          ...task,
          decisions: task.decisions.map((each) =>
            each.id === decision.id ? { ...each, status: "waiting" as const, answeredBy: null, choice: null, note: null, answeredAt: null } : each,
          ),
        },
        key: itemKey("question", decision.id),
        waits: "The question is open again on the task's page.",
        refusal: null,
      };
    }
    case "plan":
      if (task.plan?.by !== by || task.plan.status === "waiting" || what !== "plan" || String(task.plan.version) !== which) return none;
      return {
        task: { ...task, plan: { ...task.plan, status: "waiting", by: "user", note: null } },
        key: itemKey("plan", task.plan.version),
        waits: `The plan waits on me again in the ${buildStageOf(task)} stage.`,
        refusal: null,
      };
    case "built":
      if (task.built?.by !== by || task.built.status === "waiting" || what !== "built" || String(task.built.version) !== which) return none;
      if (task.land && task.land.state !== "stopped") {
        return { ...none, refusal: "That report landed on main, or is landing: a press cannot take a landing back. Ask the chief for a revert." };
      }
      return {
        task: { ...task, built: { ...task.built, status: "waiting", by: "user", note: null }, land: null },
        key: itemKey("built", task.built.version),
        waits: "What was built waits on me again in the Evaluate stage.",
        refusal: null,
      };
    case "intent": {
      const interview = task.interview;
      if (!interview) return none;
      if (what === INTENT_ITEM) {
        if (!interview.agreed || (interview.agreed.quote === AGREED_BY_CHIEF) !== (by === "chief")) return none;
        return { task: { ...task, interview: { ...interview, agreed: null } }, key: agreeKey(interview.statedAt), waits: "The intent waits for my yes in the Intent stage.", refusal: null };
      }
      if (what === "round") {
        // Only the last round can wait again: once Claude showed the next one, what it was drawn from stands.
        const last = roundNow(interview);
        if (!interview.brainstorm || !last || String(last.round.shownAt) !== which || last.round.reactedAt === null) return none;
        // The yes to its draft ended the brainstorm, and stands until a later one replaced the intent it agreed.
        const yes = last.round.agreed && interview.agreed?.at === last.round.reactedAt;
        if (!brainstormRuns(interview) && !yes) return none;
        const rounds = [...interview.brainstorm.rounds.slice(0, -1), { ...last.round, reactedAt: null, agreed: false }];
        // A question asked on the agreed intent goes with it: the round asks in its place.
        const branches = interview.branches.map((each) => (each.state === "open" && each.whose === "user" ? { ...each, state: "dropped" as const, answer: "You took back what it rested on.", settledAt: Date.now() } : each));
        const before = yes ? { understanding: null, statedAt: null, agreed: null, branches } : {};
        return { task: { ...task, interview: { ...interview, ...before, brainstorm: { endedAt: null, rounds } } }, key: reactKey(last.round.shownAt), waits: "The round waits for me again in the Brainstorm stage.", refusal: null };
      }
      const branch = interview.branches.find(
        (each) => what === "branch" && each.id === which && each.state === "answered" && each.answeredBy === by && each.answer === record.choice,
      );
      if (!branch) return none;
      // Its answer goes, and so does the agreement built on it: the tree changed.
      return {
        task: {
          ...task,
          interview: {
            ...interview,
            agreed: null,
            changedAt: Date.now(),
            branches: interview.branches.map((each) =>
              each.id === branch.id ? { ...each, state: "open" as const, answer: null, settledAt: null, answeredBy: null } : each,
            ),
          },
        },
        key: answerKey(branch),
        waits: "That question of the interview is open again in the Intent stage.",
        refusal: null,
      };
    }
    // An answer agreed closed its task, and one that became a change went on as one: only a reply is taken back.
    case "answer":
      if (task.answer?.status !== "sent-back" || what !== "answer" || String(task.answer.version) !== which) return none;
      return { task: { ...task, answer: { ...task.answer, status: "waiting", note: null } }, key: itemKey("answer", task.answer.version), waits: "The answer waits on me again.", refusal: null };
    default:
      return none;
  }
}

/** Whether an answer a swarm's lead gave its part is still open to change: a revert undoes it, and the lead did not take the part's work in. */
const leadsToChange = (task: Task, record: DecisionRecord): boolean => record.kind === "question" && record.reversible !== false && task.built?.status !== "approved" && !hasLanded(task);

/** Whether the user can still take back what the chief, or a swarm's lead, decided for them: its task is open, and nothing came after it that a press cannot undo. */
export const overrules = (task: Task | null | undefined, record: DecisionRecord): boolean =>
  !record.overruled && !!task && !task.finished && (record.by === "chief" || (record.by === "lead" && leadsToChange(task, record))) && reopen(task, record).task !== null;

/**
 * A question of a part whose answer the user took back, as its lead's record asks it: the user answers it there, once,
 * under the swarm's name. It keeps the id it has on the part, by which the lead's decision is held to their answer
 * (tookBack). The facts it rests on are the part's own, so it names none.
 */
export function askedAgain(lead: Task, part: { task: Task; name: string }, record: Taken, now: number): Task {
  const { id } = parseItem(record.item ?? "");
  const asked = part.task.decisions.find((each) => each.id === id)!;
  const again = { ...asked, part: part.name, rests: [], precedent: null, phase: null, whyNow: `You took back the lead's answer, "${record.choice}".`, askedAt: now };
  return { ...lead, decisions: [...lead.decisions.filter((each) => each.id !== id), again] };
}

/** The lead's record of a question of a part whose answer the user took back, so the next one is theirs; undefined when they took back none. */
export const tookBack = (lead: Task, part: string, questionId: string) => lead.decisions.find((each) => each.id === questionId && each.part === part);

/**
 * The lead with each question the user took back withdrawn once it ended on the part itself, or once its part closes
 * (`closes`); the same lead when none is. Only such a question holds the same id on both records.
 */
export function withoutAsked(lead: Task, part: { task: Task; name: string }, closes = false): Task {
  const over = (each: Task["decisions"][number]) =>
    each.part === part.name && each.status === "waiting" && part.task.decisions.some((own) => own.id === each.id && (closes || own.status !== "waiting"));
  if (!lead.decisions.some(over)) return lead;
  return { ...lead, decisions: lead.decisions.map((each) => (over(each) ? { ...each, status: "withdrawn" as const, why: `It no longer waits in ${part.name}.` } : each)) };
}

/** Whether the work is handed over: a report or an answer beyond the one decided, or anything on GitHub. */
const handedOver = (task: Task, item: string | null): boolean =>
  (["built", "answer"] as const).some((kind) => {
    const artifact = task[kind];
    return artifact !== null && artifact.status !== "sent-back" && artifact.status !== "withdrawn" && itemKey(kind, artifact.version) !== item;
  }) || task.pulls !== null || task.opened.length > 0;

/**
 * Why a press of the user's is no longer theirs to take back, or null while it is: Claude finished what it set off, or
 * the user confirmed that it cannot be undone. The page offers no press then, and the server refuses one that comes late.
 */
export function setsOff(task: Task | null, record: Taken & Pick<DecisionRecord, "reversible">): string | null {
  if (record.kind === "question" && record.reversible === false) return "You confirmed that this answer cannot be undone.";
  const over = "Claude finished what it set off: tell Claude what to change instead.";
  if (!task || task.finished || handedOver(task, record.item)) return over;
  const again = reopen(task, record);
  return again.refusal ?? (again.task ? null : over);
}

/** The user's last press on a task that still waits to be taken back or stands: what they decided on this item, at this time or after. */
export function pressedOn(records: readonly DecisionRecord[], threadId: string, item: string, since: number): DecisionRecord | null {
  return records.filter((record) => record.by === "user" && record.threadId === threadId && record.item === item && record.at >= since).sort((one, other) => other.at - one.at)[0] ?? null;
}
