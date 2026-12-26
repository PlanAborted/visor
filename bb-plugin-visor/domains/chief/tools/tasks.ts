// The chief's visor_chief_tasks: every task as the chief reads it, or one task as a summary or in full.
import { z } from "zod";
import { drawnOf, roundNow, waitingRound } from "../../../read/brainstorm.js";
import { awaitsAgreement, currentOf } from "../../../read/interview.js";
import { messageOf, refuse } from "../../../kernel/index.js";
import { NOT_READ, RANK_RULE, timeOf, type Ranked } from "../../../model/index.js";
import { isDeferredHold, isWorking, MoveFact, moveOf } from "../../../read/move.js";
import { automaticOf } from "../state.js";
import { useLine } from "../../../read/tokens.js";
import { chiefAsksOf, isBeside } from "../../../read/beside.js";
import { withBeside } from "../../../read/order.js";
import { askRef } from "./ask.js";
import { openMove, queueOf, saidOf, shownMoveOf, type QueueRow } from "../../../read/queue.js";
import { minutesSince } from "../../ranks/index.js";
import { notesLeftOut, numbered } from "../instructions.js";
import { rowSaid } from "../../../read/row.js";
import type { ChiefToolKit } from "./kit.js";
import type { ChiefState, Swarm, Task } from "../../../model/index.js";
import { stepWaits, targetStateOf, TIME_WAIT, ticketUntilText, ticketWaits, unlinkedWaits, untilText, waitOfStep } from "../../../read/waits.js";

/** How visor_chief_tasks names a wait on the plugin's background ticket reads, which no thread ends. */
const READS_END = "the plugin's background ticket reads end";
const READS_REASON = "The session was told to wait for these tickets' reads, and the plugin wakes it once they end.";
/** A commit's short name: git's own default abbreviation. */
const SHORT_COMMIT = 7;
const MS_PER_SECOND = 1000;
/** The flow's times read in minutes: a task's parts run from minutes to days. */
const MS_PER_MINUTE = 60_000;
const minutes = (ms: number) => Math.round(ms / MS_PER_MINUTE);
/** A day's date in ISO form, YYYY-MM-DD: its first ten characters. */
const ISO_DAY_LENGTH = 10;
/** The line the chief writes for what waits on the user: bb draws it from On you when the user reads the message. */
export const ON_YOU_REF = "::on-you";
/** The line the chief writes for a task, or one of its questions: bb draws its status line from its record when the user reads it. */
export const taskRef = (threadId: string, decision: string | null = null) => `::task{id="${threadId}"${decision === null ? "" : ` decision="${decision}"`}}`;
const dayOf = (at: number) => new Date(at).toISOString().slice(0, ISO_DAY_LENGTH);
/** How many of the chief's latest messages to a task a summary keeps: the steer in force and the two before it. */
const TOLD_SHOWN = 3;

/** Where an artifact stands: its version, its status and the user's note, without its body. */
const standing = (artifact: { version: number; status: string; note: string | null } | null) =>
  artifact ? { version: artifact.version, status: artifact.status, note: artifact.note } : null;

/** The round of a brainstorm that stands, for the chief to say where it is; null on a task that runs none. */
function roundOf(interview: Task["interview"]) {
  const last = roundNow(interview);
  return last && { number: last.number, title: last.round.title, scenes: drawnOf(last.round).length, waitsOnUser: waitingRound(interview) !== null, draft: last.round.draft?.purpose ?? null };
}

/**
 * One task as the chief decides on it most often: its move, steps, open questions, where each artifact stands, the
 * report's outcome, drifts and internal choices, and its landing. The grounding, the interview and the artifacts' bodies are left out:
 * SHOP-13's whole record passed 100,000 characters (2026-12-08), more than the chief's tool output holds.
 */
