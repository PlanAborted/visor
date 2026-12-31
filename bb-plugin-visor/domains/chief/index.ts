// The chief: one thread the user talks to, which runs the task threads as
// its children. It is woken only when it can act (wakeFor), or by bb when a child fails. It sends sessions on, answers
// what the user already answered, and brings them the rest.
//
// Its limits are here, in code, and not in its prompt:
// - its tools exist only in its own thread, and each one checks the caller;
// - with the user's Automatic switch Off, it decides only a question a revert
//   undoes, and only by naming an earlier decision the user took themselves;
//   On, on its own children, it takes every ask asks.ts marks automatic: never a
//   Go, an open, a post or a merge, and the Accept that lands on main only
//   because the user let it (a job of the user's may then push that main, and a
//   project's land command may push its own main);
// - it relays the user's word only with a quote found in what the user wrote
//   to it or to a session whose message reached it (said.ts), and never to open,
//   merge or post; a press of theirs on a card stands for a quote only where it
//   starts work or tells a session (kit.ts, pressedByUser);
// - it tells a child's session only through visor_chief_tell, which keeps each
//   message in the task's record, marks the user's quoted words apart from
//   its own, and never sends its own words alone to a held task, unless it
//   took the hold itself under Automatic;
// - it starts a task only on the user's quoted ask or their press, or, under their Automatic
//   switch, to fix a fault in the setup (a project that holds visor);
// - it stops only its own children, archives one only on the user's quoted ask,
//   and never sends on a held session: the user's word resumes it;
// - each decision it takes is kept in the decision record with its reason;
// - its notes carry its memory of the user's words over a reset, and give it
//   no leave: every tool still checks what it may do.
//
// The domain's files: instructions.ts (what the chief is told), state.ts (what it keeps, and how a
// task reads to it), tools/ (its tools, one file each), wake.ts (its thread made, reached and woken), skills.ts (the skills a session selects). Its index also gives
// each thread the tools of its part: the chief's in the chief's thread, a task session's everywhere else.
import type { Acts } from "../acts/index.js";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { CHIEF_CHANGED, type Handed, type HostClient, type MainHealth, type PermissionMode, type RpcInput, type ShowResult, type Task } from "../../model/index.js";
import { messageOf, RETRY_MS, tellFault, type Command, type Kernel, type Notice } from "../../kernel/index.js";
import { userWords } from "../../kernel/said.js";
import type { NewRecord, Records, Precedents } from "../decisions/index.js";
import type { SessionKind, SessionRun, Sessions, TaskStart, WhereTaskRuns } from "../sessions/index.js";
import type { Ranks } from "../ranks/index.js";
import type { Reviews } from "../reviews/index.js";
import type { Settings } from "../settings/index.js";
import { CHIEF_TOOLS, chiefContext, numbered } from "./instructions.js";
import { automaticOf, createState, retireRules } from "./state.js";
import { registerTools } from "./tools/index.js";
import { createCap } from "./cap.js";
import { createWake } from "./wake.js";
import { createEvents, TaskEvent } from "./events.js";
import { createSessionSkills } from "./skills.js";
import type { Goals } from "../goals/index.js";
import type { Flow } from "../flow/index.js";
import type { WaitTarget } from "../../read/waits.js";
import type { TurnFacts } from "../../read/turn.js";
import { isAutomationRun } from "../../read/sidebar.js";
import { claimsIn, type NamedTask } from "../../read/claims.js";
import { stands } from "../../read/stands.js";
import { sendBackOf, taskLinesOf, THREAD_ID, type WrongLine, wrongLine } from "../../read/lines.js";

/** The chief command's read of a reply, which the Stop hook gate-chief-status.sh runs on each of the chief's replies. It logs each claim and each wrong task line it finds as a warning, and answers with what to tell the chief of the lines. */
export const CLAIMS = "claims";

export { CHIEF_INSTRUCTIONS, CHIEF_TOOLS } from "./instructions.js";
export { isCapHold } from "./cap.js";
export { automaticOf };
export { FAULT_ASK, FAULT_TITLE, LEFT_BY_CHIEF } from "./wake.js";

