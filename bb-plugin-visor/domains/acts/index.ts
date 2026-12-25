// The acts domain: an act the user's typed words asked for runs at once, with no Go press and no card. The plugin checks
// three things, then runs the command on the thread's host, reads it back and logs both as outward acts:
// - the quote is the user's own words (said.ts),
// - the real-system hook classes the command asked: a one-way act (a merge, a deploy, a delete, a secret) keeps its press,
// - each value of the command comes from the quote, the task's own tickets and pull requests, or a read run first (trace.ts).
// visor_act is a session's way in, and the chief's visor_chief_act calls runAsked. The decisions domain owns presses; this owns none.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { code, refuse, userSaid, type Kernel } from "../../kernel/index.js";
import type { HostClient, Task } from "../../model/index.js";
import { PART_ACTS_NONE } from "../../read/split.js";
import { namesAct, shellWords, taskRefs, untraced, valuesOf } from "./trace.js";

const FOLDER_RULE = "An absolute folder, on one line.";
/** How much of what a command printed the answer keeps: enough for a ticket's fields or a pull request's state. */
const PRINTED_KEPT = 4_000;
/** The reads one act may run first: a sprint, an account and a status at most. */
export const MAX_READS = 4;
/** How much of a read-back the act log keeps on its one line: a ticket's assignee or a card's list. */
const LOGGED_KEPT = 300;
export const NOT_THE_USERS =
  "That quote is not in what the user typed in this thread, or in a thread whose message reached it. Quote their own words exactly. Your own words, another session's words and a notice are not theirs.";

type Class = { kind: "pass" | "asked" | "press" | "state"; what: string };
type Ran = { exitCode: number; stdout: string; stderr: string };

export interface ActsDeps {
  outward: Kernel["outward"];
  readTask(threadId: string): Promise<Task | null>;
  /** The real-system hook's class of a command, asked on the host of the thread's environment. */
  gateClass(threadId: string, command: string, folder: string): Promise<Class>;
  /** Run a command on the host of the thread's environment. */
  actRun(threadId: string, command: string, folder: string): Promise<Ran>;
}

/** An asked act: its command, its folder, the user's words that ask for it, the reads its values come from, and its read-back. */
export type AskedAct = { command: string; folder: string; quote: string; reads: readonly string[]; readBack: string };

/**
 * The hook's class and the act's run, each on the host of the thread's environment, where its folder and logins are;
 * `hook` is the real-system hook as the tools setting names it.
 */
export function onThreadHost(bb: BbPluginApi, host: HostClient, hook: () => Promise<string>): Pick<ActsDeps, "gateClass" | "actRun"> {
  const hostOf = async (threadId: string) => {
    const { environmentId } = await bb.sdk.threads.get({ threadId });
    if (!environmentId) throw new Error("The thread has no environment, so no host to run the act on.");
    return { hostId: (await bb.sdk.environments.get({ environmentId })).hostId };
  };
  return {
    gateClass: async (threadId, command, folder) => host.call("gateClass", { threadId, command, folder, hook: await hook() }, await hostOf(threadId)),
    actRun: async (threadId, command, folder) => host.call("actRun", { command, folder }, await hostOf(threadId)),
  };
}

const printed = (ran: Ran) => {
  const text = [ran.stdout.trim(), ran.stderr.trim()].filter(Boolean).join("\n");
  return text.length > PRINTED_KEPT ? `${text.slice(0, PRINTED_KEPT)}…` : text || "(nothing)";
};

