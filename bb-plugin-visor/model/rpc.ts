import { defineRpcContract } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { chiefStateSchema } from "./chief.js";
import { changesSchema, fileSidesSchema } from "./host-contract.js";
import { deferralSchema } from "./deferrals.js";
import { changeNoteSchema, changeStateSchema } from "./change.js";
import { seenSchema } from "./seen.js";
import { slackColleagueSchema, slackPersonSchema, slackTalkReadSchema, slackTalkRowSchema, slackTaskPostSchema, slackTaskSchema, slackThreadPostSchema } from "./slack.js";
import { turnWaitSchema } from "./turns.js";
import { prioritySchema, rankedSchema, taskSlotWaitSchema } from "./rank.js";
import { reactionSchema } from "./interview.js";
import { nowSchema } from "./now.js";
import { overviewSchema } from "./overview.js";
import { recordSchema } from "./records.js";
import { seenTextSchema, diffRepoSchema, leftSchema } from "./repos.js";
import { listedReviewSchema, peerReviewSchema, reviewEventSchema } from "./reviews.js";
import { stepStateSchema } from "./steps.js";
import { taskSchema } from "./task.js";
import { showResultSchema } from "./show.js";

/** What every press on a pane's decision carries: the version the user saw, their verdict and their note. */
const decideInput = z.object({
  threadId: z.string(),
  version: z.number().int(),
  decision: z.enum(["approve", "send-back"]),
  note: z.string().trim().nullable(),
  /** A show the user recorded with the press (domains/show/): its words join the note, its frames go with the message. */
  showId: z.string().regex(/^\d+$/).optional(),
});