/** What marks the setup's own folder: the workflow this plugin runs. A folder that cannot be read is not the setup. */
const SETUP_MARK = "bb-plugin-visor/package.json";

export const setupHeld =
  (host: HostClient) =>
  async ({ hostId, path }: { hostId: string; path: string }): Promise<boolean> =>
    (await host.call("missingFiles", { root: path, files: [SETUP_MARK] }, { hostId }).catch(() => ({ missing: [SETUP_MARK] }))).missing.length === 0;

type Handlers = {
  intent_answer(input: RpcInput<"intent_answer">): Promise<Task>;
  intent_agree(input: RpcInput<"intent_agree">): Promise<Task>;
  decision_answer(input: RpcInput<"decision_answer">): Promise<Task>;
  plan_decide(input: RpcInput<"plan_decide">): Promise<Task>;
  built_decide(input: RpcInput<"built_decide">): Promise<Task>;
  pulls_decide(input: RpcInput<"pulls_decide">): Promise<Task>;
  replies_decide(input: RpcInput<"replies_decide">): Promise<Task>;
  outgoing_decide(input: RpcInput<"outgoing_decide">): Promise<Task>;
  land_again(input: RpcInput<"land_again">): Promise<Task>;
};

export interface ChiefDeps {
  bb: BbPluginApi;
  records: Records;
  precedents: Precedents;
  readTask(threadId: string): Promise<Task | null>;
  updateTask(threadId: string, change: (task: Task) => Task): Promise<Task>;
  openThreads(): Promise<string[]>;
  /** A thread a wait is on, as bb lists it now, and its task (the tasks domain). */
  waitTarget(threadId: string): Promise<WaitTarget>;
  remember(threadId: string, task: Task, entries: readonly (NewRecord & { item?: string })[]): Promise<void>;
  /** Run a pane's decision as the user's word said to the chief. */
  asSaid<T>(quote: string, work: () => Promise<T>): Promise<T>;
  /** Run an act the user's typed words fix, with no press, once their quote is checked (the acts domain). */
  runAsked: Acts["runAsked"];
  /** Put a pull request the user named on their Reviews page, by its link or its number in a bb project, and draft its review (the reviews domain). */
  startReview: Reviews["start"];
  /** Whether startReview would take a pull request an ask names, by its link or its number in a bb project (the reviews domain). */
  takesReview: Reviews["takes"];
  /** Run a pane's decision as the chief's own, taken under the user's Automatic switch, with its reason. */
  asChief<T>(reason: string, work: () => Promise<T>): Promise<T>;
  handlers: Handlers;
  /** Stop a task's landing, queued or running, for its new hold (the landing domain). */
  stopLanding(threadId: string): Promise<void>;
  /** Move a covered task's own cards to done, each with a comment naming the landed task that covered it (the tickets domain). */
  coverCards(threadId: string, coveredBy: string, why: string): Promise<void>;
  /** A landed task's own cards that do not read the done list, each with the list it reads (the tickets domain). */
  cardsBehind(threadId: string): Promise<{ key: string; list: string }[]>;
  /** How a session the plugin starts in a project runs: the chief and its tasks alike. */
  modeOf(projectId: string): Promise<PermissionMode>;
  sessions(): Promise<Sessions>;
  /** Put a thread on a kind's model and effort from its next turn, unless the user picked others in bb. */
  runAs(threadId: string, kind: SessionKind): Promise<void>;
  /** Call back on each change of the plugin's settings (the settings domain). */
  onSettingsChange(listener: () => void): void;
  projectAt: Settings["projectAt"];
  crunchFolders: Settings["crunchFolders"];
  /** Why a task started in a bb project now would build on old code, or null (the sessions domain, setupStale). */
  staleSetup(projectId: string): Promise<string | null>;
  /** Whether a project's folder holds the setup itself: the visor folder, where the visor plugin lives. */
  holdsSetup(source: { hostId: string; path: string }): Promise<boolean>;
  /** A show sent in a thread, read again from its folder; refused when it was not sent (the show domain). */
  sentShow(threadId: string, showId: string): Promise<ShowResult>;
  /** Record that a task started from a show, which keeps its files until that task closes (the show domain). */
  showStarted(threadId: string, showId: string, taskId: string): Promise<void>;
  /** Where a task starts in a project, or why it cannot (the sessions domain). */
  whereTaskRuns: WhereTaskRuns;
  /** A text file of this machine, or null when it cannot be read (the host's readFiles). */
  readFile(path: string): Promise<string | null>;
  /** Give a new repo with no GitHub its own projects entry that lands on main (the settings domain). */
  landOnMain: Settings["landOnMain"];
  /** Make a new repo on this machine (the host's createRepo), and name the host it lives on. */
  createRepo(repo: { path: string; origin: string | null }): Promise<{ hostId: string }>;
  /** The GitHub login a folder's work goes out as (the ghLogins setting); empty when none is set. */
  loginFor: Settings["loginFor"];
  startedAs(threadId: string, run: SessionRun | undefined): Promise<void>;
  /** Start a task under the chief, and answer its thread (the sessions domain). */
  startTask(start: TaskStart): Promise<string>;
  /** Start a task saved for later on the user's word; false for any other task (the sessions domain). */
  takeUp(threadId: string): Promise<boolean>;
  /** Why a Slack message cannot go to a task, or null (the slack domain). */
  slackUnroutable(message: string): Promise<string | null>;
  /** Route a Slack message to a task, giving back the line that says so; throws why it cannot (the slack domain). */
  routeSlack(message: string, threadId: string): Promise<string>;
  /** What the chief brought to the user: it may notify them now. */
  brought?(threadId: string): void;
  /** What the plugin already sent each session on with: the chief's pane shows it. */
  sentMoves(): Promise<Record<string, string>>;
  /** What each swarm's part has with its lead, by the part's thread (the swarm domain). */
  toldLeads(): Promise<Record<string, Handed>>;
  /** Mute bb's own notices of these threads: the plugin notifies the user of them itself. */
  mute(threadIds: readonly string[]): Promise<void>;
  session: { tools: readonly string[]; instructions: string; /** The tools a thread gets for the swarm it leads (the swarm domain). */ leadTools(threadId: string): readonly string[] };
  /** What the session of a routine's run gets beside them (the routines domain). */
  runSession: { tools: readonly string[]; instructions: string };
  /** The user's standing principles, for every session and the chief; empty when none. */
  always(): string;
  /** Keep a text the plugin sends into a thread with the user's marks: the check never takes it for theirs. */
  keepWords: Kernel["keepWords"];
  /** Once each of the user's presses under way on a thread is kept, and its session told. */
  pressesKept(threadId: string): Promise<void>;
  notice: Kernel["notice"];
  /** Whether a session rests on background work of its own (the sessions domain). */
  waitsOnBackground(threadId: string): Promise<boolean>;
  /** What holds a session's next turn, as bb says it; null when nothing does. */
  turnOf(threadId: string): Promise<TurnFacts | null>;
  /** Clear a thread's context at the end of its turn; false when resets are off (the sessions domain). */
  askReset(threadId: string): Promise<boolean>;
  /** Whether a thread's reset is asked and not done yet (the sessions domain). */
  resetAsked(threadId: string): Promise<boolean>;
  /** Read a task's open pull requests from GitHub now, into its record (the pulls domain). */
  refreshPulls(threadId: string): Promise<void>;
  /** Whether the user set the thread aside until a date (the deferrals domain): the chief is not woken for it until then. */
  isDeferred(threadId: string): Promise<boolean>;
  ranks: Pick<Ranks, "ranks" | "setByUser" | "setByChief" | "setFits" | "fits" | "slots" | "slotWaits">;
  /** Whether main passes each repo's main check, as last read, and which open task fixes it (the main health domain). */
  mainHealth(): Promise<MainHealth[]>;
  /** How many of the chief's children may work at once under Automatic; 0 sets no cap (the settings). */
  sessionCap(): Promise<number>;
  goals: Goals;
  /** Where each project's task time went over the last 14 days (the flow domain). */
  flow(): Promise<Flow>;
  /** The tokens each of these threads used, null for one whose use is not known (the tokens domain). */
  usesOf(threadIds: readonly string[]): Promise<Record<string, number | null>>;
}

