// The decisions domain: the questions a session puts to the user (visor_ask, visor_go), their answers on the task's page
// or in the thread (decision_answer, visor_question), a Go's command run in the thread's bb terminal, and the
// decision record every answer is kept in (records.ts), which visor_decisions searches and the bb visor commands
// print and add to.
import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { CHIEF_CHANGED, goSchema, importedRecordSchema, itemKey, line, offeredSchema, recordKindSchema, triedSchema, whyNotSchema, type Brought, type Decision, type GoFacts, type RpcInput, type StoreNeed, type Task, groundingId, type HostClient, type WorkAccount } from "../../model/index.js";
import { code, deciderOf, DraftTool, messageOf, quoted, refuse, tellFault, TERMINAL_NOT_FOUND, typedSince, untilAborted, unvoiced, USER_ANSWERED, VOICE_FIRST, WRITING_RULES, type Command, type Kernel, type StandIn } from "../../kernel/index.js";
import type { ActsDeps } from "../acts/index.js";
import { PART_ACTS_NONE } from "../../read/split.js";
import { switchQuestion, switchRefusal, SwitchRefused, type Tasks } from "../tasks/index.js";
import { createPrecedents, keptPrecedent, PRECEDENT_RULE, shownToSession } from "./precedents.js";
import { createLooks, LookAct } from "./looks.js";
import { createRecords, type NewRecord } from "./records.js";
import { briefRefusal } from "../../read/brief.js";
import { isRealChoice } from "../../read/decided.js";
import { stands } from "../../read/stands.js";
import { restsRefusal } from "../../read/grounding.js";
import { storeWords } from "../../read/follows.js";
import { openLine, promptOf } from "../../read/goes.js";
import { GO_LABEL, SWITCH_LABEL } from "../../read/presses.js";
import { heldFrom, waitingOf } from "../../read/held.js";
import { waitingArtifacts } from "../../read/move.js";
import { phaseInHand } from "../../read/withdraw.js";
import { proposesAsking, triedRefusal } from "../../read/tried.js";

/** The most decisions one search or one read gives whole: about as many as a session reads before it asks. */
const MOST_READ = 20;

const FOLDER_RULE = "An absolute folder, on one line.";

export { LookAct } from "./looks.js";
export { keptPrecedent, LOOK_RULE, lookFields, NO_PRECEDENT, PRECEDENT_RULE, type Precedents } from "./precedents.js";
export { type NewRecord, type Records } from "./records.js";

/** What a Go terminal prints once its command ended, before its exit code. The terminal then waits for the user's Enter. */
const GO_END = "[Go finished: exit";
const GO_ENDED = /\[Go finished: exit (\d+)\]/;
const LIVE_TERMINAL = new Set(["running", "starting"]);
/**
 * How often the plugin reads a running Go's terminal, for its end and for a prompt: each shows on the task within a
 * second or two. One read is a local call that answers with what was printed since the last one, most often nothing.
 */
export const GO_READ_MS = 1_000;
/** The end of a Go terminal's output kept between reads, for an end line or a prompt that two chunks split: longer than either line. */
const GO_TAIL_KEPT = 400;
/** The bb service that follows, after a restart, each Go whose end no session was told: bb allows calls once the factory ends. */
export const GO_WATCH_SERVICE = "go-watch";

export interface DecisionsDeps {
  said: Kernel["said"];
  outward: Kernel["outward"];
  notice: Kernel["notice"];
  readTask: Tasks["readTask"];
  updateTask: Tasks["updateTask"];
  requireTask: Tasks["requireTask"];
  /** Look at a task's On you again: its terminal asks the user something, or no longer does. */
  notify: (threadId: string) => void;
  openThreads: Tasks["openThreads"];
  switchToChange: Tasks["switchToChange"];
  /** The chief's thread, what it brought to the user, and how a fault reaches it (the chief domain), or null before it loads. */
  chief: () => { id(): string | null; brought(): Promise<Brought[]>; fault(text: string): Promise<void> } | null;
  /** Whether the real-system hook holds a command for the user's Go, asked as on the thread, in its folder. */
  gateHolds: (threadId: string, command: string, folder: string) => Promise<boolean>;
  /** What the laptop lacks for a command, as the real-system hook names it with its fix, or null when it is ready. */
  gateUnready: (threadId: string, command: string) => Promise<string | null>;
  /** The password stores a command needs in its folder, as the real-system hook reads them. */
  gateStores: (threadId: string, command: string, folder: string) => Promise<StoreNeed[]>;
  /** The real-system hook's class of a command, and a command's run, each on the host of the thread's environment (domains/acts). */
  gateClass: ActsDeps["gateClass"];
  actRun: ActsDeps["actRun"];
  /** The work accounts of the user's policy file, read on the host of the thread's environment. */
  workAccounts: (threadId: string) => Promise<WorkAccount[]>;
}

async function hostOfThread(bb: BbPluginApi, threadId: string): Promise<string> {
  const { environmentId } = await bb.sdk.threads.get({ threadId });
  if (!environmentId) throw new Error("The thread has no environment, so no host to ask the real-system hook on.");
  return (await bb.sdk.environments.get({ environmentId })).hostId;
}

const ANSWERED_BY: Record<StandIn["by"], string> = { chief: "The chief answered", lead: "The swarm's lead answered" };

/** Whether the real-system hook the tools setting names holds a command for the user's Go, asked on the host of the thread's environment. */
export const gateHeld =
  (bb: BbPluginApi, host: HostClient, tools: () => Promise<{ realSystemHook: string }>) =>
  async (threadId: string, command: string, folder: string): Promise<boolean> => {
    const { realSystemHook: hook } = await tools();
    return (await host.call("gateHolds", { threadId, command, folder, hook }, { hostId: await hostOfThread(bb, threadId) })).held;
  };

/** The password stores a command needs, as the real-system hook reads them on the host of the thread's environment. */
export const gateStoresOn =
  (bb: BbPluginApi, host: HostClient, tools: () => Promise<{ realSystemHook: string }>) =>
  async (threadId: string, command: string, folder: string): Promise<StoreNeed[]> => {
    const { realSystemHook: hook } = await tools();
    return (await host.call("gateStores", { threadId, command, folder, hook }, { hostId: await hostOfThread(bb, threadId) })).stores;
  };

/**
 * What the laptop lacks for a Go card's command (the 1Password app closed, an SSO login gone), as the real-system hook
 * names it with its fix, asked on the host of the thread's environment. The card's command starts with its cd, which
 * sets the folder the hook reads.
 */
export const gateUnreadyOn =
  (bb: BbPluginApi, host: HostClient, tools: () => Promise<{ realSystemHook: string }>) =>
  async (threadId: string, command: string): Promise<string | null> => {
    const { realSystemHook: hook } = await tools();
    const { kind, what } = await host.call("gateClass", { threadId, command, folder: "/", hook }, { hostId: await hostOfThread(bb, threadId) });
    return kind === "state" ? what : null;
  };