// ── Calls between the app and the server ─────────────────────────────────
export const rpcContract = defineRpcContract({
  task_get: { input: z.object({ threadId: z.string() }), output: taskSchema.nullable() },
  tasks_all: { input: z.null(), output: z.record(z.string(), taskSchema) },
  step_set: {
    input: z.object({ threadId: z.string(), index: z.number().int().min(0), state: stepStateSchema }),
    output: taskSchema,
  },
  /** The user's answer to the interview's question, from the Intent sheet: their words, or null to take the session's take. */
  intent_answer: {
    /** `at`: when the question the user read was written, so an answer never lands on one Claude rewrote since; absent on an answer the chief passes on. */
    input: z.object({ threadId: z.string(), id: z.string(), at: z.number().optional(), words: z.string().trim().min(1).nullable(), showId: decideInput.shape.showId }),
    output: taskSchema,
  },
  /**
   * The user's reaction to a round of scenes, from the Brainstorm sheet: a press on any of its scenes, by name, and their words
   * on all of it. `round`: when the round they saw was shown, so a reaction never lands on one Claude drew again since.
   */
  brainstorm_react: {
    input: z.object({
      threadId: z.string(),
      round: z.number(),
      reactions: z.array(z.object({ name: z.string(), reaction: reactionSchema })),
      words: z.string().trim().min(1).nullable(),
      showId: decideInput.shape.showId,
    }),
    output: taskSchema,
  },
  /** The user's yes to the draft under a round, which becomes the intent: `round` is when the one they read was shown. */
  brainstorm_agree: { input: z.object({ threadId: z.string(), round: z.number() }), output: taskSchema },
  /** The user's yes to the intent as the pane showed it: the moment it was written, so a newer one is not agreed blind. */
  intent_agree: { input: z.object({ threadId: z.string(), statedAt: z.number() }), output: taskSchema },
  decision_answer: {
    input: z.object({
      threadId: z.string(),
      id: z.string(),
      /** The option picked, or null for an answer in the user's own words, which note then holds. */
      choice: z.number().int().min(0).nullable(),
      note: z.string().trim().nullable(),
      showId: decideInput.shape.showId,
    }),
    output: taskSchema,
  },
  plan_decide: {
    input: decideInput.extend({ choices: z.array(z.number().int().min(0)) }),
    output: taskSchema,
  },
  /** The user agrees with an answer, which closes its task, or replies to it, which sends it back. */
  answer_decide: {
    input: decideInput,
    output: taskSchema,
  },
  /** The user presses Build this on an answer: a waiting answer's task becomes a change task, and an agreed answer starts a new change task, each building the answer's change. */
  answer_build: {
    input: z.object({ threadId: z.string(), version: z.number().int() }),
    output: taskSchema,
  },
  built_decide: {
    input: decideInput,
    output: taskSchema,
  },
  land_again: { input: z.object({ threadId: z.string() }), output: taskSchema },
  /** The user sends a stopped landing to its session to fix; the plugin lands it again once the session rests. */
  land_fix: { input: z.object({ threadId: z.string() }), output: taskSchema },
  /** The drafts, approved whole or but for those of the repos in leave, or sent back. */
  pulls_decide: {
    input: decideInput.extend({ leave: z.array(z.string()).optional() }),
    output: taskSchema,
  },
  replies_decide: {
    input: decideInput.extend({ kept: z.array(z.boolean()) }),
    output: taskSchema,
  },
  /** Post the drafted message as the user, with the text as the pane shows it after any edit, send it back, or drop it: nothing is sent and no new version is asked for. */
  outgoing_decide: {
    input: decideInput.extend({ decision: z.enum([...decideInput.shape.decision.options, "drop"]), text: z.string() }),
    output: taskSchema,
  },
  /** Post a message the user wrote in a task's Messages tab or on the Messages page, through the task, as the user: a reply in one of the task's Slack threads or a new message in its channel. */
  outgoing_write: {
    input: z.object({ threadId: z.string(), channel: z.string().nullable(), thread: z.string().nullable(), person: z.string().nullable(), text: z.string() }),
    output: taskSchema,
  },
  /** The workspace's people, to find a colleague for a new message, the people list or the @ menu. */
  slack_people: { input: z.object({}), output: z.array(slackPersonSchema) },
  /** The Slack conversations bb received, one per DM, group DM or channel, newest first, for the Messages page and its count. */
  slack_talks: { input: z.object({}), output: z.array(slackTalkRowSchema) },
  /** A conversation bb received, its top-level posts read from Slack as they are now, each with where it went, and the open tasks. */
  slack_conversation: { input: z.object({ channel: z.string() }), output: slackTalkReadSchema },
  /** The posts of a conversation that went to a task, oldest first, each with the posts right before it, and the open tasks. */
  slack_task_conversation: { input: z.object({ threadId: z.string(), channel: z.string() }), output: z.object({ posts: z.array(slackTaskPostSchema), tasks: z.array(slackTaskSchema) }) },
  /** The user moves one top-level post of a conversation, with its thread, to an open task, or to no task (task null). */
  slack_route: { input: z.object({ channel: z.string(), root: z.string(), task: z.string().nullable() }), output: z.object({}) },
  /** The user saw a conversation up to a post, by its ts: it waits on them no more until a colleague posts after it. */
  slack_seen: { input: z.object({ channel: z.string(), ts: z.string() }), output: z.object({}) },
  /** A thread of a conversation bb received, read whole from Slack as it is now, oldest post first. */
  slack_thread: { input: z.object({ thread: z.string() }), output: z.array(slackThreadPostSchema) },
  /**
   * Post a message the user wrote on the Messages page with no task, as the user: into a thread that went to no task,
   * as a new message in a conversation bb received (channel), or as a new DM to a colleague. Its replies reach the chief.
   */
  slack_write: { input: z.object({ thread: z.string().nullable(), channel: z.string().nullable().default(null), person: z.string().nullable(), text: z.string() }), output: z.object({ to: z.string() }) },
  /** The user's people list, as the Messages page shows it. */
  people_list: { input: z.object({}), output: z.array(slackColleagueSchema) },
  /** Add a colleague to the people list, or change their role: the list as it now stands. */
  people_set: { input: slackColleagueSchema, output: z.array(slackColleagueSchema) },
  /** Take a colleague off the people list: the list as it now stands. */
  people_remove: { input: z.object({ id: z.string() }), output: z.array(slackColleagueSchema) },
  /** Whether the Slack link runs on this laptop, so Messages shows. */
  slack_on: { input: z.object({}), output: z.boolean() },
  pulls_refresh: { input: z.object({ threadId: z.string() }), output: taskSchema },
  /** The user's Merge press. head: the commit the card showed them, null when it knew none; the merge is refused when GitHub's head is another. */
  pull_merge: { input: z.object({ threadId: z.string(), repo: z.string(), head: z.string().nullable(), base: z.string().nullable() }), output: taskSchema },
  /** The user's press on how a pull request differs from its draft: keep it as GitHub holds it, or write the draft on it, which is refused when GitHub's text is no longer the one seen. */
  pull_update: { input: z.object({ threadId: z.string(), repo: z.string(), keep: z.boolean(), seen: seenTextSchema }), output: taskSchema },
  /**
   * Close a task: its thread is archived and its session stopped. While a
   * worktree holds work, the close is refused and names it, unless `anyway`.
   */
  task_close: {
    input: z.object({ threadId: z.string(), anyway: z.boolean() }),
    output: z.object({ closed: z.boolean(), left: z.array(leftSchema) }),
  },
  /** Open a closed task again: its thread leaves bb's archive, and its work goes on where it stood. */
  task_open: { input: z.object({ threadId: z.string() }), output: z.null() },
  /** The user's Defer press: the task reads Deferred, off On you, until their word brings it back. */
  task_defer: { input: z.object({ threadId: z.string() }), output: taskSchema },
  /** The user's press that brings back a task saved for later: its ask goes to its session, which starts. */
  task_take_up: { input: z.object({ threadId: z.string() }), output: z.object({ ok: z.boolean() }) },
  /** What the panes say before an act: where the task's tickets go at open and at merge, empty when they stay. */
  config: {
    input: z.object({ threadId: z.string() }),
    output: z.object({ openedStatus: z.string(), mergedStatus: z.string() }),
  },
  /** An answer's document, read from the thread's storage folder, for the Answer sheet to draw whole. */
  answer_document: {
    input: z.object({ threadId: z.string() }),
    output: z.object({ root: z.string(), file: z.string(), text: z.string() }),
  },
  /** Where a thread's proof files live, for the pane to show them. */
  storage_root: { input: z.object({ threadId: z.string() }), output: z.object({ root: z.string() }) },
  /** A repo's changes, by its path among the task's repos: the range is the task's record. */
  repo_changes: {
    input: z.object({ threadId: z.string(), path: z.string() }),
    output: changesSchema,
  },
  /** One changed file of such a repo, whole: as it was at `was` and as it is at `now`, which differ when it was renamed. */
  file_sides: {
    input: z.object({ threadId: z.string(), path: z.string(), was: z.string().min(1), now: z.string().min(1) }),
    output: fileSidesSchema,
  },
  /** The repos whose diff the task shows: once landed or merged, what it put on main; else the thread's own first, then the linked ones. */
  task_repos: { input: z.object({ threadId: z.string() }), output: z.array(diffRepoSchema) },
  /** The chief: its thread, what it brought to the user, and the kinds it may decide by precedent. */
  chief_get: { input: z.null(), output: chiefStateSchema },
  /** The user's press on a card of the chief's own: the option picked, or null for their own words, which note then holds. */
  chief_answer: { input: z.object({ id: z.string(), choice: z.number().int().min(0).nullable(), note: z.string().trim().nullable() }), output: z.object({ ok: z.boolean() }) },
  /** The user takes back a press of their own, until Claude finished what it set off. */
  decision_take_back: { input: z.object({ recordId: z.string() }), output: z.object({ ok: z.boolean() }) },
  /** Take back a decision the chief took in the user's place: the question opens again. */
  chief_overrule: { input: z.object({ recordId: z.string() }), output: z.object({ ok: z.boolean() }) },
  /** The user's Hold in a task's menu: the task pauses at a safe point, as the chief's hold does, until their word resumes it. */
  task_hold: { input: z.object({ threadId: z.string() }), output: z.object({ ok: z.boolean() }) },
  /** The user's press on the Automatic switch, in the chief thread's header or a task page's title bar. */
  chief_automatic: { input: z.object({ on: z.boolean() }), output: z.object({ ok: z.boolean() }) },
  /** Whether bb notifies the user at all: on while any of its three channels (phone, desktop, web) is on. */
  notifications_get: { input: z.null(), output: z.object({ on: z.boolean() }) },
  /** The user's press on the notifications switch, beside Automatic: every channel off, or every channel on. */
  notifications_set: { input: z.object({ on: z.boolean() }), output: z.object({ on: z.boolean() }) },
  /** The pull requests that ask for the user's review, with their drafted reviews. */
  reviews_list: {
    input: z.object({ refresh: z.boolean() }),
    output: z.object({ reviews: z.array(listedReviewSchema), problems: z.array(z.string()) }),
  },
  /** Start a session that reads the pull request and drafts the review. */
  review_draft: { input: z.object({ url: z.string() }), output: listedReviewSchema },
  /** Submit the review to GitHub in the user's name: their press, twice. */
  review_submit: {
    input: z.object({
      url: z.string(),
      event: reviewEventSchema,
      body: z.string().trim(),
      /** The draft the user read, by its sign (signOf): another one is refused. */
      draft: z.string(),
      /** Which drafted comments go with it, by index. */
      kept: z.array(z.boolean()),
    }),
    output: peerReviewSchema,
  },
  /** The decision record, newest first. */
  records_all: { input: z.null(), output: z.array(recordSchema) },
  /** Every thread the user set aside, by its id. */
  deferrals_all: { input: z.null(), output: z.record(z.string(), deferralSchema) },
  /** Set a thread aside until a date: the right-click menu's Defer. */
  defer_set: { input: z.object({ threadId: z.string(), until: z.number().int() }), output: deferralSchema },
  /** Bring a thread back now: the right-click menu's Undefer. */
  defer_clear: { input: z.object({ threadId: z.string() }), output: z.null() },
  /** Which asks of each task the user looked at, by its thread. */
  seen_all: { input: z.null(), output: z.record(z.string(), seenSchema) },
  /** The user looks at these asks of a task; `waits` names every ask it has now. */
  seen_set: { input: z.object({ threadId: z.string(), keys: z.array(z.string()), waits: z.array(z.string()) }), output: z.null() },
  /** What the user did on the page of a task's change. */
  change_state: { input: z.object({ threadId: z.string() }), output: changeStateSchema },
  /** The user opened this file of the change; `mark` says what its change is now. */
  change_read: { input: z.object({ threadId: z.string(), repo: z.string().min(1), path: z.string().min(1), mark: z.string().min(1) }), output: z.null() },
  /** The user keeps a note on a line of the change, until they send or remove it. */
  change_note: { input: z.object({ threadId: z.string(), note: changeNoteSchema.omit({ id: true }) }), output: z.null() },
  change_unnote: { input: z.object({ threadId: z.string(), id: z.string() }), output: z.null() },
  /** Every note kept goes at once, as the user's words, to the task's session, or to the chief once the task ended. */
  change_send: { input: z.object({ threadId: z.string() }), output: z.null() },
  /** When the user left before this visit, on any device; null in their first one. */
  visit_left: { input: z.null(), output: z.number().nullable() },
  /** The user touches a window that is in view. */
  visit_touch: { input: z.null(), output: z.null() },
  /** Every open task's level and place, 1 first. */
  ranks_all: { input: z.null(), output: z.array(rankedSchema) },
  /** Why the next turn of each open task's session waits: a retry, a place among the sessions that run, the laptop's sleep. */
  turn_waits: { input: z.null(), output: z.array(turnWaitSchema) },
  /** Each task that waits for a heavy-suite slot, from a new read of the slots, which also tells the chief of a queue. */
  slot_waits: { input: z.null(), output: z.array(taskSlotWaitSchema) },
  /** What works on each of these threads now, folded from its events by the host: a row at work's view and the sidebar draw it. */
  sessions_now: { input: z.object({ threadIds: z.array(z.string()) }), output: z.record(z.string(), nowSchema) },
  /** The tokens each of these threads used; null for one whose use is not known. */
  token_uses: { input: z.object({ threadIds: z.array(z.string()) }), output: z.record(z.string(), z.number().nullable()) },
  /** What the Overview page reads past the tasks: main's health per repo, the providers' usage, the tasks of the week. */
  overview_get: { input: z.null(), output: overviewSchema },
  /** Start a show on the Mac for a thread: show-tell's pill shows, and it records into the thread's storage. */
  show_start: { input: z.object({ threadId: z.string() }), output: z.object({ showId: z.string() }) },
  /** A show's result once it ended, after a wait of up to a minute; null while it still records or processes. */
  show_wait: {
    input: z.object({ threadId: z.string(), showId: z.string().regex(/^\d+$/) }),
    output: z.object({ result: showResultSchema.nullable() }),
  },
  /** Send a sent show to its thread as the user's message: what they typed in the composer, then the show's words and frames. */
  show_send: {
    input: z.object({ threadId: z.string(), showId: z.string().regex(/^\d+$/), note: z.string().trim().nullable() }),
    output: z.null(),
  },
  /** Set a task's priority as the user: the right-click menu's Urgent, Normal and Later. */
  priority_set: { input: z.object({ threadId: z.string(), level: prioritySchema }), output: z.null() },
});