export async function createChief(deps: ChiefDeps) {
  const { bb } = deps;
  const store = await createState(deps);
  void retireRules(bb).catch((cause) => bb.log.warn(`the standing rules kept are not retired yet: ${String(cause)}`));
  const wake = createWake(deps, store);
  const events = createEvents(deps, store);
  registerTools(deps, store, wake.notify, wake.forgetWake);
  const cap = createCap(deps, store);
  // A skill the installed folder lacks goes to the chief: the session still gets its tools and instructions without it.
  const sessionSkills = await createSessionSkills(bb, async (ids) => {
    const text = `The visor plugin's installed folder lacks the skills ${ids.join(", ")}: task sessions run without them until the plugin is installed again.`;
    bb.log.error(text);
    await wake.fault(text).catch((cause: unknown) => {
      bb.log.error(`the missing skills not brought to the chief, tried again at the next session start: ${String(cause)}`);
      throw cause;
    });
  });
  // A session that starts or rests changes how many work: the cap pauses or resumes by rank.
  for (const event of ["thread.active", "thread.idle"] as const) {
    bb.events.on(event, ({ thread }) => {
      if (thread.id !== store.id()) void cap.enforce();
    });
  }

  // The chief runs on its own model and effort, whatever a task or bb's default runs on.
  const keepRun = () => wake.keepRun().catch((cause) => bb.log.warn(`the chief not set to its model and effort: ${String(cause)}`));
  // The chief's turn ended, done or failed: what it was woken for and left waiting goes to the user, and what came to
  // wait on it while it worked wakes it.
  const turnEnded = (trigger: string, endedAt?: number) => wake.turnEnded(trigger, endedAt).catch((cause) => bb.log.warn(`the chief's turn end not handled: ${String(cause)}`));
  for (const event of ["thread.idle", "thread.failed"] as const) {
    bb.events.on(event, ({ thread }) => {
      if (thread.id === store.id()) void turnEnded(event);
    });
  }
  // The chief's values come from the sessions setting: a change of it reaches the chief's next turn. What the chief left
  // at a turn's end the plugin missed while it reloaded is brought at load (server.ts, turnEnded).
  // The chief's row reads crunch mode from the projects setting: a change of it draws the row again.
  deps.onSettingsChange(() => {
    void keepRun();
    bb.realtime.publish(CHIEF_CHANGED, {});
  });

  /** What the chief's quote check reads as the user's words. */
  async function words() {
    const id = store.id();
    return id ? userWords(bb, id) : [];
  }
  /** Write the Automatic switch, and give what follows from it, which reads every open task: seconds on a busy bb. */
  async function switchAutomatic(on: boolean): Promise<() => Promise<void>> {
    await store.setAutomatic(on);
    bb.realtime.publish(CHIEF_CHANGED, {});
    if (!on) {
      // With Automatic Off, a hold the chief took is the user's to resume: it shows in their On you. The cap can still
      // write one it began under On, so the holds are handed over once it stopped, unless a later press gave them back to the chief.
      return async () => {
        await cap.enforce();
        if (!(await automaticOf(bb))) await store.handHoldsToUser();
      };
    }
    // What already waits becomes the chief's to take at once, not at the session's next rest, unless a later press took
    // it back. A wake that fails (a projects setting that cannot be read) is said, and the cap still holds.
    return async () => {
      try {
        await wake.wakeAll();
      } finally {
        await cap.enforce();
      }
    };
  }
  /** Turn the Automatic switch, and wait for all that follows. */
  async function setAutomatic(on: boolean): Promise<void> {
    await (await switchAutomatic(on))();
  }
  /** The user's press on the switch: the page is answered once it is written, and a failure of what follows is told. */
  async function pressAutomatic(on: boolean): Promise<void> {
    const follow = await switchAutomatic(on);
    void follow().catch(async (cause: unknown) => {
      // A later press replaced this one, and says itself what it failed to do. A switch that cannot be read hides no failure.
      const now = await automaticOf(bb).catch(() => on);
      if (now !== on) return bb.log.warn(`the switch turned ${on ? "On" : "Off"} did not finish before the user turned it back: ${messageOf(cause)}`);
      await tellFault(
        bb,
        on
          ? { title: "The chief may not have what waits", body: `Automatic is On, but the plugin did not finish giving the chief what already waits on your tasks: ${messageOf(cause)}. Turn Automatic Off and On to try again.` }
          : { title: "Some holds are still the chief's", body: `Automatic is Off, but not every task the chief held was handed to you: ${messageOf(cause)}. Turn Automatic On and Off to try again.` },
        wake.fault,
      );
    });
  }

  /**
   * Tell the chief of the user's answer. bb can refuse the notice while it is busy: it is then sent again in the
   * background, and until it arrives visor_chief_tasks lists the answer, so no press is lost.
   */
  const tellAnswer = (id: string, answer: Notice): Promise<void> =>
    tellSurely(`the answer to its card ${id}`, async () => {
      await wake.inbox(answer);
      await store.asks.told(id);
    });

  async function tellSurely(what: string, send: () => Promise<void>): Promise<void> {
    const again = async () => {
      for (const wait of RETRY_MS) {
        await new Promise((resolve) => setTimeout(resolve, wait).unref());
        const failed = await send().then(() => null, (cause: unknown) => messageOf(cause));
        if (failed === null) return;
        bb.log.warn(`the chief not told of ${what}: ${failed}`);
      }
    };
    await send().catch((cause) => {
      bb.log.warn(`the chief not told of ${what}, tried again: ${messageOf(cause)}`);
      void again();
    });
  }

  /** Why a task the user held from its menu is held, as its session and the panes read it. */
  const USER_HELD = "the user held it from its menu";

  const handlers = {
    chief_get: store.state,
    chief_overrule: async ({ recordId }: RpcInput<"chief_overrule">) => {
      await store.overrule(recordId);
      return { ok: true };
    },
    decision_take_back: async ({ recordId }: RpcInput<"decision_take_back">) => {
      await store.takeBack(recordId);
      return { ok: true };
    },
    typed_decide: async ({ recordId, right }: RpcInput<"typed_decide">) => {
      const all = await deps.records.all();
      const record = all.find((each) => each.id === recordId);
      if (record?.kind !== "typed") throw new Error("That is not a decision you typed");
      if (record.overruled) throw new Error("You took it back already");
      await deps.records.change(recordId, right ? { unpressed: false } : { overruled: true });
      if (right) return { ok: true };
      const now = await deps.records.all();
      const old = now.find((each) => each.id === record.replaces && stands(each, now));
      await tellSurely(`the typed decision ${recordId} the user took back`, () =>
        wake.inbox({
          title: `The user took back what you kept: ${record.question}`,
          lines: [`You kept "${record.choice}". It no longer stands.`, ...(old ? [`The older decision ${old.id} stands again: ${old.question} ${old.choice}.`] : [])],
          next: "Stop or steer what you started on it, and say in one line what you did. Keep it again only on new words of theirs.",
        }),
      );
      return { ok: true };
    },
    chief_answer: async (input: RpcInput<"chief_answer">) => {
      await tellAnswer(input.id, await store.asks.answer(input));
      return { ok: true };
    },
    chief_automatic: async ({ on }: RpcInput<"chief_automatic">) => {
      await pressAutomatic(on);
      return { ok: true };
    },
    /** The user's Hold in a task's menu: the chief's own pause, held for the user's word alone. */
    task_hold: async ({ threadId }: RpcInput<"task_hold">) => {
      const task = await deps.readTask(threadId);
      if (!task) throw new Error("Only a task is held.");
      if (task.hold) throw new Error("This task is held already.");
      await store.pause(threadId, USER_HELD, undefined, "user");
      return { ok: true };
    },
  };

  // A thread gets the tools of its part: the chief's in the chief's thread,
  // a task session's everywhere else. Neither has the other's.
  bb.agents.configure(({ thread, origin }) =>
    thread.id === store.id()
      ? {
          tools: CHIEF_TOOLS,
          skills: [],
          instructions: chiefContext(store.carry(), store.talk(), deps.always()),
        }
      : {
          tools: [...deps.session.tools, ...deps.session.leadTools(thread.id), ...(isAutomationRun({ originPluginId: origin.pluginId }) ? deps.runSession.tools : [])],
          skills: sessionSkills.selected(),
          instructions: [
            deps.session.instructions,
            ...(isAutomationRun({ originPluginId: origin.pluginId }) ? [deps.runSession.instructions] : []),
            ...[sessionSkills.where()].filter((line) => line !== null),
            ...(deps.always() ? ["# The user's standing principles\nThey hold for every change you plan, write or review.", deps.always()] : []),
          ].join("\n\n"),
        },
  );

  /** bb visor chief [start [project] | adopt <thread-id>... | fault <text> | wake | words]: only its reads run from a session's shell. */
  const command: Command = {
    name: "chief",
    usage: [
      ["bb visor chief", "Print the chief's thread and what it brought to the user"],
      ["bb visor chief start [project]", "Make the chief's thread, once"],
      ["bb visor chief adopt <thread-id>...", "Put tasks under the chief, so it is woken when it can act"],
      ["bb visor chief fault <text>", "Bring the chief a fault the setup reports in itself, such as a failed apply"],
      ["bb visor chief wake", "Ask the chief for its pass now"],
      ["bb visor chief words", "Print what the chief's quote check reads as the user's words"],
      ["bb visor chief claims <thread-id> <reply>", "Print what a reply of the chief says of a task by hand (read/claims.ts), and what to tell it of a wrong ::task line (read/lines.ts); nothing for another thread's reply"],
    ],
    reads: ([sub]) => sub === undefined || sub === "words" || sub === CLAIMS,
    thread: false,
    run: ([sub, ...rest], context) => cli(sub, rest, context?.projectId),
  };
  async function cli(sub: string | undefined, rest: readonly string[], projectId: string | undefined) {
    if (sub === "start") {
      const projects = await bb.sdk.projects.list();
      const project = rest[0]
        ? projects.find((each) => each.name.toLowerCase() === rest[0]?.toLowerCase())
        : projects.find((each) => each.id === projectId);
      if (!project) return { exitCode: 1, stderr: `Name a bb project: ${projects.map((each) => each.name).join(", ")}.` };
      const id = await wake.start(project.id);
      await deps.mute([id]);
      return { exitCode: 0, stdout: `The chief is thread ${id}. Put tasks under it with: bb visor chief adopt <thread-id>...` };
    }
    if (sub === "adopt" && rest.length > 0) {
      for (const each of rest) await wake.adopt(each);
      return { exitCode: 0, stdout: "Adopted." };
    }
    if (sub === "fault") {
      const text = rest.join(" ").trim();
      if (!text) return { exitCode: 1, stderr: "Say what failed: bb visor chief fault <text>" };
      await wake.fault(text);
      return { exitCode: 0, stdout: "Brought the fault to the chief." };
    }
    if (sub === "wake") {
      await wake.wake();
      return { exitCode: 0, stdout: "Asked the chief for its pass." };
    }
    if (sub === CLAIMS) {
      const [threadId, reply] = rest;
      if (!threadId || reply === undefined) return { exitCode: 1, stderr: "Give the thread and its reply: bb visor chief claims <thread-id> <reply>" };
      // Only the chief's replies are checked: a task session writes of its own task in its own words.
      if (threadId !== store.id()) return { exitCode: 0, stdout: "" };
      const claims = claimsIn(reply, await openTasksNamed());
      for (const each of claims.named) bb.log.warn(`chief reply names a task in prose: ${each.by} (${each.id}, by ${each.how})`);
      for (const each of claims.stated) bb.log.warn(`chief reply states a task's state by hand: "${each.words}" (${each.kind})`);
      const wrong = await wrongLinesOf(reply);
      for (const each of wrong) bb.log.warn(`chief reply holds a wrong task line: ${each.text}`);
      return { exitCode: 0, stdout: JSON.stringify({ ...claims, sendBack: sendBackOf(wrong) }) };
    }
    if (sub === "words") {
      return { exitCode: 0, stdout: JSON.stringify(await words(), null, 2) };
    }
    return { exitCode: 0, stdout: JSON.stringify(await store.state(), null, 2) };
  }

  /** The reply's wrong ::task lines, each read from the record its card is drawn from, a closed task's too. */
  async function wrongLinesOf(reply: string): Promise<WrongLine[]> {
    const read = await Promise.all(taskLinesOf(reply).map(async (line) => wrongLine(line, line.id !== null && THREAD_ID.test(line.id) ? await deps.readTask(line.id) : null)));
    return read.filter((each) => each !== null);
  }

  async function openTasksNamed(): Promise<NamedTask[]> {
    const ids = (await deps.openThreads()).filter((id) => id !== store.id());
    const named = await Promise.all(
      ids.map(async (id) => {
        // A thread bb deleted can stay in the open index: it names no task. Any other failure is thrown.
        const thread = await bb.sdk.threads.get({ threadId: id }).catch((cause) => {
          if (/\b404\b|not found/i.test(messageOf(cause))) return null;
          throw cause;
        });
        return thread ? { id, keys: (await deps.readTask(id))?.keys ?? [], title: thread.title ?? null } : null;
      }),
    );
    return named.filter((each) => each !== null);
  }

  /** What runs once the plugin loads: children bb woke at every turn's end go quiet, the chief takes its run, and bb's own notices of the chief and the tasks are muted. */
  function begin(): void {
    void wake.quietChildren().catch((cause) => bb.log.warn(`children not moved to stuck notifications: ${String(cause)}`));
    void keepRun();
    void (async () => {
      const chiefId = store.id();
      await deps.mute([...(chiefId ? [chiefId] : []), ...(await deps.openThreads())]);
    })().catch((cause) => bb.log.warn(`bb's notices of the chief and the tasks not muted: ${String(cause)}`));
  }

  return {
    id: store.id,
    /** The chief's instructions, with the notes it kept and its last talk: read synchronously when bb builds its session. */
    instructions: () => chiefContext(store.carry(), store.talk(), deps.always()),
    /** Keep the last messages of the chief's talk with the user, at its reset, for its next context. */
    keepTalk: store.setTalk,
    /** The notes the chief keeps, each as a line numbered from 1, the number it keeps or drops it by. */
    notes: () => numbered(store.carry()),
    state: store.state,
    brought: store.brought,
    overrule: store.overrule,
    setAutomatic,
    /** Run the session cap again: the order of the tasks changed. */
    enforceCap: cap.enforce,
    start: wake.start,
    adopt: wake.adopt,
    wake: wake.wake,
    wakeFor: wake.wakeFor,
    wakeOnAsk: wake.wakeOnAsk,
    forgetWake: wake.forgetWake,
    /** The chief's turn ended, or may have while the plugin was down: what it left goes to the user, and what still waits wakes it. */
    turnEnded,
    quietChildren: wake.quietChildren,
    notify: wake.notify,
    landed: (threadId: string) => events.tell(threadId, TaskEvent.landed),
    /** Keep for the chief that every pull request of its task merged. */
    merged: (threadId: string) => events.tell(threadId, TaskEvent.merged),
    fault: wake.fault,
    inbox: wake.inbox,
    handlers,
    commands: [command],
    begin,
  };
}
export type Chief = Awaited<ReturnType<typeof createChief>>;