export const accountsOf =
  (bb: BbPluginApi, host: HostClient) =>
  async (threadId: string): Promise<WorkAccount[]> =>
    (await host.call("workAccounts", {}, { hostId: await hostOfThread(bb, threadId) })).accounts;

/**
 * A command the real-system hook does not judge alone: a script file it cannot read through, sudo, which asks the
 * user's password, and git, whose move of visor's main another guard holds (.githooks/reference-transaction).
 */
const BEYOND_HOOK = /(^|[\s;&|(])(\.{1,2}\/\S+|\S+\.(sh|bash|zsh|py|mjs|cjs|js|ts|rb)|sudo|git)(?=[\s;&|)]|$)/;
/** What stands before the word a command runs: a variable set for it, or a program that only starts another. */
const BEFORE_RUN = /^\s*((\w+=\S*|npx|env|exec|command|time)\s+)*/;
/** A program run by its path, but from the system's own folders. */
const BY_PATH = /^(?!\/(usr|bin|sbin|opt)\/)\S*\//;
/** sudo, a script by its name, or an interpreter given a file: words given inline (node -p, python3 -c) are in the read to see. */
const RUNS_SCRIPT = /^(sudo|source|\.|\S+\.(sh|bash|zsh|py|mjs|cjs|js|ts|rb)|(node|bun|deno|tsx|ts-node|python3?|ruby|perl|bash|sh|zsh)\s+(?!-[cep]\b)\S+)(\s|$)/;
/** Whether a target's read runs a script or sudo, which the hook passes with no look inside. A file it only reads is no script it runs. */
const runsScript = (read: string): boolean =>
  read.split(/[;&|(`]/).some((part) => {
    const run = part.replace(BEFORE_RUN, "");
    return BY_PATH.test(run) || RUNS_SCRIPT.test(run);
  });

/** Whether a read printed an id whole: "shop-db" is not in "shop-db-prod", which is another system. */
function printsWhole(printed: string, id: string): boolean {
  const exact = id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\w.-])${exact}(?![\\w-]|\\.\\w)`).test(printed);
}

export function createDecisions(bb: BbPluginApi, deps: DecisionsDeps) {
  const { said, outward, notice, readTask, updateTask, requireTask } = deps;
  const records = createRecords(bb);
  const looks = createLooks(bb);
  const precedents = createPrecedents(records, looks);
  /**
   * Runs work in the plugin's start context, outside any press: a Go's watcher outlives the press that started it, so
   * its end notice must carry none of the press's show or words, which reach every message made inside the press.
   */
  const outsidePress = AsyncLocalStorage.snapshot();

  /**
   * Keep what the user decided in a pane. The record never fails the decision
   * it follows: a save that fails reaches the chief as a fault and the user's
   * phone, each once, with what was not kept.
   */
  async function remember(
    threadId: string,
    task: Task,
    entries: readonly (NewRecord & { item?: string })[],
  ): Promise<void> {
    try {
      const thread = await bb.sdk.threads.get({ threadId });
      const brought = (await deps.chief()?.brought()) ?? [];
      const quote = said.getStore()?.quote;
      const standIn = said.getStore()?.standIn;
      await records.add(
        entries.map(({ item, ...entry }) => ({
          threadId,
          task: thread.title ?? task.keys.join(" "),
          keys: task.keys,
          // What the chief said it would choose, before the user answered.
          guess: brought.find((each) => each.threadId === threadId && each.item === item)?.guess ?? null,
          item: item ?? null,
          source: quote ? `Said to the chief: "${quote}"` : null,
          ...entry,
          ...standIn,
        })),
      );
      bb.realtime.publish(CHIEF_CHANGED, {});
    } catch (cause) {
      await unsaved(threadId, entries.map((entry) => `${entry.question} -> ${entry.choice}`), messageOf(cause));
    }
  }

  /** Bring a failed write of the record to the chief and the phone, each once, with each line it did not keep. */
  async function unsaved(threadId: string, lost: readonly string[], cause: string): Promise<void> {
    const fault = `The decision record did not save on task ${threadId}: ${cause}\n${lost.map((line) => `- ${line}`).join("\n")}`;
    await tellFault(bb, { title: "Decision record not saved", body: fault, threadId }, async (text) => {
      const chief = deps.chief();
      if (!chief) throw new Error("the chief is not loaded");
      await chief.fault(text);
    });
  }

  bb.agents.registerTool({
    name: "visor_ask",
    description: `Ask the user to decide something, as a card on the task's page. Use it for every question that is the user's: product meaning, scope, design, anything outward, anything a revert does not undo. Never ask in the chat. One kind is not a card: what the user means by the ask, which visor_intent puts to them one question at a time. What a careful reader would decide the same way, decide yourself and say so in one line.\n\n${WRITING_RULES}\n- plain: the question in plain words a non-engineer follows, with the brief's words; the sheet draws it above the question.\n- question: the whole question in one sentence.\n- short: the question itself in three to six words, with its question mark, as the task's row in the sidebar says it: "What shows at 0 bakes left?".\n- options: two or three, the recommended one first; effect says what choosing it changes for the product's users or the teams building on it.\n- whyNow: why you ask it now and what it decides, in one sentence; the sheet draws it under the question.\n- reason: why the first option is the recommended one, in a few words the sheet puts after "Recommended:".\n- reversible: true when a revert undoes the choice; false when it does not; null when it changes no code.\n- inPerson: true when only the user can see or do it, such as a look at a screen or an act on their phone; the options are then what they saw or did ("It reads right", "Something is off"), and nobody answers it for them.\n- rests: the ids of the grounding's facts, consumers or sources (visor_ground) the user needs to answer it; a question they answer is no question.\n- precedent: ${PRECEDENT_RULE}\n- tried and whyNot: on a question that proposes asking a person (the PO, a colleague, a partner), what you tried to settle the fact yourself and why that cannot, or why it asks no fact.\n- part: in a swarm's lead alone, the name of the part the question comes from: the user reads whose it is, and that the other parts go on. null when it is of the whole.`,
    presentation: { label: { pending: "Asking the user", completed: "Asked the user" } },
    parameters: z.object({
      plain: line,
      question: line,
      short: line,
      options: z.array(offeredSchema).min(2).max(3),
      whyNow: line,
      reason: line,
      reversible: z.boolean().nullable().default(null),
      inPerson: z.boolean().default(false),
      precedent: z.string().trim().min(1).nullable().default(null),
      rests: z.array(groundingId).max(6).default([]),
      tried: triedSchema,
      whyNot: whyNotSchema,
      part: line.nullable().default(null),
    }),
    async execute({ plain, question, short, options, whyNow, reason, reversible, inPerson, precedent, rests, tried, whyNot, part }, { threadId }) {
      const task = await readTask(threadId);
      if (part && !task?.swarm?.split.some((each) => each.name === part)) return refuse(task?.swarm ? `No part ${part}: the split names ${task.swarm.split.map((each) => each.name).join(", ")}.` : "part names a part of the swarm this task leads, and it leads none: leave it out.");
      const asking = proposesAsking([plain, question, ...options.flatMap((option) => [option.label, option.effect])]);
      const refused =
        briefRefusal(task) ?? restsRefusal(task?.grounding ?? null, rests, "The question") ?? (asking ? triedRefusal("The question", tried, whyNot) : null);
      if (refused) return refuse(refused);
      const asksFor = part ? await readTask(task!.swarm!.threads[part] ?? "") : null;
      const about = waitingArtifacts(asksFor).map(({ kind, version }) => itemKey(kind, version));
      const unread = await precedents.refusal(threadId, LookAct.Question, [{ question, options: options.map((option) => option.label), precedent, replaces: options.some((option) => option.replaces) }]);
      if (unread) return refuse(unread);
      await addDecision(threadId, { plain, question, short, options, whyNow, reason, reversible, inPerson, precedent: keptPrecedent(precedent), rests, part, about });
      const holds = task && waitingOf(task).length > 0 ? " What you handed over and the user has not decided asks for no approval until you rest on the answer." : "";
      return `The question is on the task's page.${holds} End your turn now with one line saying so. The answer arrives as the plugin's notice, ${USER_ANSWERED}. When the user answers it in the thread instead, or it no longer applies, close it with visor_question.`;
    },
  });

  async function addDecision(threadId: string, asked: Pick<Decision, "plain" | "question" | "reversible" | "precedent" | "rests"> & { options: readonly z.input<typeof offeredSchema>[] } & Partial<Pick<Decision, "short" | "whyNow" | "reason" | "command" | "go" | "stores" | "text" | "toChange" | "part" | "about" | "inPerson">>) {
    await updateTask(threadId, (task) => ({
      ...task,
      decisions: [
        ...task.decisions,
        {
          id: randomUUID().slice(0, 8),
          short: null,
          whyNow: null,
          reason: null,
          command: null,
          go: null,
          stores: [],
          text: null,
          toChange: null,
          part: null,
          about: [],
          inPerson: false,
          ...asked,
          options: asked.options.map((option) => offeredSchema.parse(option)),
          answeredBy: null,
          status: "waiting" as const,
          choice: null,
          note: null,
          quote: null,
          why: null,
          phase: phaseInHand(task).phase,
          askedAt: Date.now(),
          answeredAt: null,
          terminal: null,
          goEnd: null,
          goAsks: null,
        },
      ],
    }));
  }

  const inFolder = (folder: string, command: string) => `cd '${folder.replaceAll("'", "'\\''")}' || exit 1\n${command}`;
  /** The folder a card's command starts in, as inFolder wrote it; null for a command that names none. */
  const folderOf = (command: string) => /^cd '((?:[^']|'\\'')*)' \|\| exit 1\n/.exec(command)?.[1]?.replaceAll("'\\''", "'") ?? null;

  /**
   * Put a go card for one command: the user's Go press runs it once in the thread's bb terminal, in the folder
   * given. The terminal opens in the thread's folder: the cd runs the command where it was asked, and a folder
   * that is gone stops every line of it.
   */
  async function askGo(threadId: string, { command, folder, why, whyNow, go, text }: { command: string; folder: string; why: string; whyNow: string; go: GoFacts; text: string | null }) {
    const stores = await deps.gateStores(threadId, command, folder);
    await addDecision(threadId, {
      plain: null,
      question: why,
      options: [
        { label: GO_LABEL, effect: ["This exact command runs once, in this thread's bb terminal.", ...storeWords(stores)].join(" ") },
        { label: "No", effect: "The command does not run." },
      ],
      reversible: false,
      precedent: null,
      rests: [],
      command: inFolder(folder, command),
      whyNow,
      go,
      stores,
      text,
    });
  }

  /**
   * Read a Go's target from the running setup, on the host and in the folder its command will run in, or say why it
   * is not proven. No refusal says what the read printed, as it may hold a password.
   */
  async function targetRefusal(threadId: string, { id, read }: Pick<GoFacts["target"], "id" | "read">, folder: string): Promise<string | null> {
    if (/^\s*(echo|printf)\s/.test(read) && read.includes(id)) return "target.read prints words you wrote yourself. Give the command that reads the target from the running setup (its config, its variable, the account's identity), then call visor_go again.";
    if (runsScript(read)) return `${code(read)} runs a script or sudo, and nothing shows that it only reads. Give a plain command that prints the target (printenv, grep in the config, the tool's own view), then call visor_go again.`;
    const { kind, what } = await deps.gateClass(threadId, read, folder);
    if (kind === "state") return `target.read cannot run yet: ${what}, then call visor_go again.`;
    if (kind !== "pass") return `${code(read)} is no read: the real-system hook classes it ${kind}. target.read only reads, so give a command the hook passes (for git, git rev-parse).`;
    const ran = await deps.actRun(threadId, read, folder);
    if (ran.exitCode !== 0) return `target.read failed with exit ${ran.exitCode}, so nothing shows where the command runs. Run it yourself in ${folder}, fix it, then call visor_go again.`;
    if (!printsWhole(ran.stdout, id)) return `target.read ran, and what it printed does not hold ${JSON.stringify(id)} as a whole name: the command may reach another system than the one you name. Check where it runs, then call visor_go again.`;
    return null;
  }

  /**
   * Read a Go's target again at the press: the setup may name another system than when the card was asked, and the user
   * ticked the one the card names. Throws when it does, and the card waits.
   */
  async function stillOn(threadId: string, target: GoFacts["target"], command: string): Promise<void> {
    const folder = folderOf(command);
    const refusal = folder === null ? "the card names no folder to read it in" : await targetRefusal(threadId, target, folder);
    if (refusal === null) return;
    bb.log.warn(`Go refused at its press for ${threadId}: ${refusal}`);
    throw new Error(`Go did not run: nothing shows any more that it runs on ${target.name} (${target.id}). Ask Claude to check where it runs and to ask again.`);
  }

  /** The character no posted text of the user's holds (global CLAUDE.md, response style). */
  const EM_DASH = "\u2014";

  /**
   * The lines that write a card's text to a new file and name it $GO_TEXT, at the press: the words the command posts
   * are the card's, whatever the session wrote since. A quoted heredoc keeps every character, and its end word is one
   * the text does not hold. The file goes once the command's subshell exits.
   */
  function goTextFile(text: string): string {
    let end = "GO_TEXT_END";
    while (text.includes(end)) end += "_";
    return `GO_TEXT="$(mktemp -t go-text)" || exit 1\ntrap 'rm -f "$GO_TEXT"' EXIT\ncat > "$GO_TEXT" <<'${end}' || exit 1\n${text}\n${end}`;
  }

  /**
   * The bb terminals of a task's Go presses whose end the plugin has not recorded yet. A task waits on these, not on
   * its terminal's output: a close that follows the output alone can archive the thread between the end line and the
   * record, and the end's notice then reaches a thread bb refuses.
   */
  async function runningGoes(task: Pick<Task, "decisions">): Promise<string[]> {
    return task.decisions.flatMap((decision) => (decision.terminal && decision.goEnd === null ? [decision.terminal] : []));
  }

  const disposed = new AbortController();
  /** The Goes a watcher follows now, by their decision. */
  const followed = new Set<string>();
  bb.onDispose(() => disposed.abort());
  /**
   * Follow a Go's terminal until its end line, or its close with none, and tell the session once, with the exit code:
   * no event says when a command in an open terminal ends. A read that fails is tried again at the next tick.
   */
  function watchGo(threadId: string, id: string, terminalId: string, asked: string | null = null): void {
    let since = 0;
    let tail = "";
    /** The prompt the terminal stands at, as the record holds it. */
    let asks = asked;
    const setAsks = async (text: string | null): Promise<void> => {
      if (text === asks) return;
      const goAsks = text === null ? null : { text, at: Date.now() };
      await updateTask(threadId, (task) => ({ ...task, decisions: task.decisions.map((each) => (each.id === id && each.goEnd === null ? { ...each, goAsks } : each)) }));
      asks = text;
      deps.notify(threadId);
    };
    const tick = async (): Promise<boolean> => {
      for (;;) {
        const read = await bb.sdk.terminals.output({ terminalId, sinceSeq: since });
        const text = tail + read.chunks.map((chunk) => Buffer.from(chunk.dataBase64, "base64").toString("utf8")).join("");
        const exit = GO_ENDED.exec(text)?.[1];
        if (exit !== undefined) return goEnded(threadId, id, terminalId, Number(exit)).then(() => true);
        tail = text.slice(-GO_TAIL_KEPT);
        const open = LIVE_TERMINAL.has(read.status);
        if (read.chunks.length === 0 || read.nextSeq <= since) {
          if (!open) return goEnded(threadId, id, terminalId, "closed").then(() => true);
          // Nothing more came since the last read: the line the cursor stands on is a prompt, or no question at all.
          if (asks === null) await setAsks(promptOf(tail));
          return false;
        }
        since = read.nextSeq;
        // What the user types at a prompt shows on its own line until they press Enter: the prompt still waits.
        if (asks !== null && !openLine(tail).includes(asks)) await setAsks(null);
      }
    };
    const next = () => {
      if (disposed.signal.aborted) return;
      // The wait keeps no process alive by itself: the plugin's host lives on its own work.
      setTimeout(() => {
        void tick()
          // bb drops a terminal some time after it closed: its command's end can no more be read, and no later read finds it.
          .catch((cause: { code?: string }) => (cause.code === TERMINAL_NOT_FOUND ? goEnded(threadId, id, terminalId, "closed").then(() => true) : Promise.reject(cause)))
          .catch((cause) => (bb.log.warn(`Go terminal ${terminalId} not read: ${messageOf(cause)}`), false))
          .then((done) => (done ? void followed.delete(id) : next()));
      }, GO_READ_MS).unref();
    };
    if (followed.has(id)) return;
    followed.add(id);
    next();
  }
  /** Follow each Go of a task whose end is not recorded, where no watcher does yet. */
  async function followGoes(threadId: string): Promise<void> {
    for (const each of (await readTask(threadId))?.decisions ?? []) if (each.terminal && each.goEnd === null) watchGo(threadId, each.id, each.terminal, each.goAsks?.text ?? null);
  }
  // A task closed over a running Go and opened again after a restart: no watcher follows it, as a restart takes the open ones.
  bb.events.on("thread.unarchived", ({ thread }) => followGoes(thread.id).catch((cause) => bb.log.warn(`the Go terminals of ${thread.id} not followed again: ${messageOf(cause)}`)));
  /** Record a Go's end and tell its session, once: a second watcher of the same Go finds it told. */
  async function goEnded(threadId: string, id: string, terminalId: string, end: number | "closed"): Promise<void> {
    let first = false;
    let held = false;
    await updateTask(threadId, (task) => ({
      ...task,
      decisions: task.decisions.map((each) => (each.id === id && each.goEnd === null ? ((first = true), (held = task.hold !== null), { ...each, goEnd: end, goAsks: null }) : each)),
    }));
    // A held task is sent nothing: the end stays on its Go, which the session reads once the user resumes it.
    if (!first || held) return;
    // A closed task's thread is archived, and bb refuses a message to it and keeps it queued: the end stays on its Go.
    if ((await bb.sdk.threads.get({ threadId })).archivedAt) return;
    const read = code(`bb terminal wait ${terminalId} --from-start --regex 'Go finished: exit [0-9]+' --json`);
    // The end steers the turn the session works in, so the session learns it there and answers once. It is for the
    // session alone: the user sent nothing, so the chat shows no card for it.
    await notice(
      threadId,
      end === 0
        ? { title: "Go command ended: exit 0", lines: [`The command in terminal ${code(terminalId)} passed.`], next: `Go on with what it unblocked. ${read} gives what it printed.` }
        : end === "closed"
          ? { title: "Go terminal closed before its command ended", lines: [`Terminal ${code(terminalId)} closed with no end line, so the command's outcome is unknown.`], next: `Tell the user. ${read} gives what it printed before the close.` }
          : { title: `Go command failed: exit ${end}`, lines: [`The command in terminal ${code(terminalId)} failed.`], next: `Read what it printed with ${read}, and tell the user the cause. Do not run the command yourself.` },
      { mode: "steer-if-active", agentOnly: true },
    );
  }
  // After a restart, each Go whose end no session was told is followed again: its watcher ended with the old plugin.
  let resumed = false;
  bb.background.service(GO_WATCH_SERVICE, {
    start: (signal) => {
      if (!resumed) {
        void (async () => {
          for (const threadId of await deps.openThreads()) await followGoes(threadId);
        })().catch((cause) => bb.log.warn(`Go terminals not followed again: ${messageOf(cause)}`));
      }
      resumed = true;
      return untilAborted(signal);
    },
  });

  /** The presses on go cards in flight, by thread and card, so one Go never runs its command twice. */
  const pressing = new Set<string>();
  async function answerDecision(threadId: string, id: string, change: Partial<Decision>, from?: Decision["status"]): Promise<Task> {
    return updateTask(threadId, (task) => {
      if (from !== undefined && task.decisions.find((each) => each.id === id)?.status !== from) throw new Error("That question is already answered");
      return { ...task, decisions: task.decisions.map((each) => (each.id === id ? { ...each, ...change } : each)) };
    });
  }

  /**
   * Run a command the user pressed Go on, in the thread's bb terminal: zsh runs it in the thread's
   * folder, and the terminal carries no BB_THREAD_ID, so the guards that refuse a session let it pass.
   */
  async function runGo(threadId: string, command: string, text: string | null): Promise<string> {
    // A card starts with its cd line: the title names the command after it.
    const head = command.split("\n").find((line) => !line.endsWith("|| exit 1")) ?? command;
    const script = text === null ? command : `${goTextFile(text)}\n${command}`;
    await closeFinishedGoes(threadId).catch((cause: unknown) => bb.log.warn(`Finished Go terminals of ${threadId} not closed: ${messageOf(cause)}`));
    try {
      // The command runs in a subshell, so its own exit stops it alone. The terminal then prints its exit code
      // and waits for the user's Enter, so what the command printed stays in the side panel until they read it, and
      // the terminal exits with no shell left open. sudo -k forgets a password the command took.
      const terminal = await bb.sdk.terminals.create({
        scope: { kind: "thread", threadId },
        start: { mode: "command", command: `(\n${script}\n)\nprintf '\\n${GO_END} %s]\\n' $?\nsudo -k 2>/dev/null\nprintf 'Press Enter to close this terminal.'\nread -r _go_enter` },
        title: `Go: ${head.length > 60 ? `${head.slice(0, 59)}…` : head}`,
        cols: 200,
        rows: 50,
      });
      return terminal.id;
    } catch (cause) {
      throw new Error(`The command did not start in a bb terminal: ${messageOf(cause)}`);
    }
  }

  /**
   * Close the terminals of the thread's earlier Goes that ended but still wait for the user's Enter, so the side panel
   * holds one Go tab: the one that runs now.
   */
  async function closeFinishedGoes(threadId: string): Promise<void> {
    const finished = new Set((await readTask(threadId))?.decisions.flatMap((each) => (each.terminal && each.goEnd !== null ? [each.terminal] : [])));
    const { sessions } = await bb.sdk.terminals.list({ scope: { kind: "thread", threadId } });
    for (const each of sessions) if (finished.has(each.id) && LIVE_TERMINAL.has(each.status)) await bb.sdk.terminals.close({ terminalId: each.id, mode: "force" });
  }

  // A guard keeps some commands for the user's yes: the real-system hook
  // (the guards plugin's gate-real-systems.sh), the record guard of `bb visor`, the guard on the
  // main of visor. The yes is the user's press, which opens once they ticked where the command runs. It runs that exact
  // command in the thread's bb terminal (decision_answer): the session never runs it, and the user never types it.
  bb.agents.registerTool({
    name: DraftTool.Go,
    description: `Ask the user's go for one command that a guard keeps for their yes, as a card in On you and on the task's page, where the user ticks where the command runs, then presses Run it. Call it when a guard refuses a command until the user's go: the real-system hook, a write by hand to the visor plugin, a move of visor's main. Once the user presses it, the plugin runs that exact command in this thread's bb terminal, in the folder you give, and tells you once it ends, with its exit code: never run the command yourself.\n\n${WRITING_RULES}\n- command: the command the guard refused, character for character, with each variable of your own shell written out as its value: the bb terminal carries none of them (BB_THREAD_ID, BB_THREAD_STORAGE, BB_PROJECT_ID, BB_ENVIRONMENT_ID, CLAUDE_*).\n- folder: the absolute folder you ran the command in (what pwd prints there): the card's command starts with a cd to it, and stops when it fails.\n- why: what the command does on which system, as one question the user answers by the press ("Fill in the bake time of 18 204 old bookings on staging?").\n- whyNow: why it runs now, in one sentence.\n- target: where the command runs, which the user ticks before the press opens. name: the system in words they know ("the staging database"). id: what the running setup calls it (a host, an account's number, a ticket's key). read: one command that only reads and prints that id from the running setup (the variable or config the command itself uses, the account's identity, the ticket), never from words you wrote. The plugin runs read itself in folder and refuses the card when it fails or does not print id; it keeps nothing of what read printed. read is a plain command the real-system hook passes, never a script, sudo or varlock run: when a secret holds the target, read the config that names it beside the secret.\n- changes: what the command changes there. takes: how long, as "about 4 minutes". wayBack: how the change is taken back, or null when nothing does.\n- checks: what you checked before asking, at most 6, each a claim with the proof you saw; proof null for what you did not check, which the card then says.\n- text: when the command posts words in the user's name (a ticket comment, a pull request body, a reply), those exact words, which the card shows; null otherwise. ${VOICE_FIRST} The command reads them from the file "$GO_TEXT" names (acli ... --body-file "$GO_TEXT", gh ... --body-file "$GO_TEXT"), which the plugin writes at the press, never from a file of yours or from words inside the command.`,
    presentation: { label: { pending: "Asking the user's go", completed: "Asked the user's go" } },
    parameters: z.object({
      command: z.string().min(1),
      folder: z.string().regex(/^\/[^\n]*$/, FOLDER_RULE).describe(FOLDER_RULE),
      why: line,
      whyNow: line,
      target: goSchema.shape.target.omit({ at: true }),
      changes: goSchema.shape.changes,
      takes: goSchema.shape.takes,
      wayBack: goSchema.shape.wayBack,
      checks: goSchema.shape.checks.default([]),
      text: z.string().trim().min(1).nullable().default(null),
    }),
    async execute({ command, folder, why, whyNow, target, changes, takes, wayBack, checks, text }, { threadId }) {
      // A mechanic task asks only through Go cards, with no brief; any other task's Go is a question, which waits for it.
      const task = await readTask(threadId);
      if (task?.part) return refuse(PART_ACTS_NONE);
      const noBrief = briefRefusal(task);
      if (noBrief) return refuse(noBrief);
      // The card's words and what the command posts are one: the command reads the file the plugin writes from the card.
      const readsText = /\$\{?GO_TEXT\b/.test(command);
      if (text !== null && !readsText) return refuse('The command posts no words from "$GO_TEXT", so the card would show words the command does not post. Read them from that file (--body-file "$GO_TEXT"), then call visor_go again.');
      if (text === null && readsText) return refuse('The command reads "$GO_TEXT", which only a card with text writes. Give the exact words in text, then call visor_go again.');
      // Opening and merging a pull request are cards of the plugin: it records the pull request, moves the tickets
      // and checks the merge, which a Go in a bb terminal skips.
      if (/(^|[\s;&|(])gh\s+pr\s+(create|merge)\b/.test(command)) {
        return refuse("A pull request opens and merges on its own card in the Land stage, never on a Go: draft it with visor_propose_pulls. The plugin merges it on the user's Merge press.");
      }
      // A Go runs in a bb terminal, which no hook reads: the rules gate-rules.sh holds for posted words hold here.
      if ([command, text ?? ""].some((each) => each.includes(EM_DASH))) {
        return refuse("The words this posts contain an em dash (U+2014). Rewrite them with a colon, parentheses, a comma or a period, then call visor_go again.");
      }
      // A gh command on a work org of the user's policy file acts as gh's active account unless it carries that org's
      // login's token: the org is named in the command, or known by the folder.
      if (/(^|[\s;&|(])gh\s/.test(command) && !command.includes("GH_TOKEN=")) {
        const account = (await deps.workAccounts(threadId)).find(
          ({ org, folder: under }) => command.includes(org) || (under !== null && (folder === under || folder.startsWith(`${under}/`))),
        );
        if (account) {
          return refuse(`A gh command on ${account.org} acts as gh's active account, not ${account.login}. Prefix the gh command with GH_TOKEN=$(gh auth token --user ${account.login}), then call visor_go again.`);
        }
      }
      // A variable of the session's own shell would run empty in the bb terminal, and the command would do something else.
      const own = /\$\{?(BB_THREAD_ID|BB_THREAD_STORAGE|BB_PROJECT_ID|BB_ENVIRONMENT_ID|CLAUDE_\w+)\b/.exec(command);
      if (own) {
        return refuse(`The command names $${own[1]}, which the bb terminal a Go runs in does not carry, so it would run empty there. Write its value itself (this thread is ${threadId}), then call visor_go again.`);
      }
      // A command the hook passes is the session's own to run: a card for it spends a press of the user's on nothing.
      if (!BEYOND_HOOK.test(command) && !(await deps.gateHolds(threadId, command, folder))) {
        return refuse("The real-system hook passes this command, so it needs no Go: run it yourself. A sign-in or a password prompt runs in a bb terminal you create (bb terminal create --thread), where the user sees it.");
      }
      if (text !== null) {
        const unwritten = await unvoiced(bb, threadId, DraftTool.Go);
        if (unwritten) return refuse(unwritten);
      }
      const unproven = await targetRefusal(threadId, target, folder);
      if (unproven) return refuse(unproven);
      await askGo(threadId, { command, folder, why, whyNow, go: { target: { ...target, at: Date.now() }, changes, takes, wayBack, checks }, text });
      return `The go card waits in On you and on the task's page. End your turn now with one line saying so. The answer arrives as the plugin's notice, ${USER_ANSWERED}. On Go, the plugin runs the command in this thread's bb terminal and tells you once it ends, with its exit code: never run the command yourself.`;
    },
  });

  async function switchOrRefusal(threadId: string, change: string): Promise<{ text: string; refused: null } | { text: null; refused: string }> {
    try {
      return { text: await deps.switchToChange(threadId, change), refused: null };
    } catch (cause) {
      if (cause instanceof SwitchRefused) return { text: null, refused: cause.message };
      throw cause;
    }
  }

  async function closeSwitchCards(threadId: string, quote: string): Promise<void> {
    await updateTask(threadId, (task) => ({
      ...task,
      decisions: task.decisions.map((each) =>
        each.status === "waiting" && each.toChange !== null ? { ...each, status: "answered" as const, answeredBy: "user" as const, choice: 0, quote, answeredAt: Date.now() } : each,
      ),
    }));
  }

  /** Whether the chief passed the quote on to the task after a moment, and the user typed it to the chief after that moment too. */
  async function passedOnSince(task: Task, quote: string, since: number): Promise<boolean> {
    const chiefId = deps.chief()?.id();
    const passedOn = task.messages.flatMap((each) => (each.by === "user" && each.at > since ? [each.text] : []));
    return Boolean(chiefId && quoted(passedOn, quote) && quoted(await typedSince(bb, chiefId, since), quote));
  }

  // An answer task becomes a change task on the user's word, so the research stays in the same thread (domains/tasks/switch.ts).
  bb.agents.registerTool({
    name: "visor_switch",
    description:
      "Make this answer task a change task, when what it found needs a repo changed, so the change is built here with the research at hand. Only before the user agreed with the answer: Agree closes the task. change: what the change does, and in which repo, in one line. quote: the user's own words asking for the change, exactly as they typed them in this thread (or the chief passed them on) after the research began; the plugin checks them and keeps them, and the switch is made at once. With no quote, when you find the change yourself, the switch goes on a card on the task's page that only the user presses, never the chief. The answer, waiting or not, is then kept for reading only, and the task finds the change's intent and plan before it edits anything.",
    presentation: { label: { pending: "Making it a change task", completed: "Made it a change task" } },
    parameters: z.object({ change: line, quote: z.string().trim().min(1).nullable().default(null) }),
    async execute({ change, quote }, { threadId }) {
      const task = await readTask(threadId);
      if (!task) return refuse("This thread carries no task.");
      // Only words typed once the research began ask for the change: the ask that started the research never does.
      const since = task.buildStarted;
      const typedHere = quote !== null && since !== null && quoted(await typedSince(bb, threadId, since), quote, true);
      const heard = typedHere || (quote !== null && since !== null && (await passedOnSince(task, quote, since)));
      const refusal = switchRefusal(task, quote, heard);
      if (refusal) return refuse(refusal);
      if (!quote) {
        if (task.decisions.some((each) => each.status === "waiting" && each.toChange !== null)) {
          return refuse("A switch card of yours already waits on the user. End your turn: their press comes as the plugin's notice.");
        }
        await addDecision(threadId, {
          plain: "Build this change here, with the research at hand?",
          question: switchQuestion(change),
          short: "Build this change here?",
          options: [
            { label: SWITCH_LABEL, effect: "The session finds the change's intent, plans it and edits its worktree; the answer stays readable." },
            { label: "Keep it an answer task", effect: "The task ends on its answer, and a change starts as a new task." },
          ],
          reversible: null,
          precedent: null,
          rests: [],
          toChange: change,
        });
        return "The switch is on a card on the task's page, for the user's press alone. End your turn with one line saying so: their press comes as the plugin's notice.";
      }
      const said = await switchOrRefusal(threadId, change);
      if (said.refused !== null) return refuse(said.refused);
      await closeSwitchCards(threadId, quote);
      await remember(threadId, task, [{ kind: "question", question: switchQuestion(change), choice: SWITCH_LABEL, source: `${typedHere ? "Said in the task's thread" : "Said to the chief"}: "${quote}"` }]);
      return said.text;
    },
  });

  // A question the user answered in the thread, not on the sheet, or one that no longer applies: without this,
  // its card stays waiting on the task's page and in the chief's queue after the work went on.
  bb.agents.registerTool({
    name: "visor_question",
    description: `Close a question of yours on the task's page that no press there closed: the user answered it in the thread, or it no longer applies. Give answer or withdraw, not both.\n\n${WRITING_RULES}\n- id: the question's id, as visor_show lists it.\n- answer: the user's answer typed in the thread. quote: their words that say it, exactly as they typed them in this thread after the question was asked; the plugin checks them. choice: the option their words take, by number from 0, or null when no option fits. note: what their words say, when no option fits or they add to it; null otherwise. A question the chief answered takes the user's own answer in place of the chief's. A go card takes only the user's Go press. A switch card the user answered in the thread goes through visor_switch with their words as quote, or is withdrawn when they keep it an answer task.\n- withdraw: why the question no longer applies, for the user to read on the task's page. Only a question that still waits.`,
    presentation: { label: { pending: "Closing the question", completed: "Closed the question" } },
    parameters: z.object({
      id: z.string().trim().min(1),
      answer: z
        .object({
          quote: z.string().trim().min(2),
          choice: z.number().int().min(0).nullable().default(null),
          note: z.string().trim().min(1).nullable().default(null),
        })
        .nullable()
        .default(null),
      withdraw: line.nullable().default(null),
    }),
    async execute({ id, answer, withdraw }, { threadId }) {
      if ((answer === null) === (withdraw === null)) return refuse("Give answer or withdraw, one of them.");
      const task = await readTask(threadId);
      const asked = task?.decisions.find((each) => each.id === id);
      if (!task || !asked) return refuse(`No question ${id} in this task. visor_show lists them.`);
      if (asked.status === "withdrawn") return refuse(`Question ${id} is withdrawn already: ${asked.why ?? "no reason kept"}.`);
      if (asked.status === "answered" && (withdraw !== null || asked.answeredBy === "user")) {
        return refuse(`The ${asked.answeredBy ?? "user"} answered question ${id} already, and that answer stands. A changed answer is a new visor_ask.`);
      }
      const unchanged = (now: Task) => {
        const same = now.decisions.find((each) => each.id === id);
        return same?.status === asked.status && same.answeredBy === asked.answeredBy;
      };
      if (withdraw !== null) {
        const now = await readTask(threadId);
        if (!now || !unchanged(now)) return refuse(`Question ${id} changed while you withdrew it: read it again with visor_show.`);
        await updateTask(threadId, (latest) => ({
          ...latest,
          decisions: latest.decisions.map((each) => (each.id === id ? { ...each, status: "withdrawn" as const, why: withdraw } : each)),
        }));
        return "The question is withdrawn. The task's page shows it with your reason, and the chief's queue no longer holds it.";
      }
      if (!answer) return refuse("Give answer or withdraw, one of them.");
      if (asked.toChange !== null) {
        return refuse("A switch card is answered by the user's press, or by visor_switch with their words asking for the change as quote. Withdraw it when they keep it an answer task.");
      }
      if (asked.command !== null) {
        return refuse("A go card takes only the user's Go press on the task's page: that press alone runs the command, in this thread's bb terminal. Withdraw it when the command is no longer needed.");
      }
      if (answer.choice === null && answer.note === null) return refuse("Give the option the user's words take as choice, or what they say as note.");
      const option = answer.choice === null ? null : asked.options[answer.choice];
      if (answer.choice !== null && !option) return refuse(`Question ${id} has no option ${answer.choice}: its options are numbered from 0 to ${asked.options.length - 1}.`);
      // Only what the user typed in this task's own thread after the question was asked answers it, as visor_intent checks.
      if (!quoted(await typedSince(bb, threadId, asked.askedAt), answer.quote, true)) {
        return refuse(`The quote is not in what the user typed in this thread since question ${id} was asked. Quote their own words exactly; an answer pressed on the task's page is recorded already.`);
      }
      const replaces = await precedents.replacedWith({ answer: option, precedent: asked.precedent, by: "user", threadId, item: itemKey("question", id) });
      const now = await readTask(threadId);
      if (!now || !unchanged(now)) return refuse(`Question ${id} changed while you recorded its answer: read it again with visor_show.`);
      await updateTask(threadId, (latest) => ({
        ...latest,
        decisions: latest.decisions.map((each) =>
          each.id === id
            ? { ...each, status: "answered" as const, answeredBy: "user" as const, choice: answer.choice, note: answer.note, quote: answer.quote, answeredAt: Date.now() }
            : each,
        ),
      }));
      // The user's own answer replaces one taken in their place: the record of that one no longer stands.
      const { answeredBy } = asked;
      if (answeredBy !== null && answeredBy !== "user") {
        try {
          const replaced = (await records.all()).filter(
            (each) => each.threadId === threadId && each.kind === "question" && each.by === answeredBy && !each.overruled && each.question === asked.question,
          );
          for (const record of replaced) await records.change(record.id, { overruled: true });
        } catch (cause) {
          await unsaved(threadId, [`The ${answeredBy}'s answer stands, not taken back: ${asked.question}`], messageOf(cause));
        }
      }
      await remember(threadId, now, [
        {
          item: itemKey("question", id),
          kind: "question",
          question: asked.question,
          options: asked.options.map((each) => each.label),
          choice: option?.label ?? answer.note ?? "",
          recommended: answer.choice === null ? null : answer.choice === 0,
          note: answer.quote,
          replaces,
          reversible: asked.reversible,
          source: "Said in the task's thread",
        },
      ]);
      return answeredBy !== null && answeredBy !== "user"
        ? `The user's answer replaces the ${answeredBy}'s, and the record takes it. Go on with the work on their answer.`
        : "The answer is recorded, on the task's page and in the decision record. Go on with the work on it.";
    },
  });

  bb.agents.registerTool({
    name: "visor_decisions",
    description:
      "Search what was already decided and still stands, across every task: questions answered, intents, plans' choices, and what the user wrote on a plan or a report. A routine yes (a Go, an approval) is left out unless you give its kind. ids reads decisions whole, in place of a search. A question put with no precedent comes back with the closest ones by itself; search here when you want others. The closest come first, and the last ones can be about something else. When one matters for your question, give its id as precedent in visor_ask, or on the question in visor_intent. Never treat a match as leave to skip the question: cite it, or bring the question to the user.",
    presentation: { label: { pending: "Searching the decisions", completed: "Searched the decisions" } },
    parameters: z.object({
      query: z.string().trim().min(3).nullable().default(null),
      ids: z.array(z.string().trim().min(1)).max(MOST_READ).default([]),
      kind: recordKindSchema.nullable().default(null),
      limit: z.number().int().min(1).max(MOST_READ).default(8),
    }),
    async execute({ query, ids, kind, limit }) {
      if (ids.length > 0) {
        const all = await records.all();
        const missing = ids.filter((id) => !all.some((record) => record.id === id));
        if (missing.length > 0) return refuse(`No decision ${missing.join(", ")} in the record.`);
        return JSON.stringify(all.filter((record) => ids.includes(record.id)).map((record) => ({ ...shownToSession(record), stands: stands(record, all) })), null, 1);
      }
      if (query === null) return refuse("Give query, the words to search, or ids, the decisions to read whole.");
      const found = await records.search(query, (record, all) => stands(record, all) && (kind === null ? isRealChoice(record) : record.kind === kind), limit);
      if (found.length === 0) return "No earlier decision matches. The question is new: bring it to the user.";
      return JSON.stringify(
        found.map(shownToSession),
        null,
        1,
      );
    },
  });

  /** What the session is told once the user pressed a switch card: the switch made, refused as the task moved, or kept an answer task. */
  async function switchOnPress(threadId: string, change: string, choice: number): Promise<string> {
    if (choice !== 0) return "The user keeps it an answer task: end it on its answer.";
    const said = await switchOrRefusal(threadId, change);
    return said.refused !== null ? `No switch: ${said.refused}` : said.text;
  }

  const handlers = {
    decision_answer: async ({ threadId, id, choice, note }: RpcInput<"decision_answer">) => {
      const task = await requireTask(threadId);
      const decision = task.decisions.find((each) => each.id === id);
      if (!decision) throw new Error("That question is gone");
      if (decision.status === "withdrawn") throw new Error(`The session withdrew that question: ${decision.why ?? "no reason kept"}`);
      if (decision.status !== "waiting") throw new Error("That question is already answered");
      const option = choice === null ? null : decision.options[choice];
      if (choice !== null && !option) throw new Error(`No option ${choice + 1}`);
      // The user's own words answer a question alone: a command runs or not, and a switch is made or not.
      if (!option && (decision.command !== null || decision.toChange !== null)) throw new Error("Pick one of the options: this card takes no other answer");
      const own = option ? null : note;
      if (!option && !own) throw new Error("Write your answer, or pick an option");
      // The card is the user's answer before anything runs: a second press, from another device or after a
      // failed message, finds it answered. A Go runs the card's command in the thread's bb terminal, which
      // the user sees in the side panel; a command that does not start puts the card back to waiting.
      const go = decision.command !== null && option?.label === GO_LABEL;
      // The user's own words that answered it: what they said to the chief, when the chief passes their answer on, else their note.
      const relayed = said.getStore()?.quote;
      const standIn = said.getStore()?.standIn;
      const old = await precedents.replacedWith({ answer: option, precedent: decision.precedent, by: standIn?.passesOn ? "user" : deciderOf(said), threadId, item: itemKey("question", id) });
      // The user's own answer to the lead can have taken the old one's place already: the pass-on is no newer decision than theirs.
      const replaces = standIn?.passesOn && old !== decision.precedent ? null : old;
      // A command the laptop is not ready for would fail in the terminal: the press is refused with the fix, and the card waits.
      const unready = go && decision.command !== null ? await deps.gateUnready(threadId, decision.command) : null;
      if (unready) throw new Error(`Go did not run: ${unready}, then press it again.`);
      if (go && decision.command !== null && decision.go) await stillOn(threadId, decision.go.target, decision.command);
      const key = `${threadId}:${id}`;
      if (pressing.has(key)) throw new Error("That question is already being answered");
      pressing.add(key);
      let written: Task;
      try {
        written = await answerDecision(threadId, id, { status: "answered", answeredBy: deciderOf(said), choice, note, quote: standIn ? null : (relayed ?? note), answeredAt: Date.now() }, "waiting");
        if (go && decision.command !== null) {
          const command = decision.command;
          // Only a command that never started puts the card back: one that started keeps its answer and terminal.
          let started: string | null = null;
          const terminal = await outward("go", command, async () => (started = await runGo(threadId, command, decision.text))).catch(async (cause: unknown) => {
            if (started) await answerDecision(threadId, id, { terminal: started });
            else await answerDecision(threadId, id, { status: "waiting", answeredBy: null, choice: null, note: null, answeredAt: null });
            throw cause;
          });
          written = await answerDecision(threadId, id, { terminal });
        }
      } finally {
        pressing.delete(key);
      }
      // A press on a switch card's first option makes the task a change task, unless it moved since the card was put.
      const switchSays = decision.toChange !== null && choice !== null ? await switchOnPress(threadId, decision.toChange, choice) : null;
      // One notice carries the answer and a Go's terminal, so the terminal reaches the turn the answer starts.
      const terminal = written.decisions.find((each) => each.id === id)?.terminal ?? null;
      // Followed before the notice, which can fail: the command runs, and its end is recorded all the same.
      if (terminal) outsidePress(() => watchGo(threadId, id, terminal));
      // Kept before the notice, which waits on bb: the page takes an answer back by its record.
      await remember(threadId, task, [
        {
          item: itemKey("question", id),
          kind: "question",
          question: decision.question,
          options: decision.options.map((each) => each.label),
          choice: option?.label ?? own ?? "",
          recommended: option ? choice === 0 : null,
          note: option ? note : null,
          replaces,
          reversible: decision.reversible,
        },
      ]);
      await notice(
        threadId,
        {
          title: `${standIn ? ANSWERED_BY[standIn.by] : relayed ? "Answered through the chief" : USER_ANSWERED}: ${decision.question}`,
          lines: [
            option ? `The answer: ${option.label}.` : `The answer, in the user's own words, with no option picked: ${own}`,
            ...(standIn ? [`Why: ${standIn.reason}`] : []),
            ...(note && option ? [`${standIn ? "The note" : relayed ? "The chief's note" : "The user's note"}: ${note}`] : []),
            ...(relayed ? [`The user said this to the chief: "${relayed}"`] : []),
            ...(terminal ? [`The user's Go runs the command in this thread's bb terminal ${code(terminal)}, which waits for the user's Enter after it ends. Do not run it, close it or type into it yourself.`] : []),
          ],
          ...(terminal
            ? { next: "Wait for nothing: the plugin tells you once the command ends, with its exit code. Until that notice comes, do not read the terminal or the system the command changes to learn the outcome. End your turn now, or go on with work that does not need it." }
            : switchSays
              ? { next: switchSays }
              : {}),
        },
        { mode: "steer-if-active" },
      );
      // The session may have rested between the answer's write and its notice: it works on the answer only from here.
      if (decision.command === null && decision.toChange === null) written = await updateTask(threadId, (latest) => heldFrom(latest, Date.now()));
      return written;
    },

    records_all: async () => (await records.all()).sort((a, b) => b.at - a.at),
  };

  const commands: Command[] = [
    {
      name: "records",
      usage: [["bb visor records [words]", "Print the decision record, or what matches the words"]],
      reads: true,
      thread: false,
      async run(words) {
        const query = words.join(" ");
        const found = query ? await records.search(query, (record) => !record.overruled, MOST_READ) : (await records.all()).sort((a, b) => b.at - a.at);
        return { exitCode: 0, stdout: JSON.stringify(found, null, 2) };
      },
    },
    {
      name: "looks",
      usage: [["bb visor looks", "Print each look at the earlier decisions, and the one it named, newest first"]],
      reads: true,
      thread: false,
      run: async () => ({ exitCode: 0, stdout: JSON.stringify(looks.all(), null, 1) }),
    },
    {
      name: "record-import",
      usage: [["bb visor record-import <json>", "Add decisions carried over from before bb (a JSON array)"]],
      reads: false,
      thread: false,
      async run([json]) {
        let raw: unknown;
        try {
          raw = JSON.parse(json ?? "");
        } catch {
          return { exitCode: 1, stderr: "Not JSON. Pass a JSON array of decisions." };
        }
        const parsed = z.array(importedRecordSchema).safeParse(raw);
        if (!parsed.success) return { exitCode: 1, stderr: parsed.error.message };
        const entries = [];
        for (const entry of parsed.data) {
          const at = typeof entry.at === "number" ? entry.at : Date.parse(entry.at);
          if (Number.isNaN(at)) return { exitCode: 1, stderr: `Not a time: ${String(entry.at)}` };
          entries.push({ ...entry, at });
        }
        // The same file brought in twice adds nothing the second time.
        const known = new Set((await records.all()).map((each) => `${each.at}|${each.question}`));
        const fresh = entries.filter((each) => !known.has(`${each.at}|${each.question}`));
        await records.add(fresh);
        return { exitCode: 0, stdout: `Added ${fresh.length} of ${entries.length}.` };
      },
    },
  ];

  return { records, precedents, remember, runningGoes, handlers, commands };
}
export type Decisions = ReturnType<typeof createDecisions>;