function summaryOf(task: Task) {
  return {
    kind: task.kind,
    keys: task.keys,
    // Comments and attachments are counted here and given whole on full true, as the summary stays small.
    tickets: task.tickets.map((ticket) => ({
      key: ticket.key,
      summary: ticket.summary,
      status: ticket.status,
      problem: ticket.problem,
      notTaken: ticket.notTaken,
      comments: ticket.comments.length,
      attachments: ticket.attachments.length,
    })),
    intent: task.intent,
    brief: task.brief,
    interview: task.interview ? { current: currentOf(task.interview)?.id ?? null, awaitsAgreement: awaitsAgreement(task.interview), round: roundOf(task.interview) } : null,
    steps: task.steps.map((step, index) => ({ number: index + 1, title: step.title, owner: step.owner, state: step.state, note: step.note, proof: step.proof, waitsOn: step.waitsOn, afterLanding: step.afterLanding })),
    openQuestions: task.decisions.filter((decision) => decision.status === "waiting"),
    plan: standing(task.plan),
    built: task.built
      ? {
          ...standing(task.built),
          outcome: task.built.body.outcome,
          drifts: task.built.body.drifts,
          internals: task.built.body.internals,
          unverified: task.built.body.unverified,
          notDone: task.built.body.notDone,
          followUps: task.built.body.followUps,
        }
      : null,
    // A stopped or blocked landing's detail is its reason and the land command's last lines.
    land: task.land ? { state: task.land.state, tries: task.land.tries, detail: task.land.detail, ranBy: task.land.ranBy } : null,
    answer: task.answer ? { ...standing(task.answer), answer: task.answer.body.answer } : null,
    pulls: standing(task.pulls),
    replies: standing(task.replies),
    outgoing: standing(task.outgoing),
    opened: task.opened,
    told: { count: task.messages.length, latest: task.messages.slice(-TOLD_SHOWN) },
  };
}

/** The whole record of one task, as the user sees it in its panes. */
function fullOf(task: Task) {
  return {
    kind: task.kind,
    keys: task.keys,
    tickets: task.tickets,
    intent: task.intent,
    brief: task.brief,
    // What the brief rests on: the ids each question's rests names.
    grounding: task.grounding,
    interview: task.interview ? { ...task.interview, current: currentOf(task.interview)?.id ?? null, awaitsAgreement: awaitsAgreement(task.interview), round: roundOf(task.interview) } : null,
    steps: task.steps.map((step, index) => ({ number: index + 1, ...step })),
    questions: task.decisions,
    plan: task.plan,
    built: task.built,
    // A stopped or blocked landing's detail is its reason and the land command's last lines.
    land: task.land,
    answer: task.answer,
    replaced: task.replaced,
    pulls: task.pulls,
    replies: task.replies,
    outgoing: task.outgoing,
    slack: task.slack,
    opened: task.opened,
    told: task.messages,
  };
}

/** What a task saved for later waits for first, as the chief reads it, or null. */
function firstOf({ asked }: Task) {
  const first = asked?.first;
  return first ? { text: first.text, on: first.on, metAt: first.metAt === null ? null : new Date(first.metAt).toISOString() } : null;
}

/** The rule that set a task's level, as the chief reads it. */
function ruleText(place: Ranked): string {
  switch (place.rule) {
    case RANK_RULE.blocks:
      return `urgent while others wait on it: ${place.blocks} waits on it`;
    case RANK_RULE.user:
      return "the user's choice";
    case RANK_RULE.chief:
      return "your choice";
    case RANK_RULE.default:
      return "no one set it";
  }
}

