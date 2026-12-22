// A task's pull request drafts: the session drafts one per repo that holds commits, in the repo's own
// template (visor_propose_pulls), and the user opens them or sends them back in the Land tab.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { itemKey, pullDraftSchema, taskSchema, TITLE_MAX, type KeptDraft, type Pull, type RpcInput, type Template } from "../../model/index.js";
import { refuse, short, waiting, WRITING_RULES } from "../../kernel/index.js";
import { decidable } from "../../read/asks.js";
import { fillRefusals, pullBody } from "./body.js";
import type { PullsDeps } from "./index.js";
import type { Live } from "./live.js";
import { mechanicRefusal } from "../../read/mechanic.js";
import { laterRefusal, undoneRefusal } from "../../read/withdraw.js";

export function createDrafts(bb: BbPluginApi, deps: PullsDeps, refreshPulls: Live["refreshPulls"]) {
  const { host, outward, tell, readTask, updateTask, requireTask, propose, remember, reposOf, loginFor, projectAt, ghFor, moveTickets, statusesToMoveTo } = deps;

  /** The task's open pulls as they stand, with each pull in `opened` that they lack added at the end. */
  const withOpened = (current: readonly Pull[], opened: readonly Pull[]): Pull[] => [
    ...current,
    ...opened.filter((pull) => !current.some((each) => each.url === pull.url)),
  ];

  /**
   * The draft's reviewers with the folder's own from the projects setting, each once in any case,
   * and never the folder's GitHub login: GitHub refuses a review request to the author.
   * The folder is the repo's main checkout's: a task's worktree can sit outside every listed folder.
   */
  async function reviewersOf(hostId: string, path: string, asked: readonly string[]): Promise<string[]> {
    const { checkout } = await host.call("repoRoot", { path }, { hostId });
    const author = (await loginFor(checkout)).toLowerCase();
    const reviewers = new Map<string, string>();
    for (const login of [...asked, ...((await projectAt(checkout))?.reviewers ?? [])]) {
      if (login.toLowerCase() !== author && !reviewers.has(login.toLowerCase())) reviewers.set(login.toLowerCase(), login);
    }
    return [...reviewers.values()];
  }

  bb.agents.registerTool({
    name: "visor_propose_pulls",
    description: `Draft the pull request of each repo the task changed, in the fixed structure of the Land tab. The user opens them there; you never push and never open one.\n\n${WRITING_RULES}\n- repo: the repo's folder name, as visor_show lists it.\n- title: at most ${TITLE_MAX} characters, lowercase after the prefix, no period at the end. With a ticket: "[KEY] type(scope): description", type being feat, fix, chore, docs, refactor, test or perf.\n- why: why the work is happening, for a reader who does not know the history.\n- changes: what changed for the user and why it matters. For a bug, the symptom, not the root cause. Only what the diff does.\n- risk: whether a revert undoes it, and who or what would notice a mistake. In doubt, a revert does not undo it.\n- qa: manual actions only, one action per line, verb first, a condition before its action. Empty when nothing is left to test by hand.\n- reviewers: the GitHub logins to ask for review, when the project's context names them for this work. Otherwise empty. The plugin adds the reviewers the projects setting names for the folder itself.
- sections: the body, in the repo's own pull request template (.github/, the repo's root or docs/, named pull_request_template.md in any case). One per section of the template, by its heading as it reads, in its order. The plugin keeps every heading, HTML comment, checklist item and rule, and puts the section where the template's placeholder stood. carries: the pane field the section carries (why, changes or qa), each in one section; the ticket links go with why. text: what the section says beyond that, from the diff and the ticket, in Markdown, one paragraph or list item per line, no heading of its own; it can run as long as the section needs. A section that does not apply says why. checked: the checklist items this change meets, as the template words them. Merge danger and the change outline follow the template's last section by themselves. A repo with no template takes no sections: its body takes the plugin's own shape, and the pane says so.`,
    presentation: { label: { pending: "Drafting the pull requests", completed: "Drafted the pull requests" } },
    parameters: z.object({ pulls: z.array(pullDraftSchema).min(1).max(6) }),
    async execute({ pulls }, { threadId }) {
      const mechanic = mechanicRefusal(await readTask(threadId));
      if (mechanic) return refuse(mechanic);
      const task = (await readTask(threadId)) ?? taskSchema.parse({});
      const stepped = laterRefusal(task, "land") ?? undoneRefusal(task);
      if (stepped) return refuse(stepped);
      // Only a project that lands by pull request drafts one: the projects setting says so, not the session.
      if (task.landing === "main") {
        return refuse("This project lands on main, as the visor plugin's projects setting names: no pull request is drafted. After an accepted Built report, a land card in the Build tab asks the user whether to land.");
      }
      if (task.landing !== "pull-request") {
        return refuse("This project names no landing in the visor plugin's projects setting, so nothing is drafted or landed. Tell the user to name \"pull-request\" or \"main\" for it.");
      }
      const { hostId, repos } = await reposOf(threadId, task);
      const problems: string[] = [];
      // Only a repo whose branch holds commits ahead of its base, as the plugin read them with the report, gets a pull request.
      const ahead = task.built?.ahead ?? null;
      if (ahead) {
        for (const draft of pulls) {
          if (!ahead.includes(draft.repo)) problems.push(`${draft.repo}: its branch holds no commit ahead of its base, so it gets no pull request.`);
        }
        for (const repo of ahead) {
          if (!pulls.some((draft) => draft.repo === repo)) problems.push(`${repo}: its branch holds commits ahead of its base, so it needs a draft.`);
        }
      }
      const templates = new Map<string, Template | null>();
      for (const draft of pulls) {
        const repo = repos.find((each) => each.name === draft.repo);
        if (!repo) {
          problems.push(`${draft.repo}: not a repo of this task (${repos.map((each) => each.name).join(", ")}).`);
        } else if (!(await host.call("remoteOf", { path: repo.path }, { hostId })).origin) {
          problems.push(`${draft.repo}: it has no origin remote, so a pull request has nowhere to open. Tell the user: its folder lands on main once they name landing "main" for it in the visor plugin's projects setting.`);
        } else {
          try {
            const template = await host.call("pullTemplate", { path: repo.path }, { hostId });
            templates.set(draft.repo, template);
            problems.push(...fillRefusals(draft, template));
          } catch (cause) {
            problems.push(`${draft.repo}: its pull request template could not be read: ${short(cause)}`);
          }
        }
        if (draft.title.endsWith(".")) problems.push(`${draft.repo}: the title ends with a period.`);
        const key = task.keys[0];
        if (key && !draft.title.startsWith(`[${key}] `)) {
          problems.push(`${draft.repo}: the title must start with "[${key}] ".`);
        }
        const rest = key ? draft.title.slice(key.length + 3) : draft.title;
        if (key && !/^(feat|fix|chore|docs|refactor|test|perf)(\([^)]+\))?!?: \S/.test(rest)) {
          problems.push(`${draft.repo}: after the key, the title reads "type(scope): description".`);
        }
      }
      // A refused draft comes back with every problem, not the first.
      if (problems.length > 0) return refuse(problems.join("\n"));
      const tickets = task.tickets.map((ticket) => ({ key: ticket.key, url: ticket.url }));
      const outline = task.built?.body.outline ?? null;
      const kept: KeptDraft[] = await Promise.all(pulls.map(async (draft) => {
        const template = templates.get(draft.repo) ?? null;
        const repo = repos.find((each) => each.name === draft.repo)!;
        return { ...draft, reviewers: await reviewersOf(hostId, repo.path, draft.reviewers), template: template?.path ?? null, body: pullBody(draft, template, tickets, outline) };
      }));
      const version = await propose(threadId, "pulls", (current, next) => ({
        ...current,
        pulls: { kind: "pulls", version: next, status: "waiting", body: { pulls: kept }, note: null },
      }));
      const bare = kept.filter((draft) => draft.template === null).map((draft) => draft.repo);
      const said = waiting(pulls.length === 1 ? "The pull request draft," : "The pull request drafts,", "Land", version);
      return bare.length === 0 ? said : `${bare.join(", ")} has no pull request template: its body takes the plugin's own shape, and the pane says so. ${said}`;
    },
  });

  const handlers = {
    pulls_decide: async ({ threadId, version, decision, note }: RpcInput<"pulls_decide">) => {
      const task = await requireTask(threadId);
      const pulls = decidable(task, "pulls", version, decision, note);
      if (decision === "send-back") {
        const sentBack = await updateTask(threadId, (latest) => ({ ...latest, pulls: { ...pulls, status: "sent-back", note } }));
        await remember(threadId, task, [
          {
            item: itemKey("pulls", version),
            kind: "pulls",
            question: `Pull request drafts v${version}: ${pulls.body.pulls.map((draft) => draft.title).join("; ")}`,
            choice: "Sent back",
            recommended: false,
            note,
          },
        ]);
        await tell(threadId, [
          `The pull request drafts (v${version}) are sent back.`,
          `Change: ${note ?? "see the conversation"}`,
          "Revise them and propose them again with visor_propose_pulls.",
        ]);
        return sentBack;
      }
      // Open each one in turn, keeping what is already open, so a failure
      // halfway is retried from where it stopped.
      const { hostId, repos } = await reposOf(threadId, task);
      let opened = task.opened;
      const found: string[] = [];
      for (const draft of pulls.body.pulls) {
        if (opened.some((pull) => pull.repo === draft.repo)) continue;
        const repo = repos.find((each) => each.name === draft.repo);
        if (!repo) throw new Error(`${draft.repo} is not a repo of this task`);
        if (draft.body === "") throw new Error(`The ${draft.repo} draft was made before bodies followed the repo's template: send it back to draft again`);
        const { url, number, adopted, differs } = await outward("openPull", threadId, async () => host.call(
          "openPull",
          {
            path: repo.path,
            title: draft.title,
            body: draft.body,
            base: draft.base,
            reviewers: draft.reviewers,
            login: await loginFor(repo.path),
            gh: await ghFor(repo.path),
          },
          { hostId, timeoutMs: 120_000 },
        ));
        opened = [
          ...opened,
          { repo: draft.repo, url, number, state: "open", checks: "none", review: "none", comments: [], blocked: false, base: draft.base, conflict: false, changesAsked: false, push: null, failedRun: null, outside: null, differs, mergeCommit: null, head: null, readAt: null },
        ];
        if (adopted) found.push(draft.repo);
        await updateTask(threadId, (latest) => ({ ...latest, opened: withOpened(latest.opened, opened) }));
      }
      const written = await updateTask(threadId, (latest) => ({
        ...latest,
        opened: withOpened(latest.opened, opened),
        pulls: { ...pulls, status: "approved", note },
      }));
      await remember(threadId, task, [
        {
          item: itemKey("pulls", version),
          kind: "pulls",
          question: `Pull request drafts v${version}: ${pulls.body.pulls.map((draft) => draft.title).join("; ")}`,
          choice: "Opened",
          recommended: true,
          note,
          reversible: false,
        },
      ]);
      const differing = opened.filter((pull) => pull.differs);
      await tell(threadId, [
        opened.length === 1 ? "The pull request is open:" : "The pull requests are open:",
        ...opened.map((pull) => `- ${pull.repo}: ${pull.url}${found.includes(pull.repo) ? " (already open on the branch: I kept it and pushed the branch's commits to it, and changed nothing else on it)" : ""}`),
        ...differing.map((pull) => `- ${pull.repo} differs from its draft on GitHub${pull.differs?.refused ? `; asking the reviewers failed: ${pull.differs.refused}` : ""}. The Land tab shows the difference, and the user updates it or keeps it.`),
        differing.length > 0 ? "Wait for the user's press on the difference." : "Nothing more to do until reviews or checks come back.",
      ]);
      // The pull requests are open: nothing about the tickets fails that act.
      const moved = await statusesToMoveTo(threadId).then((statuses) => moveTickets(threadId, written, statuses.opened)).catch((cause) => {
        bb.log.warn(`tickets not moved: ${String(cause)}`);
        return written;
      });
      return refreshPulls(threadId, moved).catch(() => moved);
    },
  };

  return { handlers };
}