/** What a handler of the contract is given: the method's input, once its schema parsed it. */
export type RpcInput<Method extends keyof typeof rpcContract> = z.output<(typeof rpcContract)[Method]["input"]>;

export const TASKS_CHANGED = "tasks-changed";
export const RECORDS_CHANGED = "records-changed";
export const CHIEF_CHANGED = "chief-changed";
export const REVIEWS_CHANGED = "reviews-changed";
/** The chief's record of its Slack threads changed: the Messages page reads its conversations again. */
export const SLACK_CHANGED = "slack-changed";
export const DEFERRALS_CHANGED = "deferrals-changed";
/** The user looked at an ask: every device draws its mark quiet. */
export const SEEN_CHANGED = "seen-changed";
/** The user read a file of a task's change, or left a note on it: every device draws it. */
export const CHANGE_CHANGED = "change-changed";
/** The user came back after a while: "since you left" counts from another moment. */
export const VISIT_CHANGED = "visit-changed";
export const RANKS_CHANGED = "ranks-changed";
/** A read of the heavy-suite slots found other waits: the sidebar reads them again. */
export const SLOTS_CHANGED = "slots-changed";
/** Why a session's next turn waits changed with no change of bb's own state of the thread: the app reads the waits again. */
export const TURNS_CHANGED = "turns-changed";
/** What works on a thread now changed (its payload names the thread): the page reads it again. */
export const NOW_CHANGED = "now-changed";