/** How the chief reads the picture and acts on it: its instructions name the moment, and this holds the rules for it. */
const READING = `

How you read it.
- says is the sentence of the task's row as the user reads it, but that a reviewer stands by their login and a turn gone quiet is not said, and onWhom, asks and move are read from the same move. rest says why its session rests, once it or you said so: on chief waits for your word, so steer it or bring it.
- notesLeftOut: your oldest notes, whole and under their numbers, that your instructions have no room for: they hold as much as the ones your instructions show.
- may steer: with Automatic On, a steer is out of the user's On you: it reaches them only when you bring it.
- One task's summary is enough for where it stands; add full true for its grounding, interview or an artifact's body, or the plugin's whole read of its tickets, comments and attachments included. To explain what a task is about, read its brief: the problem, what it builds, where it sits and its words.
- flow: read it to see whether setup work shortens the time to landing, and name the part that grows when you tell the user what limits a goal.
- staleWaits: a step here has no waitsOn or waitsOnTicket link and no open visor_wait that holds it: nothing wakes it. The plugin wakes you once when a session rests on one. On another task, steer its session to link that thread in waitsOn. On its own ticket's status, steer it to give waitsOnTicket. On a fact the session can check, steer it to check. On a time, steer it to tie that. ${TIME_WAIT}
- openWaits: every wait the plugin ends by itself: a step's waitsOn, and an act or a step (holds) a session holds with visor_wait until another task lands, closes or marks a step done, or until a time comes (at gives it, with no on and no target). Each other one names where its target stands: open, held, landed, closed or gone. A step's waitsOnTicket waits until one of its task's own tickets reads a status: its ticket gives where that ticket stands as last read, every 30 minutes, and failed, why its latest read failed. A failed read is yours to raise: the wait does not end on its own. A wait with no on, no at and no ticket waits on the plugin's own background reads of the tickets it names: the plugin wakes the session once they end. A held waiter is told once its hold is released.
- slots: the plugin wakes you once a queue, when a run waits for a test slot past 5 minutes, counting only runs of a task other than the holder's. Shorter waits are runs that take turns: leave them. With no holder, the first waiter's task stands as the holder's, as its run takes the slot next. Every waiter's task stands still meanwhile, so judge the queue against the whole picture: a holder that runs far longer than its command needs is stuck, so steer its session to stop it; a queue that holds an urgent task up is set in order with visor_chief_priority, but for a swarm's own slot, whose runs go in the order they came: there, steer the swarm's lead about a stuck holder. Tell the user in one line what holds the queue and what you did.
- priority: a landed, merged or agreed task holds none. A task another open task waits on is urgent by itself while the wait holds, unless the user chose its level, and goes before its waiters: a task a step or a visor_wait waits on, or the task whose last commit passes a red main's check (mains).
- On you holds its items in this order: what is urgent, then what stopped, then what another open task waits on, then the longest wait. An item you may still decide and did not bring comes after all of these. A one-way act never stands before a question of its own task.`;

