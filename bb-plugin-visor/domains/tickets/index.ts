// The tickets domain: a task's tickets as the tracker holds them. It reads them, takes them in a folder whose
// project sets takeTicket, creates a keyless change task's card where it sets createTicket and writes its
// description from the brief and the agreed intent, moves them forward
// after the user opens or merges, posts the QA plan once all merged, and moves a task's own card to done once the
// task ended: at its landing, its merge, a mechanic task's finish, and its close.
import { z } from "zod";
import { NO_TRACKER, hostContract, jiraUrl, NOT_READ, rpcContract, ticketStatusesSchema, type HostClient, type Task, type Tracker } from "../../model/index.js";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { allMerged, hasEnded, hasLanded, stoppedShort } from "../../read/move.js";
import { draftsOf } from "../../read/asks.js";
import { cardTextOf } from "../../read/card.js";
import { code, RETRY_MS, serial, short, type Command, type Kernel, type Notice } from "../../kernel/index.js";
import type { Settings } from "../settings/index.js";
import type { Tasks } from "../tasks/index.js";

export interface TicketsDeps {
  host: HostClient;
  projectOf: Settings["projectOf"];
  /** The ticketStatuses setting, as the user set it. */
  ticketStatuses: () => Promise<string>;
  /** The machine a thread runs on, from its storage: known for an archived thread too, whose environment holds no folder. */
  hostOf: (threadId: string) => Promise<string>;
  readTask: Tasks["readTask"];
  openThreads: Tasks["openThreads"];
  updateTask: Tasks["updateTask"];
  requireTask: Tasks["requireTask"];
  outward: Kernel["outward"];
  notice: Kernel["notice"];
  /** How a fault, or a notice about a task, reaches the chief (the chief domain), or null before it loads. */
  chief: () => { fault(text: string): Promise<void>; notify(threadId: string, content: Notice): Promise<void>; merged(threadId: string): Promise<void> } | null;
  /** A thread's title in bb, and setting it. */
  titleOf: (threadId: string) => Promise<string>;
  retitle: (threadId: string, title: string) => Promise<void>;
}

/** How long one write to a ticket may run: several tracker calls in a row, the write and its read back, each over the network. */
const TRACKER_WRITE_MS = 120_000;

/**
 * How long one read of a ticket may run, past bb's default of 30 s for a host call. acli answered a view in 1 to 28 s
 * on 2026-12-09, the wait on Jira's side, and an older acli hung past 120 s on 2026-11-09.
 */
const TRACKER_READ_MS = 120_000;

/**
 * How long a tool call waits for the reads it asked for before it answers that they go on in the background:
 * 3 of 4 acli views timed on 2026-12-09 ended within 12 s.
 */
const READ_WAIT_MS = 15_000;

/** A ticket as one read through the tracker returns it. */
export type TicketRead = z.output<(typeof hostContract)["ticketRead"]["output"]>;

/** The title of the notice that a thread's background reads of its tickets ended. */
const READS_ENDED = "The plugin's background reads of tickets ended";

/** The title of the notice that the tracker never did what a task's start asked of it. */
const START_FAILED = "The tracker failed at a task's start";

/** The landed task that covered a task the chief archives, by its thread, and the chief's reason. */
export interface Cover {
  by: string;
  why: string;
}

/** A Trello card's url, whose part after /c/ is the short link trelly takes as the card's id. */
const TRELLO_SHORT_LINK = /^https:\/\/trello\.com\/c\/([A-Za-z0-9]+)(?:\/|$)/;