export function createActs(bb: BbPluginApi, deps: ActsDeps) {
  /**
   * Run an act once every check passed, on the host of `threadId`'s environment, the quote already found as the user's.
   * refs are the tickets and pull requests of the task the act is about. A refusal names the way on: visor_go, the fix, the trace.
   */
  async function runAsked(threadId: string, act: AskedAct, refs: readonly string[]): Promise<{ text: string; failed: boolean } | { refused: string }> {
    const split = shellWords(act.command);
    if ("refused" in split) return { refused: `The command holds ${split.refused}. Give one command with each value written out.` };
    if (!namesAct(split.words, act.quote)) {
      return { refused: "The user's words do not name this act: no value of it, and no word of its verb, its tool or its options, stands in their quote. Quote the words that ask for it, or ask with visor_go." };
    }
    const held = await deps.gateClass(threadId, act.command, act.folder);
    if (held.kind === "pass") return { refused: "The real-system hook passes this command, so it needs no asked act: run it yourself." };
    if (held.kind === "state") return { refused: `This command cannot work yet: ${held.what}. Run the fix first.` };
    if (held.kind === "press") return { refused: `This is a one-way act (${held.what}), which keeps the user's press whatever their words say: ask it with visor_go.` };
    for (const read of [...act.reads, act.readBack]) {
      const kind = (await deps.gateClass(threadId, read, act.folder)).kind;
      if (kind !== "pass") return { refused: `${code(read)} is no read: the real-system hook classes it ${kind}. A read and a read-back only read.` };
    }
    const outputs: string[] = [];
    for (const read of act.reads) {
      const ran = await deps.actRun(threadId, read, act.folder);
      if (ran.exitCode !== 0) return { refused: `The read ${code(read)} failed with exit ${ran.exitCode}: ${printed(ran)}` };
      outputs.push(ran.stdout);
    }
    const missing = untraced(valuesOf(split.words), { quote: act.quote, refs, reads: outputs });
    if (missing.length) {
      return {
        refused: `The user's words do not fix ${missing.map((each) => JSON.stringify(each)).join(", ")}: no value comes from their quote, the task's tickets or pull requests, or a read. Add the read that prints it, or ask with visor_go, where the user sees the value on the card.`,
      };
    }
    let ran: Ran = { exitCode: 1, stdout: "", stderr: "" };
    try {
      await deps.outward("asked act", act.command, async () => {
        ran = await deps.actRun(threadId, act.command, act.folder);
        if (ran.exitCode !== 0) throw new Error(`exit ${ran.exitCode}`);
      });
    } catch {
      return { failed: true, text: `The act failed with exit ${ran.exitCode}. It printed:\n${printed(ran)}\nNothing read it back. Tell the user the cause. Do not run it again yourself.` };
    }
    const back = await deps.actRun(threadId, act.readBack, act.folder);
    // The log keeps what the read-back printed beside its command: the act's record, read with bb visor acts.
    await deps.outward("asked act read-back", `${act.readBack} (exit ${back.exitCode}): ${printed(back).replace(/\s+/g, " ").slice(0, LOGGED_KEPT)}`, async () => undefined);
    return {
      failed: back.exitCode !== 0,
      text: [
        `The act ran with no press: ${code(act.command)}, exit 0.`,
        `It printed:\n${printed(ran)}`,
        back.exitCode === 0 ? `The read-back ${code(act.readBack)} printed:\n${printed(back)}` : `The read-back ${code(act.readBack)} failed with exit ${back.exitCode}: ${printed(back)}`,
        "Check the read-back shows what the user asked, and tell them in one line, with the command and what the read-back shows.",
      ].join("\n\n"),
    };
  }

  bb.agents.registerTool({
    name: "visor_act",
    description:
      "Run an act the user's own typed words ask for, with no Go card: a ticket assign, a sprint or status move, a comment they dictated, a label. The plugin checks that the quote is theirs, that the real-system hook classes the command as an asked act (a merge, a deploy, a delete, IAM, a secret, Slack or a write to the plugin's record keeps its visor_go press), and that each value of the command comes from their quote, this task's tickets or pull requests, or what one of reads printed. It then runs the command, runs readBack, and returns both. An act you start on your own, or one whose value you work out, goes through visor_go.\n- command: one plain command, each value written out: no operator, redirection, variable or substitution (but a leading GH_TOKEN=$(gh auth token --user <account>) for the right account).\n- folder: the absolute folder it runs in.\n- quote: the user's own words that ask for the act, exactly as they typed them in this thread or the chief passed them on.\n- reads: read commands whose output holds a value the words name only by meaning (\"me\": the account's id; \"the current sprint\": its id). Each must pass the real-system hook.\n- readBack: one read that shows the act took (the ticket's assignee, the card's list).",
    presentation: { label: { pending: "Running the user's act", completed: "Ran the user's act" } },
    parameters: z.object({
      command: z.string().trim().min(1),
      folder: z.string().regex(/^\/[^\n]*$/, FOLDER_RULE).describe(FOLDER_RULE),
      quote: z.string().trim().min(1),
      reads: z.array(z.string().trim().min(1)).max(MAX_READS).default([]),
      readBack: z.string().trim().min(1),
    }),
    async execute(act, { threadId }) {
      // The lead runs the user's act once: words it passed on to its parts would run it in each.
      if ((await deps.readTask(threadId))?.part) return refuse(PART_ACTS_NONE);
      if (!(await userSaid(bb, threadId, act.quote))) return refuse(NOT_THE_USERS);
      const done = await runAsked(threadId, act, taskRefs(await deps.readTask(threadId)));
      if ("refused" in done) return refuse(done.refused);
      return done.failed ? refuse(done.text) : done.text;
    },
  });

  return { runAsked };
}

export type Acts = ReturnType<typeof createActs>;
export { taskRefs } from "./trace.js";
