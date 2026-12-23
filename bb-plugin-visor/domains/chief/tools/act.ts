// The chief's visor_chief_act: an act the user's typed words ask for and fix, run at once with no task, no session and no Go
// card. The acts domain checks the command and runs it; this checks that the words are the user's, to the chief.
import { z } from "zod";
import { refuse } from "../../../kernel/index.js";
import { MAX_READS, taskRefs } from "../../acts/index.js";
import { NOT_SAID, quoteSchema, type ChiefToolKit } from "./kit.js";

const FOLDER_RULE = "An absolute folder, on one line.";

export function registerAct(kit: ChiefToolKit): void {
  const { deps, notChief, saidByUser } = kit;
  const { bb } = deps;
  bb.agents.registerTool({
    name: "visor_chief_act",
    description:
      "Run an act the user's own typed words ask for, at once, with no task, no session and no Go card: assign a ticket, move it to a sprint or a status, add a label, post a comment they dictated. One act a call: call it again for each act their words name. The plugin checks that quote is theirs, that the real-system hook classes the command as an asked act (a merge, a deploy, a delete, IAM, a secret, Slack or a write to the plugin's record keeps its press: start a mechanic task for it), and that each value of the command comes from their quote, the task's tickets and pull requests, or what one of reads printed. It runs the command, runs readBack, and returns both: tell the user the command and what the read-back shows, in one line. An ask that leaves a value to judge or words to draft is a visor_chief_start mechanic or answer task.\n- task: the thread id of the task the act is about, whose tickets and pull requests count as named; null when none.\n- command: one plain command, each value written out: no operator, redirection, variable or substitution (but a leading GH_TOKEN=$(gh auth token --user <account>) for the right account).\n- folder: the absolute folder it runs in, on your thread's machine.\n- quote: the user's words that ask for the act, exactly as they wrote them to you.\n- reads: read commands whose output holds a value the words name only by meaning (\"me\": the account's id from acli jira auth status; \"the current sprint\": its id from acli jira board list-sprints --id <board> --state active). A sprint move runs the tool your standing context names for it, when it names one. Each must pass the real-system hook.\n- readBack: one read that shows the act took (the ticket's assignee or sprint, the card's list).",
    presentation: { label: { pending: "Running the user's act", completed: "Ran the user's act" } },
    parameters: z.object({
      task: z.string().regex(/^thr_[a-z0-9]+$/).nullable().default(null),
      command: z.string().trim().min(1),
      folder: z.string().regex(/^\/[^\n]*$/, FOLDER_RULE).describe(FOLDER_RULE),
      quote: quoteSchema,
      reads: z.array(z.string().trim().min(1)).max(MAX_READS).default([]),
      readBack: z.string().trim().min(1),
    }),
    async execute({ task, ...act }, { threadId }) {
      const denied = notChief(threadId);
      if (denied) return denied;
      if (!(await saidByUser(act.quote))) return refuse(NOT_SAID);
      const refs = taskRefs(task ? await deps.readTask(task) : null);
      const done = await deps.runAsked(threadId, act, refs);
      if ("refused" in done) return refuse(done.refused);
      return done.failed ? refuse(done.text) : done.text;
    },
  });
}