export function createTickets(bb: BbPluginApi, deps: TicketsDeps) {
  const { host, projectOf, hostOf, updateTask, requireTask, outward } = deps;
  /** Each thread's tracker work at its start, one run at a time: a second visor_begin waits for the card the first creates. */
  const turn = serial();
  /** The last read of each ticket that succeeded, and when it ended, by thread and key, kept in memory: a restart costs one more read. */
  const stored = new Map<string, { read: TicketRead; at: number }>();
  /** Why the last read of a ticket failed, by thread and key, until a read of it succeeds. */
  const failedReads = new Map<string, string>();
  /** The keys each thread reads in the background now, and the thread's last read run, which ends after the others. */
  const reading = new Map<string, Set<string>>();
  const lastRun = new Map<string, Promise<void>>();
  /** The threads told to call again once their background reads end. */
  const waiting = new Set<string>();
  /** Each thread's background reads, one run at a time, as acli reads one ticket at a time. */
  const readTurn = serial();
  const readId = (threadId: string, key: string) => `${threadId} ${key}`;

  /**
   * The order a ticket moves in. It only ever moves forward, and only between two statuses of this list:
   * Jira gives no order of a project's workflow, so a status outside it may lie past the target.
   */
  const STAGES = ["to do", "in progress", "in review", "merged", "ready for qa", "done"];
  const stageOf = (status: string) => STAGES.indexOf(status.trim().toLowerCase());
  const comesBefore = (from: string, to: string) => stageOf(from) >= 0 && stageOf(from) < stageOf(to);
  /** The tracker of a thread's project, or null when the project names none. */
  async function trackerOrNone(threadId: string): Promise<Tracker | null> {
    return (await projectOf(threadId))?.tracker ?? null;
  }
  /** The tracker a ticket is read through. A project that names none reads no ticket, and says so. */
  async function trackerOf(threadId: string): Promise<Tracker> {
    const tracker = await trackerOrNone(threadId);
    if (!tracker) throw new Error(NO_TRACKER);
    return tracker;
  }
  /** The Jira tracker of a thread's project: the only kind whose tickets the plugin moves and comments on. */
  async function jiraOf(threadId: string): Promise<Extract<Tracker, { kind: "jira" }> | null> {
    const tracker = await trackerOrNone(threadId);
    return tracker?.kind === "jira" ? tracker : null;
  }
  /** Where a thread's tickets move at open and at merge: nowhere, unless its project's tracker is Jira. */
  async function statusesToMoveTo(threadId: string): Promise<{ opened: string; merged: string }> {
    if (!(await jiraOf(threadId))) return { opened: "", merged: "" };
    const ticketStatuses = await deps.ticketStatuses();
    try {
      const parsed = ticketStatusesSchema.parse(JSON.parse(ticketStatuses));
      return parsed;
    } catch {
      throw new Error("The plugin's ticketStatuses setting is not JSON with opened and merged");
    }
  }

  /**
   * Read each ticket of the task from the tracker, each read given timeoutMs. A ticket that cannot be read keeps what
   * was known, with the reason. A take's note comes from the record as it is at the write, as a take may land meanwhile.
   */
  async function refreshTickets(threadId: string, task: Task, timeoutMs = TRACKER_READ_MS): Promise<Task> {
    if (task.keys.length === 0) return task;
    const tickets: Task["tickets"] = [];
    for (const key of task.keys) {
      const known = task.tickets.find((each) => each.key === key);
      let tracker: Tracker | null = null;
      try {
        tracker = await trackerOrNone(threadId);
        const read = await readTicket(threadId, key, timeoutMs, true);
        tickets.push({ key, summary: read.summary, status: read.status, text: read.text, url: read.url, links: read.links, comments: read.comments, attachments: read.attachments, problem: null, notTaken: known?.notTaken ?? null, readAt: Date.now() });
      } catch (cause) {
        tickets.push({
          key,
          summary: known?.summary ?? "",
          status: known?.status ?? "",
          text: known?.text ?? "",
          // A Jira key opens on its site even when the read fails.
          url: known?.url ?? (tracker?.kind === "jira" && tracker.site ? jiraUrl(tracker.site, key) : null),
          problem: `${NOT_READ}${short(cause)}`,
          notTaken: known?.notTaken ?? null,
          readAt: known?.readAt ?? null,
          links: known?.links ?? [],
          comments: known?.comments ?? [],
          attachments: known?.attachments ?? [],
        });
      }
    }
    return updateTask(threadId, (latest) => ({
      ...latest,
      tickets: tickets.map((each) => ({ ...each, notTaken: latest.tickets.find((known) => known.key === each.key)?.notTaken ?? each.notTaken })),
    }));
  }

  /**
   * The tickets of a change task whose text a criterion can quote. A project that names no tracker reads none,
   * and a ticket read with an empty description holds nothing to quote. fresh reads each again first, so the
   * quotes being written meet the ticket as it stands, or as last read when that read outlasts the call's wait; a
   * ticket never read, or whose read failed, says why.
   */
  async function quotableTickets(threadId: string, task: Task, fresh: boolean): Promise<Task["tickets"] | string> {
    if (task.kind !== "change" || task.keys.length === 0 || !(await trackerOrNone(threadId))) return [];
    const reads = fresh ? await storedReads(threadId, task.keys, task.keys) : null;
    if (typeof reads === "string") return reads;
    const tickets = task.tickets.map((each) => {
      const read = reads?.get(each.key);
      return read ? { ...each, summary: read.summary, status: read.status, text: read.text, url: read.url, links: read.links, comments: read.comments, attachments: read.attachments, problem: null } : each;
    });
    // The description the plugin wrote on the task's own card restates the task: it is no ticket's ask to quote.
    const card = task.cardText;
    return tickets.filter((each) => each.text !== "" && !(card?.key === each.key && card.text === each.text));
  }

  /**
   * In a project that sets takeTicket, each ticket a change task starts on becomes the user's
   * and in progress, with no press. An answer or mechanic task changes no repo, so it takes none. The host
   * reads both writes back; a ticket someone else holds, or a write that fails, says why on the ticket.
   */
  async function takeTickets(threadId: string, task: Task): Promise<Task> {
    return (await takeEach(threadId, task, [])).task;
  }

  /**
   * Take each ticket, trying a take the tracker failed again after each of waits: a take reads the ticket back, so a
   * second try of one that applied changes nothing. It gives the task and the tickets the tracker never took, with why.
   */
  async function takeEach(threadId: string, task: Task, waits: readonly number[]): Promise<{ task: Task; failed: Map<string, string> }> {
    const failed = new Map<string, string>();
    if (task.kind !== "change" || task.keys.length === 0) return { task, failed };
    const project = await projectOf(threadId);
    const tracker = project?.tracker;
    if (!project?.takeTicket || !tracker) return { task, failed };
    const hostId = await hostOf(threadId);
    const notTaken = new Map<string, string>();
    for (const key of task.keys) {
      for (const wait of [...waits, null]) {
        try {
          const take = await outward("ticketTake", threadId, () => host.call("ticketTake", { key, tracker }, { hostId, timeoutMs: TRACKER_WRITE_MS }));
          if (take.taken) notTaken.delete(key);
          else notTaken.set(key, take.note);
          failed.delete(key);
          break;
        } catch (cause) {
          notTaken.set(key, `Not taken: ${short(cause)}`);
          failed.set(key, short(cause));
          if (wait !== null) await new Promise((resolve) => setTimeout(resolve, wait));
        }
      }
    }
    await refreshTickets(threadId, task);
    const taken = await updateTask(threadId, (latest) => ({
      ...latest,
      tickets: latest.tickets.map((each) => ({ ...each, notTaken: notTaken.get(each.key) ?? null })),
    }));
    return { task: taken, failed };
  }

  /**
   * Take a change task's tickets that still read to do, the first stage, when its session starts a step: a task begun
   * before its project set takeTicket left them there. A ticket past to do is taken already, or moved on by hand. It
   * never fails the step: what goes wrong shows on the ticket.
   */
  async function takeStale(threadId: string): Promise<void> {
    const task = await deps.readTask(threadId);
    if (!task?.tickets.some((each) => stageOf(each.status) === 0)) return;
    await takeTickets(threadId, task).catch((cause: unknown) => bb.log.warn(`tickets of ${threadId} not taken at a step's start: ${short(cause)}`));
  }

  /**
   * Move each ticket of the task forward to a status. It follows an act the
   * user took (opening, merging), reads the ticket first, and never fails the act:
   * what goes wrong shows on the ticket. It moves a ticket only from a status it
   * knows comes before the target, so one moved on by hand stays where it is.
   */
  async function moveTickets(threadId: string, task: Task, status: string): Promise<Task> {
    if (status === "" || task.keys.length === 0) return task;
    if (stageOf(status) < 0) {
      const problem = `Not moved: the plugin does not know where ${status}, from the ticketStatuses setting, lies in the workflow`;
      return updateTask(threadId, (latest) => ({ ...latest, tickets: latest.tickets.map((each) => ({ ...each, problem })) }));
    }
    const hostId = await hostOf(threadId);
    let current = await refreshTickets(threadId, task);
    for (const ticket of current.tickets) {
      if (ticket.problem || !comesBefore(ticket.status, status)) continue;
      let problem: string | null = null;
      try {
        const acli = (await trackerOf(threadId)).command;
        await outward("ticketMove", threadId, () => host.call("ticketMove", { key: ticket.key, status, acli }, { hostId, timeoutMs: 60_000 }));
      } catch (cause) {
        problem = `Not moved to ${status}: ${short(cause)}`;
      }
      // A write that timed out may have applied: what the tracker says now is what counts.
      current = await refreshTickets(threadId, current);
      if (problem) {
        const after = current.tickets.find((each) => each.key === ticket.key);
        if (after && after.status.toLowerCase() !== status.toLowerCase()) {
          current = await updateTask(threadId, (latest) => ({
            ...latest,
            tickets: latest.tickets.map((each) => (each.key === ticket.key ? { ...each, problem } : each)),
          }));
        }
      }
    }
    return current;
  }

  /**
   * Once every pull request is merged, and only once: the tickets move on, and the QA plan goes to them as a
   * comment. What fails shows on the ticket; it is not tried again, as a later read would act on a ticket the
   * user moved by hand since.
   */
  async function afterMerge(threadId: string, task: Task): Promise<Task> {
    if (!allMerged(task) || task.mergeHandled) return task;
    try {
      await postQaPlan(threadId, await moveTickets(threadId, task, (await statusesToMoveTo(threadId)).merged));
    } catch (cause) {
      const problem = `Not handled at the merge: ${short(cause)}`;
      await updateTask(threadId, (latest) => ({ ...latest, tickets: latest.tickets.map((each) => ({ ...each, problem })) }));
      throw cause;
    } finally {
      await updateTask(threadId, (latest) => ({ ...latest, mergeHandled: true }));
      await deps.chief()?.merged(threadId);
      await finishCards(threadId);
    }
    return requireTask(threadId);
  }

  /** The QA plan of a merged task's pull requests, posted to each of its Jira tickets as a comment. */
  async function postQaPlan(threadId: string, task: Task): Promise<Task> {
    let current = task;
    const drafts = draftsOf(current).filter((draft) => draft.qa.length > 0);
    if (current.qaPosted || drafts.length === 0 || current.keys.length === 0) return current;
    const jira = await jiraOf(threadId);
    if (!jira) return current;
    const body = [
      "QA plan",
      ...drafts.flatMap((draft) => [
        "",
        `${draft.repo} (${current.opened.find((pull) => pull.repo === draft.repo)?.url ?? "merged"})`,
        ...draft.qa.map((step, index) => `${index + 1}. ${step}`),
      ]),
    ].join("\n");
    const hostId = await hostOf(threadId);
    let posted = true;
    for (const key of current.keys) {
      try {
        await outward("ticketComment", threadId, () => host.call("ticketComment", { key, body, tracker: jira }, { hostId, timeoutMs: 60_000 }));
      } catch (cause) {
        posted = false;
        current = await updateTask(threadId, (latest) => ({
          ...latest,
          tickets: latest.tickets.map((each) =>
            each.key === key ? { ...each, problem: `QA plan not posted: ${short(cause)}` } : each,
          ),
        }));
      }
    }
    return updateTask(threadId, (latest) => ({ ...latest, qaPosted: posted }));
  }

  const handlers = {
    config: async ({ threadId }: z.output<(typeof rpcContract)["config"]["input"]>) => {
      const statuses = await statusesToMoveTo(threadId);
      return { openedStatus: statuses.opened, mergedStatus: statuses.merged };
    },
  };

  /**
   * A ticket as the thread's tracker holds it now, kept as its last read; a ticket that cannot be read fails with why.
   * copyFiles copies its uploaded files to the laptop: only a task's own tickets' files, which its session opens.
   */
  async function readTicket(threadId: string, key: string, timeoutMs = TRACKER_READ_MS, copyFiles = false): Promise<TicketRead> {
    const id = readId(threadId, key);
    try {
      const hostId = await hostOf(threadId);
      const read = await host.call("ticketRead", { key, tracker: await trackerOf(threadId), copyFiles }, { hostId, timeoutMs });
      stored.set(id, { read, at: Date.now() });
      failedReads.delete(id);
      return read;
    } catch (cause) {
      failedReads.set(id, short(cause));
      throw cause;
    }
  }

  /**
   * The last read of each key, or why the caller must wait: a tool call never waits on the tracker past
   * READ_WAIT_MS from called, its start, however many rounds of reads it makes. A key in fresh with no read since called
   * is read again, and the call waits for that read; a read that outlasts the wait goes on in the background for the
   * next call, and this call answers with the last read. A key never read, or whose last read failed, has no answer
   * until a read of it succeeds: the call waits for it, or says why it cannot read it. A task's own key is read through
   * refreshTickets so its record follows, and once the reads a session was told to wait for end, a notice tells it to
   * call again.
   */
  async function storedReads(threadId: string, keys: readonly string[], fresh: readonly string[] = [], called = Date.now()): Promise<Map<string, TicketRead> | string> {
    const wanted = [...new Set(keys)];
    const lastRead = (key: string) => stored.get(readId(threadId, key));
    const failed = (key: string) => failedReads.has(readId(threadId, key));
    const busy = (key: string) => reading.get(threadId)?.has(key) ?? false;
    const toRead = wanted.filter((key) => !busy(key) && (!lastRead(key) || failed(key) || (fresh.includes(key) && lastRead(key)!.at < called)));
    if (toRead.length > 0) startReads(threadId, toRead);
    const run = lastRun.get(threadId);
    const wait = called + READ_WAIT_MS - Date.now();
    if (run && wait > 0 && wanted.some((key) => busy(key))) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([run, new Promise((resolve) => (timer = setTimeout(resolve, wait)))]);
      clearTimeout(timer);
    }
    const missing = wanted.filter((key) => !lastRead(key) || failed(key));
    if (missing.length === 0) {
      return new Map(wanted.map((key) => [key, lastRead(key)!.read]));
    }
    const waits = missing.filter(busy);
    const cannot = missing.filter((key) => !busy(key)).map((key) => `${key} (${failedReads.get(readId(threadId, key)) ?? "no answer"})`);
    if (waits.length > 0) await waitOnReads(threadId, waits);
    return [
      cannot.length > 0 ? `The plugin cannot read ${cannot.join(", ")}. Call again to read it again; a ticket the tracker does not hold never reads.` : "",
      waits.length > 0 ? `The plugin reads ${waits.join(", ")} from the tracker in the background. A notice tells you when the reads end: call again then.` : "",
    ].filter(Boolean).join(" ");
  }

  /**
   * Mark the thread's session as told to wait on keys, and record the wait on its task so its move waits on the reads.
   * The store runs one update of a thread at a time, so a wait the reads already ended is not recorded after its clear.
   */
  async function waitOnReads(threadId: string, keys: readonly string[]): Promise<void> {
    waiting.add(threadId);
    await updateTask(threadId, (latest) =>
      waiting.has(threadId) ? { ...latest, reads: { keys: [...new Set([...(latest.reads?.keys ?? []), ...keys])], since: latest.reads?.since ?? Date.now() } } : latest,
    );
  }

  /** Start again the background reads each thread's session waits on, which a reload of the plugin stopped. */
  async function resumeReads(threadIds: readonly string[]): Promise<void> {
    for (const threadId of threadIds) {
      const reads = (await deps.readTask(threadId))?.reads;
      if (!reads) continue;
      waiting.add(threadId);
      startReads(threadId, reads.keys);
    }
  }

  /** Queue a thread's reads of keys, and tell its session once the thread's last run ends if it was told to wait. */
  function startReads(threadId: string, keys: readonly string[]): void {
    const now = reading.get(threadId) ?? new Set<string>();
    for (const key of keys) now.add(key);
    reading.set(threadId, now);
    const run = readTurn(threadId, () => readKeys(threadId, keys).catch((cause: unknown) => bb.log.warn(`tickets of ${threadId} not read: ${short(cause)}`)));
    lastRun.set(threadId, run);
    void run.then(async () => {
      for (const key of keys) now.delete(key);
      if (lastRun.get(threadId) !== run) return;
      lastRun.delete(threadId);
      reading.delete(threadId);
      if (!waiting.delete(threadId)) return;
      await updateTask(threadId, (latest) => ({ ...latest, reads: null })).catch((cause: unknown) => bb.log.error(`the reads of ${threadId} stay on its task: ${short(cause)}`));
      const failed = keys.flatMap((key) => {
        const why = failedReads.get(readId(threadId, key));
        return why ? [`${key} not read: ${why}`] : [];
      });
      const content: Notice = { title: READS_ENDED, lines: failed, next: "Call the tool that asked for them again." };
      await deps.notice(threadId, content).catch((cause: unknown) => bb.log.error(`the session ${threadId} was not told its reads ended: ${short(cause)}`));
    });
  }

  /** Read keys for a thread, its task's own through refreshTickets. A failed read of one key is kept with why. */
  async function readKeys(threadId: string, keys: readonly string[]): Promise<void> {
    const task = await deps.readTask(threadId);
    const own = keys.filter((key) => task?.keys.includes(key));
    if (task && own.length > 0) await refreshTickets(threadId, task);
    for (const key of keys.filter((each) => !own.includes(each))) await readTicket(threadId, key).catch(() => undefined);
  }

  /**
   * Create the card of a change task that has no ticket, in a project that sets createTicket, named for the
   * thread's title, and work against it: its key becomes the task's, it is read, and the thread is named for it.
   * The caller takes it, as any ticket a task starts on. The user's standing yes covers this create, so it asks no Go; a go card
   * for it that still waits, from before that yes, is withdrawn. It refuses a task that no longer fits.
   */
  async function createCard(threadId: string): Promise<{ key: string; url: string | null }> {
    const task = await requireTask(threadId);
    if (task.kind !== "change") throw new Error("Only a change task gets a card.");
    if (task.keys.length > 0) throw new Error(`The task already works against ${task.keys.join(", ")}.`);
    const project = await projectOf(threadId);
    if (!project?.createTicket || !project.tracker) throw new Error("This project does not set createTicket in the plugin's projects setting.");
    const tracker = project.tracker;
    const title = (await deps.titleOf(threadId)).trim();
    const hostId = await hostOf(threadId);
    const card = await outward("ticketCreate", threadId, () => host.call("ticketCreate", { title, tracker }, { hostId, timeoutMs: TRACKER_WRITE_MS }));
    const keyed = await updateTask(threadId, (latest) => ({ ...latest, keys: [card.key] }));
    await refreshTickets(threadId, keyed);
    await describeCard(threadId);
    await deps.retitle(threadId, `${card.key} ${title}`);
    await withdrawCardGo(threadId, card.key);
    return card;
  }

  /**
   * Create a further card on the board of a thread's project, where it sets createTicket: a spec task's build
   * card, or a Later card. It goes in the list named list, or the board's first, with the description given, and
   * is named with its key. The task's own keys, tickets and title stay as they are. The user's standing yes
   * covers this create too, so it asks no Go; the act log records it.
   */
  async function createNewCard(threadId: string, card: { title: string; list: string | undefined; desc: string | undefined }): Promise<{ key: string; url: string | null }> {
    const project = await projectOf(threadId);
    if (!project?.createTicket || !project.tracker) throw new Error("This project does not set createTicket in the plugin's projects setting.");
    const tracker = project.tracker;
    const hostId = await hostOf(threadId);
    const input = { title: card.title, tracker, ...(card.list ? { list: card.list } : {}), ...(card.desc ? { desc: card.desc } : {}) };
    return outward("ticketCreate", `${threadId}: ${card.title}`, () => host.call("ticketCreate", input, { hostId, timeoutMs: TRACKER_WRITE_MS }));
  }

  /** Create the task's own card and take it, as bb visor card does. */
  async function createOwnCard(threadId: string): Promise<{ key: string; url: string | null }> {
    const card = await createCard(threadId);
    await takeTickets(threadId, await requireTask(threadId));
    return card;
  }

  /** The command a card's Go ran for a thread, before the user's standing yes. */
  const cardCommand = (threadId: string) => `bb visor card ${threadId}`;

  async function withdrawCardGo(threadId: string, key: string) {
    const command = cardCommand(threadId);
    const why = `The plugin created ${key} on the user's standing yes for cards where createTicket is set.`;
    await updateTask(threadId, (latest) => ({
      ...latest,
      decisions: latest.decisions.map((each) => (each.status === "waiting" && each.command?.endsWith(`\n${command}`) ? { ...each, status: "withdrawn" as const, why } : each)),
    }));
  }

  /**
   * At a task's start, read its tickets, then in the background create its card where createTicket is set and take its
   * tickets where takeTicket is set: each is several tracker calls in a row, which held visor_begin for 8 to 28 s.
   * A take or a read the tracker fails is tried again; a create is not, as one that timed out may have made the card.
   * What never happens reaches the session and the chief in a notice. It gives what the session is told now, or null.
   */
  async function startTickets(threadId: string, task: Task): Promise<string | null> {
    // A ticket the tracker reads slowly is read again in the background, so visor_begin waits no longer than a tool call's own wait.
    const read = await refreshTickets(threadId, task, READ_WAIT_MS);
    const project = await projectOf(threadId);
    if (!project?.tracker) return null;
    const change = read.kind === "change";
    // A swarm's part is no work of its own on the board: its lead's card is.
    const creates = change && !read.part && read.keys.length === 0 && project.createTicket === true && project.tracker.kind === "trello";
    const takes = change && project.takeTicket === true;
    const unread = unreadOf(read);
    const said = [
      ...(creates ? [`The plugin creates this task's card in the background and names the thread for it${takes ? ", then takes it" : ""}: visor_show shows its key once made.`] : []),
      ...(takes && read.keys.length > 0 ? [`The plugin takes ${read.keys.join(", ")} in the background.`] : []),
      ...(unread.length > 0 ? [`The plugin could not read ${unread.join(", ")}, and reads it again in the background.`] : []),
    ];
    if (said.length === 0) return null;
    void turn(threadId, () => startInBackground(threadId)).catch((cause: unknown) => faultOf(`the tickets of ${threadId} not started: ${short(cause)}`));
    return [...said, "A notice tells you if the tracker never does it."].join(" ");
  }

  /** The keys of a task's tickets whose last read failed. */
  const unreadOf = (task: Task) => task.tickets.filter((each) => each.problem !== null).map((each) => each.key);

  /**
   * Create the card a keyless change task needs, take its tickets and read again those that could not be read, telling
   * the session and the chief what never happened.
   */
  async function startInBackground(threadId: string): Promise<void> {
    const task = await requireTask(threadId);
    const project = await projectOf(threadId);
    const lines: string[] = [];
    if (task.kind === "change" && !task.part && task.keys.length === 0 && project?.createTicket && project.tracker?.kind === "trello") {
      try {
        await createCard(threadId);
      } catch (cause) {
        // A failure after the create, such as bb's retitle, leaves the card made and its key the task's.
        const [made] = (await requireTask(threadId)).keys;
        if (!made) return startFailed(threadId, [`No card created: ${short(cause)}.`], "Create it with bb visor card when Trello answers, or go on without one and say so in your final response.");
        lines.push(`The plugin created ${made}, then failed: ${short(cause)}.`);
      }
    }
    const { failed } = await takeEach(threadId, await requireTask(threadId), RETRY_MS);
    lines.push(...[...failed].map(([key, why]) => `${key} not taken: the tracker failed ${RETRY_MS.length + 1} times, last with ${why}.`));
    let unread = unreadOf(await requireTask(threadId));
    for (const wait of RETRY_MS) {
      if (unread.length === 0) break;
      await new Promise((resolve) => setTimeout(resolve, wait));
      unread = unreadOf(await refreshTickets(threadId, await requireTask(threadId)));
    }
    lines.push(...unread.map((key) => `${key} not read: the tracker failed ${RETRY_MS.length + 1} times.`));
    if (lines.length > 0) await startFailed(threadId, lines, "Take or read it by hand, or say so in your final response.");
  }

  /** Tell the session and the chief what the tracker never did at the task's start. */
  async function startFailed(threadId: string, lines: string[], next: string): Promise<void> {
    const content: Notice = { title: START_FAILED, lines: [`${code(threadId)}: ${lines.join(" ")}`], next };
    bb.log.warn(`${START_FAILED}: ${threadId}: ${lines.join(" ")}`);
    await deps.notice(threadId, content, { mode: "steer-if-active" }).catch((cause: unknown) => bb.log.error(`the session ${threadId} was not told: ${short(cause)}`));
    const chief = deps.chief();
    if (!chief) return bb.log.error("the chief was not told: it is not loaded");
    await chief.notify(threadId, content).catch((cause: unknown) => bb.log.error(`the chief was not told: ${short(cause)}`));
  }

  /** The short link of a ticket that is a Trello card, or null. */
  const shortLinkOf = (ticket: Task["tickets"][number]) => TRELLO_SHORT_LINK.exec(ticket.url ?? "")?.[1] ?? null;

  /** The short links of the Trello cards of a task of one of kinds, where its project sets createTicket. */
  async function cardsOf(threadId: string, kinds: readonly Task["kind"][]): Promise<string[]> {
    const project = await projectOf(threadId);
    if (!project?.createTicket || project.tracker?.kind !== "trello") return [];
    const task = await requireTask(threadId);
    if (!kinds.includes(task.kind)) return [];
    return task.tickets.flatMap((ticket) => shortLinkOf(ticket) ?? []);
  }

  /**
   * The short links of a change task's Trello cards, where its project sets createTicket: the cards the user's standing
   * yes lets its session comment on, attach to and move. An answer task, often about someone else's card, has none.
   */
  const ownCards = (threadId: string) => cardsOf(threadId, ["change"]);

  /**
   * The cards a task moves to done once it ended: a change task's own, and a mechanic task's, which does its card's
   * whole ask. An answer task's card often waits on a later build, so it moves none.
   */
  const KINDS_THAT_FINISH_CARDS: readonly Task["kind"][] = ["change", "mechanic"];
  const finishingCards = (threadId: string) => cardsOf(threadId, KINDS_THAT_FINISH_CARDS);

  /** The task and the key of its own card; null with no own card. */
  async function ownCard(threadId: string): Promise<{ task: Task; key: string } | null> {
    const [own] = await ownCards(threadId);
    if (!own) return null;
    const task = await requireTask(threadId);
    const ticket = task.tickets.find((each) => shortLinkOf(each) === own);
    return ticket ? { task, key: ticket.key } : null;
  }

  /** The task's own card and the description its record gives it now; null with no own card or no brief. */
  async function cardToDescribe(threadId: string): Promise<{ task: Task; key: string; text: string } | null> {
    const card = await ownCard(threadId);
    if (!card) return null;
    const text = cardTextOf(card.task);
    return text !== "" ? { ...card, text } : null;
  }

  /** Why the plugin left a card's description alone: someone else wrote it. Said once, and kept until the card changes. */
  const keptNote = (key: string) => `${key} holds a description the plugin did not write, so the plugin left it as it is.`;

  /**
   * Write the description of the task's own card from its brief and agreed intent, where createTicket is set: after
   * the card is created, and each time the brief or the intent is written. It writes nothing with no brief, with the
   * text it wrote last, or over a description the plugin did not write; check meets the card as it stands every time.
   * It gives what the session is told when the write did not happen, or null, and never fails the act that called it.
   */
  async function describeCard(threadId: string, check = false): Promise<string | null> {
    let card: Awaited<ReturnType<typeof cardToDescribe>>;
    try {
      card = await cardToDescribe(threadId);
    } catch (cause) {
      return `The card's description not written: ${short(cause)}`;
    }
    if (!card) return null;
    const { key, text } = card;
    const last = card.task.cardText?.key === key ? card.task.cardText : null;
    if (!check && last && (last.problem === keptNote(key) || (last.text === text && last.problem === null))) return null;
    let held = last?.text ?? "";
    let problem: string | null;
    try {
      const tracker = await trackerOf(threadId);
      const hostId = await hostOf(threadId);
      const done = await outward("ticketDescribe", `${threadId}: ${key}`, () =>
        host.call("ticketDescribe", { key, tracker, text, last: last?.text ?? null }, { hostId, timeoutMs: TRACKER_WRITE_MS }),
      );
      if (done.written) held = done.text;
      problem = done.written ? null : keptNote(key);
    } catch (cause) {
      problem = `${key}'s description not written: ${short(cause)}. Run bb visor describe-card ${threadId} to write it again.`;
    }
    await updateTask(threadId, (latest) => ({ ...latest, cardText: { key, text: held, problem } }));
    return problem;
  }

  /**
   * Make the Steps checklist on the task's own card hold its steps, one item per step, ticked when the step is done,
   * where createTicket is set: when a plan comes into force and when a step changes. It writes nothing with no
   * steps, or with the items it wrote last; check meets the card as it stands every time. It gives what the session
   * is told when the write did not happen, or null, and never fails the act that called it.
   */
  async function mirrorSteps(threadId: string, check = false): Promise<string | null> {
    let card: Awaited<ReturnType<typeof ownCard>>;
    try {
      card = await ownCard(threadId);
    } catch (cause) {
      return `The card's Steps checklist not written: ${short(cause)}`;
    }
    if (!card) return null;
    const { task, key } = card;
    const items = task.steps.map((step) => ({ name: step.title, done: step.state === "done" }));
    const last = task.cardSteps?.key === key ? task.cardSteps : null;
    if (!last && items.length === 0) return null;
    if (!check && last?.problem === null && JSON.stringify(last.items) === JSON.stringify(items)) return null;
    let written: { checklist: string | null; items: typeof items } = { checklist: last?.checklist ?? null, items: last?.items ?? [] };
    let failed: string | null = null;
    try {
      const tracker = await trackerOf(threadId);
      const hostId = await hostOf(threadId);
      const done = await outward("ticketChecklist", `${threadId}: ${key}`, () =>
        host.call("ticketChecklist", { key, tracker, checklist: written.checklist, items }, { hostId, timeoutMs: TRACKER_WRITE_MS }),
      );
      written = { checklist: done.checklist, items: done.items };
      failed = done.problem;
    } catch (cause) {
      failed = short(cause);
    }
    const problem = failed === null ? null : `${key}'s Steps checklist not written: ${failed}. Run bb visor card-steps ${threadId} to write it again.`;
    await updateTask(threadId, (latest) => ({ ...latest, cardSteps: { key, ...written, problem } }));
    return problem;
  }

  /**
   * The cards of every other open task whose work has not landed or finished: a card one of them still works on stays
   * where it is. A task whose steps are all done still works on its card until its work lands.
   */
  async function cardsStillWorked(threadId: string): Promise<Set<string>> {
    const worked = new Set<string>();
    for (const other of await deps.openThreads()) {
      if (other === threadId) continue;
      const task = await deps.readTask(other);
      if (!task || hasLanded(task) || (task.finished !== null && !stoppedShort(task))) continue;
      for (const link of await finishingCards(other)) worked.add(link);
    }
    return worked;
  }

  /**
   * Move a task's own cards forward to the done list its project's tracker names, once the task ended (hasEnded): at
   * its landing, its merge, a mechanic task's finish, and its close. A task closed short of that moves none, and a card
   * another open task still works on waits for the last of them. A task the chief archives as covered by a landed task
   * (cover) ended through that task: each card moves, and gets a comment naming it. It never fails the act that called
   * it: a write that fails shows on its ticket and reaches the chief, as the session may be gone.
   */
  async function finishCards(threadId: string, cover: Cover | null = null): Promise<void> {
    try {
      await moveCardsToDone(threadId, cover);
    } catch (cause) {
      await faultOf(`Task ${threadId} ended, but its own cards were not moved to done: ${short(cause)}`);
    }
  }

  /** The comment on a covered task's card: the covering task, by its title and thread, and the chief's reason. */
  async function coverComment(cover: Cover): Promise<string> {
    return `Done in ${await deps.titleOf(cover.by)} (${cover.by}), which landed this card's whole scope: ${cover.why}`;
  }

  async function moveCardsToDone(threadId: string, cover: Cover | null): Promise<void> {
    const task = await deps.readTask(threadId);
    if (!task || (!cover && !hasEnded(task))) return;
    const own = new Set(await finishingCards(threadId));
    if (own.size === 0) return;
    const worked = await cardsStillWorked(threadId);
    const keys = task.tickets.filter((each) => own.has(shortLinkOf(each) ?? "") && !worked.has(shortLinkOf(each) ?? "")).map((each) => each.key);
    if (keys.length === 0) return;
    const tracker = await trackerOf(threadId);
    const hostId = await hostOf(threadId);
    const comment = cover ? { by: cover.by, text: await coverComment(cover) } : null;
    const problems = new Map<string, string>();
    for (const key of keys) {
      try {
        await outward("ticketDone", `${threadId}: ${key}`, () => host.call("ticketDone", { key, tracker }, { hostId, timeoutMs: TRACKER_WRITE_MS }));
      } catch (cause) {
        problems.set(key, `Not moved to done: ${short(cause)}`);
        continue;
      }
      if (!comment) continue;
      try {
        await outward("ticketComment", `${threadId}: ${key}`, () => host.call("ticketComment", { key, body: comment.text, tracker }, { hostId, timeoutMs: TRACKER_WRITE_MS }));
      } catch (cause) {
        problems.set(key, `The comment naming ${comment.by} not posted: ${short(cause)}`);
      }
    }
    // A write that timed out may have applied: the ticket shows the list the card is in now.
    await refreshTickets(threadId, task);
    if (problems.size === 0) return;
    await updateTask(threadId, (latest) => ({ ...latest, tickets: latest.tickets.map((each) => ({ ...each, problem: problems.get(each.key) ?? each.problem })) }));
    await faultOf(`Task ${threadId} ended, but a write to its own card failed: ${[...problems].map(([key, problem]) => `${key}: ${problem}`).join("; ")}`);
  }

  /**
   * The own cards of a task whose work landed that do not read its tracker's done list, each with the list it reads,
   * as the record's last read of the card holds it: a move to done that missed, or one that waits for another task.
   */
  async function cardsBehind(threadId: string): Promise<{ key: string; list: string }[]> {
    const task = await deps.readTask(threadId);
    if (!task || !hasLanded(task)) return [];
    const tracker = await trackerOrNone(threadId);
    if (tracker?.kind !== "trello" || !tracker.done) return [];
    const done = tracker.done.trim().toLowerCase();
    const own = new Set(await finishingCards(threadId));
    return task.tickets
      .filter((each) => own.has(shortLinkOf(each) ?? "") && each.status.trim().toLowerCase() !== done)
      .map((each) => ({ key: each.key, list: each.status }));
  }

  /** A fault in the log and brought to the chief. */
  async function faultOf(text: string): Promise<void> {
    bb.log.warn(text);
    const chief = deps.chief();
    if (!chief) return bb.log.error(`the chief was not told: it is not loaded`);
    await chief.fault(text).catch((cause: unknown) => bb.log.error(`the chief was not told: ${short(cause)}`));
  }

  // Every close of a task archives its thread: the user's Close, a finished task's close, an agreed answer, and bb's own archive.
  bb.events.on("thread.archived", ({ thread }) => finishCards(thread.id));

  const CARD_FLAGS = ["--new", "--list", "--desc"];
  const commands: Command[] = [
    {
      name: "card",
      usage: [
        ["bb visor card <thread-id>", "Create the task's card where createTicket is set, and work against it"],
        ["bb visor card <thread-id> --new <title> [--list <list>] [--desc <text>]", "Create a further card on the project's board where createTicket is set"],
      ],
      help: { summary: "Create a keyless change task's card, or a further card on the project's board", usage: "bb visor card <thread-id> [--new <title> [--list <list>] [--desc <text>]]" },
      // The user's standing yes covers a card where createTicket is set, so a session's shell runs it.
      reads: true,
      thread: true,
      async run([threadId, ...rest]) {
        const flags = new Map<string, string>();
        for (let at = 0; at < rest.length; at += 2) {
          const [flag, value] = [rest[at]!, rest[at + 1]];
          if (!CARD_FLAGS.includes(flag) || value === undefined || value.trim() === "") return null;
          flags.set(flag, value);
        }
        const title = flags.get("--new")?.trim();
        if (flags.size > 0 && !title) return null;
        try {
          const { key, url } = title ? await createNewCard(threadId!, { title, list: flags.get("--list"), desc: flags.get("--desc") }) : await turn(threadId!, () => createOwnCard(threadId!));
          return { exitCode: 0, stdout: [key, url].filter(Boolean).join(" ") };
        } catch (cause) {
          return { exitCode: 1, stderr: `No card created: ${short(cause)}` };
        }
      },
    },
    {
      name: "own-card",
      usage: [["bb visor own-card <thread-id>", "Print the short links of the task's own cards where createTicket is set"]],
      help: { summary: "Print the short links of the task's own Trello cards", usage: "bb visor own-card <thread-id>" },
      reads: true,
      thread: true,
      async run([threadId]) {
        return { exitCode: 0, stdout: (await ownCards(threadId!)).join("\n") };
      },
    },
    {
      name: "describe-card",
      usage: [["bb visor describe-card <thread-id>", "Write the task's own card description from its brief and agreed intent where createTicket is set"]],
      help: { summary: "Write the description of the task's own Trello card from its record", usage: "bb visor describe-card <thread-id>" },
      // The user's standing yes covers the task's own card where createTicket is set, so a session's shell runs it.
      reads: true,
      thread: true,
      async run([threadId]) {
        try {
          if (!(await cardToDescribe(threadId!))) return { exitCode: 1, stderr: "No description written: the task has no own card where createTicket is set, or no brief yet." };
        } catch (cause) {
          return { exitCode: 1, stderr: `No description written: ${short(cause)}` };
        }
        const problem = await describeCard(threadId!, true);
        if (problem) return { exitCode: 1, stderr: problem };
        const card = (await requireTask(threadId!)).cardText;
        return { exitCode: 0, stdout: `${card?.key ?? ""}\n\n${card?.text ?? ""}` };
      },
    },
    {
      name: "card-steps",
      usage: [["bb visor card-steps <thread-id>", "Write the task's steps as the Steps checklist on its own card where createTicket is set"]],
      help: { summary: "Write the task's steps as the Steps checklist on its own Trello card", usage: "bb visor card-steps <thread-id>" },
      // The user's standing yes covers the task's own card where createTicket is set, so a session's shell runs it.
      reads: true,
      thread: true,
      async run([threadId]) {
        try {
          const card = await ownCard(threadId!);
          if (!card || card.task.steps.length === 0) return { exitCode: 1, stderr: "No checklist written: the task has no own card where createTicket is set, or no steps yet." };
        } catch (cause) {
          return { exitCode: 1, stderr: `No checklist written: ${short(cause)}` };
        }
        const problem = await mirrorSteps(threadId!, true);
        if (problem) return { exitCode: 1, stderr: problem };
        const card = (await requireTask(threadId!)).cardSteps;
        return { exitCode: 0, stdout: [card?.key ?? "", "", ...(card?.items ?? []).map((item) => `[${item.done ? "x" : " "}] ${item.name}`)].join("\n") };
      },
    },
  ];

  return { refreshTickets, storedReads, resumeReads, quotableTickets, takeTickets, takeStale, startTickets, describeCard, mirrorSteps, finishCards, cardsBehind, moveTickets, afterMerge, statusesToMoveTo, handlers, commands };
}

export type Tickets = ReturnType<typeof createTickets>;