export function registerTasks(kit: ChiefToolKit): void {
  const { deps, store, notChief, keepRead } = kit;
  const { bb } = deps;
  const { brought, standingOrGone, mayOf } = store;

  /** A line for each part of a swarm's split: where it stands, which its lead acts on. */
  async function partsOf({ split, threads, landed }: Swarm) {
    const line = async (name: string) => {
      const thread = threads[name];
      if (landed.includes(name)) return "in";
      if (!thread) return "not started";
      const each = await standingOrGone(thread);
      return !each || each.thread.archivedAt ? "closed, not in" : each.move.text;
    };
    return Promise.all(split.map(async ({ name }) => ({ part: name, thread: threads[name] ?? null, stands: await line(name) })));
  }

  /** Who waits for a test slot, or no one when the slots cannot be read: the tool's own `slots` says that they were not. */
  const slotWaits = () => deps.ranks.slotWaits().catch((cause) => {
    bb.log.warn(`the slot waits are not read for visor_chief_tasks: ${messageOf(cause)}`);
    return [];
  });
  /** A task's row as On you reads it, with a card its session holds in its thread, as the sidebar does (domains/tasks/notify). */
  async function rowOf(id: string, each: NonNullable<Awaited<ReturnType<typeof standingOrGone>>>, chief: ChiefState) {
    const slot = (await slotWaits()).find((wait) => wait.threadId === id);
    const slotWait = slot ? { holder: slot.holder, since: slot.since } : null;
    const pending = (await bb.sdk.threads.interactions.list({ threadId: id })).some((card) => card.status === "pending");
    return {
      thread: { id, parentThreadId: each.thread.parentThreadId ?? null, hasPendingInteraction: pending, status: each.thread.status },
      task: each.task ?? undefined,
      move: pending ? moveOf(each.task, { working: isWorking(each.thread), pending, archived: false }) : openMove(each.task, id, { ...each.state, slotWait }, chief),
      turn: each.state.turn,
    };
  }
  /** Where a task stands, all from the one move its row shows: who has it, what it asks, and the row's sentence as the user reads it. */
  function standsOf(row: Awaited<ReturnType<typeof rowOf>>, chief: ChiefState) {
    const shown = shownMoveOf(row, chief);
    return {
      onWhom: shown.group === "needs-you" ? "the user" : shown.group,
      says: saidOf(row, chief).say,
      asks: shown.ask,
      move: shown.text,
      // Why its session rests, as it or you said it.
      rest: shown.fact === MoveFact.rests && row.task?.rest ? { on: row.task.rest.on, needs: row.task.rest.needs, why: row.task.rest.why, by: row.task.rest.by } : null,
    };
  }

  bb.agents.registerTool({
    name: "visor_chief_tasks",
    description:
      "Open on the whole picture, then list every task. The picture: each project's goal (purpose, measure, end sign, the date the user set it, what limits it today and the task that owns that limit; endAsked once you asked whether the end sign shows), the time from start to landing over the last 14 days per project in minutes (building, waiting on the user, waiting on others such as a review, checks, another task or a ticket, waiting on the test slot, landing, stops, with the median), and each stale wait: a step that waits on someone or something with no waitsOn link and that no open visor_wait of its task holds, so nothing wakes it. Read the picture before you act on any one item: an act that serves no goal, or a second task on a limit another owns, is the first thing to question. heard lists what happened to your tasks since your last read of this list, oldest first, each given once: a task that landed on main, merged (every pull request), closed (bb archived its thread) or restarted (a turn started after a failed one). None of these starts a turn of yours: read them here, and say them to the user only when they ask or something waits on them. Then every task, first in the order first: its thread, its name, its priority (urgent, normal or later) and the rule that set it (visor_chief_priority sets it), its goal fit and the project it serves, its rank in the order that level, goal fit, nearness to done and age give, each test slot's holder and waiters by task in the order they take it, each with the minutes it has held or waited (a swarm has slots of its own, named by its lead in swarm, whose runs go in the order they came; swarm null is a slot every other task shares), and per repo whether main passes its main check, why not, and which task's last commit fixes it (the tasks there wait on it, so it is urgent unless the user chose its level), whose move it is, what waits, and what you may do with it, and whether the user's Automatic switch is On. yourCards lists each card of your own (visor_chief_ask) that still waits on the user, or whose answer did not reach you yet (answer: act on it, with its id as press): close one that waits and no longer applies. onYou is what the user's On you shows now, your own cards among it: the first item (its task, name, asks and move), how many items wait, and ref, the line you write in a message for what waits on the user, which bb draws from On you when the user reads it. Each task's ref is the line you write for that task (add decision=\"<id>\" for one of its questions): bb draws its status line from its record, so the move and the state here are for your reasoning, never for your words. With task, read that one task instead, as a summary: its intent and brief, steps with proof, open questions with their options, where the plan, the Built report, the answer, the pull request drafts and the replies stand (version, status, the user's note), the report's outcome, drifts, internal choices, what it did not see work (unverified, which you judge like a drift), the real-system changes not made (notDone) and its work for later (followUps), the landing on main (its state, its tries, and on a stop its reason with the land command's last lines), and the latest of your messages to it; read it before you decide, bring or relay anything on it. With full true as well, read the whole record: the grounding, the interview, every question, and the bodies of the plan, the report and the drafts; read it before you decide a plan or a report in the user's place, or when the summary does not answer what you need. may is steer (the plugin sent the session on with this move and it stopped on it again: read why, then steer it with visor_chief_tell or bring it), decide (take it in the user's place with visor_chief_decide, or bring it), or bring (the user's: bring it with visor_chief_bring). asks says what a move on the user asks of them: decide (a press in On you or on the task's page), answer (their own words to a session's question, given in On you or on the task's page), or do (an act of their own, with its press on the task's page). use says the tokens a task that is over used, a swarm's parts with it (null until it is over). cardsBehind lists each own card of a task whose work landed that is not in the board's done list, with the list it is in: a move that missed, or one that waits for another open task on the card; read why before you bring it. held says a held task is stopped, paused or deferred; deferred gives when the user put it off and their words: leave such a task be, never as waiting on them, until their word brings it back; its ::task line says it is deferred. saved says the task was saved for later and never ran; first says what it waits for first (text), the thread that makes it true (on) and when it happened (metAt): with no on, compare the text with heard and the tasks, and tell the user once when it happened. Call it when you are woken and before you answer the user about the tasks." +
      READING,
    presentation: { label: { pending: "Reading the tasks", completed: "Read the tasks" } },
    parameters: z.object({ task: z.string().min(1).nullable().default(null), full: z.boolean().default(false) }),
    async execute({ task: one, full }, { threadId }) {
      const denied = notChief(threadId);
      if (denied) return denied;
      if (one) {
        const each = await standingOrGone(one);
        if (!each?.task) return refuse(`No task on thread ${one}.`);
        const { task } = each;
        keepRead(one, task);
        const chief = await store.state();
        return JSON.stringify(
          { name: each.thread.title, ...standsOf(await rowOf(one, each, chief), chief), waits: each.item?.key ?? null, may: await mayOf(one, each), ...(full ? fullOf(task) : summaryOf(task)) },
          null,
          1,
        );
      }
      const already = await brought();
      const fits = await deps.ranks.fits();
      const projectNames = new Map((await bb.sdk.projects.list()).map((project) => [project.id, project.name] as const));
      const ranked = new Map((await deps.ranks.ranks()).map((each) => [each.threadId, each] as const));
      const rows = [];
      // A step that waits with no waitsOn link, and that no open wait holds: nothing wakes it when what it waits on happens.
      const staleWaits = [];
      // Every wait the plugin ends by itself, a step's waitsOn or one tied with visor_wait, with where its target stands.
      const openWaits = [];
      // Each open task as the user's On you reads it, so onYou names what On you shows first now.
      const queueRows: (QueueRow & { name: string })[] = [];
      // The chief's queue as On you reads it: a move the plugin still sends Claude on with is Claude's, not the user's.
      const chief = await store.state();
      // Top of the order first: a task the order could not read goes last.
      const ids = [...(await deps.openThreads())].sort((a, b) => (ranked.get(a)?.rank ?? Infinity) - (ranked.get(b)?.rank ?? Infinity));
      for (const id of ids) {
        try {
          const each = await standingOrGone(id);
          // A thread that is gone is no task.
          if (!each || each.thread.archivedAt || id === store.id()) continue;
          // A swarm is one task to the chief: its lead's row names each part.
          if (each.task?.part) continue;
          const place = ranked.get(id);
          const taskName = each.thread.title ?? each.task?.keys.join(" ") ?? "(unnamed)";
          const queueRow = { ...(await rowOf(id, each, chief)), name: taskName };
          queueRows.push(queueRow);
          rows.push({
            task: id,
            ref: taskRef(id),
            name: taskName,
            priority: place?.level ?? null,
            priorityRule: place ? ruleText(place) : null,
            rank: place?.rank ?? null,
            fit: fits[id]?.fit ?? null,
            serves: fits[id]?.serves ? (projectNames.get(fits[id].serves) ?? fits[id].serves) : null,
            yourChild: each.thread.parentThreadId === store.id(),
            ...standsOf(queueRow, chief),
            waits: each.item?.key ?? null,
            use: each.move.group === "resting" ? useLine(Object.values(await deps.usesOf([id, ...Object.values(each.task?.swarm?.threads ?? {})]))) : null,
            may: await mayOf(id, each),
            held: each.held,
            resumes: each.task?.hold?.resumes ?? null,
            // The sidebar's move says only "Held by the chief": the reason stays the chief's to read here.
            heldWhy: each.task?.hold?.why ?? null,
            // bb could not set up the task's workspace: bb's reason, which the user needs to recover it.
            setupFailed: each.task?.setupFailed?.reason ?? null,
            // The user's deferral: when, and their words, or null for their press.
            deferred: isDeferredHold(each.task?.hold) ? { at: new Date(each.task.hold.at).toISOString(), quote: each.task.hold.quote, by: each.task.hold.by, ...(each.task.hold.saved ? { saved: true, first: firstOf(each.task) } : {}) } : null,
            brought: already.some((one) => one.threadId === id && one.item === each.item?.key),
            cardsBehind: await deps.cardsBehind(id),
            ...(each.task?.swarm ? { parts: await partsOf(each.task.swarm) } : {}),
          });
          for (const { number, step } of each.task ? unlinkedWaits(each.task) : []) {
            staleWaits.push({ task: id, name: each.thread.title ?? null, step: number, note: step.note, since: step.since ? new Date(step.since).toISOString() : null });
          }
          const name = each.thread.title ?? null;
          for (const { number, step } of stepWaits(each.task ?? { steps: [] })) {
            const target = await deps.waitTarget(step.waitsOn);
            openWaits.push({ task: id, name, step: number, on: step.waitsOn, onName: step.waitsOnName, until: untilText(waitOfStep(target)), reason: step.note, since: step.since ? new Date(step.since).toISOString() : null, target: targetStateOf(target) });
          }
          for (const { number, step } of ticketWaits(each.task ?? { steps: [] })) {
            const ticket = each.task?.tickets.find((one) => one.key === step.waitsOnTicket.key);
            openWaits.push({
              task: id,
              name,
              step: number,
              on: null,
              onName: step.waitsOnName,
              until: ticketUntilText(step.waitsOnTicket),
              reason: step.note,
              since: step.since ? new Date(step.since).toISOString() : null,
              target: null,
              // Where the ticket stands as last read, and why the latest read failed: a failed read is no silent wait.
              ticket: { key: step.waitsOnTicket.key, stands: ticket?.status || null, readAt: ticket?.readAt ? new Date(ticket.readAt).toISOString() : null, failed: ticket?.problem?.startsWith(NOT_READ) ? ticket.problem : null },
            });
          }
          for (const wait of each.task?.waits ?? []) {
            const target = wait.on === null ? null : targetStateOf(await deps.waitTarget(wait.on));
            const at = timeOf(wait);
            openWaits.push({ task: id, name, step: null, on: wait.on, onName: wait.onName, until: untilText(wait), ...(at === null ? {} : { at: new Date(at).toISOString() }), holds: wait.holds, reason: wait.reason, since: new Date(wait.since).toISOString(), target });
          }
          const reads = each.task?.reads;
          if (reads) {
            openWaits.push({ task: id, name, step: null, on: null, onName: reads.keys.join(", "), until: READS_END, reason: READS_REASON, since: new Date(reads.since).toISOString(), target: null });
          }
        } catch (cause) {
          rows.push({ task: id, error: `This task could not be read: ${messageOf(cause)}` });
        }
      }
      const names = new Map(rows.flatMap((row) => ("name" in row ? [[row.task, row.name] as const] : [])));
      // Each repo whose project names a main check: whether main passes it, why not, and which open task's commit does.
      const mains = (await deps.mainHealth()).map((health) => ({
        repo: health.name,
        checkout: health.checkout,
        main: health.commit.slice(0, SHORT_COMMIT),
        passes: health.passed,
        failing: health.passed ? null : health.output,
        fixedBy: health.fixes.filter((fix) => fix.passed).map((fix) => ({ task: fix.threadId, name: names.get(fix.threadId) ?? null, commit: fix.commit.slice(0, SHORT_COMMIT) })),
        readAt: new Date(health.at).toISOString(),
      }));
      // Each heavy-suite slot: who holds it and who waits, in the order they take it, by task.
      const slots = (await deps.ranks.slots().catch((cause) => {
        bb.log.warn(`the slots are not read for visor_chief_tasks: ${messageOf(cause)}`);
        return null;
      }))?.map((run) => ({
        slot: run.slot,
        // The lead of the swarm whose own slot it is; null on the slots every other task shares.
        swarm: run.swarm || null,
        state: run.state,
        task: run.task,
        name: run.name,
        // A run no task holds also shows its folder.
        folder: run.task ? null : run.folder,
        rank: run.task ? (ranked.get(run.task)?.rank ?? null) : null,
        runs: run.command,
        since: new Date(run.since * MS_PER_SECOND).toISOString(),
        // How long it has held the slot, or waited for it.
        minutes: minutesSince(run.since),
      })) ?? "not read: see the plugin's log";
      const goals = Object.entries(await deps.goals.all()).map(([projectId, goal]) => ({
        project: projectNames.get(projectId) ?? projectId,
        purpose: goal.purpose,
        measure: goal.measure,
        endSign: goal.endSign,
        set: dayOf(goal.setAt),
        limit: goal.limit,
        owner: goal.owner,
        ownerName: goal.owner ? (names.get(goal.owner) ?? "closed: no open task owns the limit") : null,
        endAsked: goal.endAskedAt ? dayOf(goal.endAskedAt) : null,
      }));
      const flow = await deps.flow().catch((cause) => {
        bb.log.warn(`the flow is not read for visor_chief_tasks: ${messageOf(cause)}`);
        return null;
      });
      const flows = flow
        ? {
            projects: flow.projects.map((each) => ({
              project: projectNames.get(each.projectId) ?? each.projectId,
              landed: each.tasks,
              medianMinutes: minutes(each.median),
              minutes: Object.fromEntries(Object.entries(each.parts).map(([part, ms]) => [part, minutes(ms)])),
            })),
            slotUnreadOn: flow.unreadHosts,
          }
        : "not read: see the plugin's log";
      const queued = queueOf(queueRows, chief, ranked);
      const waits = withBeside(queued, chiefAsksOf(chief), queueRows, ranked);
      const first = waits[0];
      const onYou = {
        first: first && isBeside(first) ? { task: null, name: first.name, asks: "decide", move: first.said.say } : first ? { task: first.thread.id, name: first.name, asks: first.move.ask ?? "do", move: rowSaid(first).say } : null,
        waiting: waits.length,
        // The line the chief writes about what waits on the user: bb draws it live, so it never holds a copy that ages.
        ref: ON_YOU_REF,
      };
      const yourCards = (chief?.asks ?? []).filter((ask) => ask.status === "waiting" || (ask.status === "answered" && !ask.told)).map((ask) => ({ id: ask.id, question: ask.question, options: ask.options.map((each) => each.label), answer: ask.status === "answered" ? [ask.choice === null ? null : ask.options[ask.choice]?.label, ask.note].filter(Boolean).join(": ") : null, asked: new Date(ask.askedAt).toISOString(), ref: askRef(ask.id) }));
      // What happened to the tasks since the last read, given once: none of it started a turn of the chief.
      const heard = (await store.takeHeard()).map((each) => ({ task: each.threadId, ref: taskRef(each.threadId), event: each.event, at: new Date(each.at).toISOString() }));
      const carry = store.carry();
      const leftOut = numbered(carry).slice(0, notesLeftOut(carry, store.talk(), deps.always()));
      return JSON.stringify({ notesLeftOut: leftOut, automatic: await automaticOf(bb), crunch: await deps.crunchFolders().catch((cause) => `not read: ${messageOf(cause)}`), goals, flow: flows, staleWaits, openWaits, mains, slots, heard, onYou, yourCards, tasks: rows }, null, 1);
    },
  });
}
