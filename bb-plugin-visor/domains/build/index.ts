// The build domain: what a change task hands over and what an answer task answers. The plugin runs each
// project's check before a Built report reaches anyone (startChecks, then settle in the background), and carries out the user's Accept or send-back on the Evaluate and Answer sheets.
import { decidedBuilt } from "../../read/changed.js";
import { z } from "zod";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { answerSchema, BUILD_IT, BUILD_THIS, builtSchema, landsOn, line, MAX_APPROACH, MAX_DONE_LINES, MAX_RESULT, mediaFiles, type AnswerArtifact, type LandTitleRule, NoCheck, noCheckSaid, runsNoCheck, CHECK_HOST_MARGIN_MS, CHECK_WAIT_SLICE_MS, CheckingState, checkingSchema, CheckJobState, count, itemKey, shortCommit, taskSchema, type Answer, type Built, type CheckedRepo, type Checking, type HostClient, type Ran, type RpcInput, type Task } from "../../model/index.js";
import { code, deciderOf, messageOf, parseJson, refuse, waiting, WRITING_RULES, type Command, type Kernel } from "../../kernel/index.js";
import { builtWaits, decidable } from "../../read/asks.js";
import { writeAgain } from "../../read/withdraw.js";
import { laterRefusal } from "../../read/withdraw.js";
import { doneLines, provenLines } from "../../read/interview.js";
import { draftMessage, hasLanded, nothingToLand, progressOf } from "../../read/move.js";
import { chaptersRefusal, FILES_IN_VIEW, SMALL_EDIT_LINES } from "../../read/chapters.js";
import { derivedBuilt } from "../../read/derive.js";
import { builtProblems, DIAGRAM_FLOOR, doneWhenRefusal, realLeftOf, refusalOf } from "../../read/plan.js";
import { undesignedRefusal } from "../../read/design.js";
import { leadRefusal, takeBranch } from "../../read/split.js";
import { needsLastPass, reviewAgents } from "../../read/tier.js";
import { PLAIN_MAX, PLAIN_RULE } from "../../read/plain.js";
import { unproposedDraft } from "../../read/proposed.js";
import type { Decisions } from "../decisions/index.js";
import type { Repos } from "../repos/index.js";
import { frozenRefusal, type Settings } from "../settings/index.js";
import type { KeepPictures, Tasks } from "../tasks/index.js";
import { mechanicRefusal } from "../../read/mechanic.js";
import { builtOnPress } from "../tasks/index.js";
import { landTitleBreaks, squashTitleOf, titlesBreak, untitledOf, untitledWords } from "../../read/title.js";
import type { TaskStart, WhereTaskRuns } from "../sessions/index.js";

/** A report as a session gives it: How it flows is flow, and the Mermaid source a stored report may hold is no longer given. */
/**
 * A line the user reads on the task page, its limit stated where the session reads the field: the handler refuses a
 * longer one (plainRefusal), as a text field caps no length in its schema (caps.test.ts).
 */
const plainLine = line.describe(PLAIN_RULE);
const doneWhenLine = builtSchema.shape.doneWhen.unwrap().element;

/** The most drafts one report names: a reply in each of a few conversations, well above the one a task usually sends. */
const MAX_DRAFTS = 4;
/** The drafts a report holds, which it names so the plugin can check each was proposed (read/proposed.ts). */
const draftsSchema = z
  .array(z.string().trim().min(1))
  .max(MAX_DRAFTS)
  .default([])
  .describe("Each draft message to a colleague (a Slack DM or a thread reply, in any language) this report holds, word for word as you proposed it with visor_propose_message, or as the user sent it; [] when it holds none.");

export const reportedAnswerSchema = answerSchema.safeExtend({ drafts: draftsSchema });

export const reportedBuiltSchema = builtSchema.omit({ diagram: true }).extend({
  drafts: draftsSchema,
  outcome: plainLine,
  approach: z.array(plainLine).max(MAX_APPROACH).default([]).describe(`1 to ${MAX_APPROACH} lines, each one short plain sentence of at most ${PLAIN_MAX} characters.`),
  doneWhen: z.array(doneWhenLine.extend({ proof: plainLine })).max(MAX_DONE_LINES).default([]),
  // Not done is the plugin's: the real-system changes the plan left with no step. A session's own lines are refused, never dropped.
  notDone: z
    .array(z.string())
    .max(0, { error: "Not done is the plugin's: it lists the real-system changes no step made. Put what you did not see work in unverified, work for later in followUps, and a departure from the plan in drifts." })
    .optional(),
});

export interface BuildDeps {
  host: HostClient;
  keepPictures: KeepPictures;
  /** Why a swarm's part is not merged as it stands, or null: a file it changed that is not its own (the swarm domain). */
  outsideOf(threadId: string, task: Task): Promise<string | null>;
  said: Kernel["said"];
  tell: Kernel["tell"];
  notice: Kernel["notice"];
  openThreads: Tasks["openThreads"];
  readTask: Tasks["readTask"];
  updateTask: Tasks["updateTask"];
  requireTask: Tasks["requireTask"];
  propose: Tasks["propose"];
  closeTask: Tasks["closeTask"];
  switchToChange: Tasks["switchToChange"];
  remember: Decisions["remember"];
  reposOf: Repos["reposOf"];
  aheadOf: Repos["aheadOf"];
  changedFiles: Repos["changedFiles"];
  projectAt: Settings["projectAt"];
  /** Start a task under the chief, and answer its thread (the sessions domain). */
  startTask(start: TaskStart): Promise<string>;
  /** Where a task starts in a project, or why it cannot (the sessions domain). */
  whereTaskRuns: WhereTaskRuns;
}

/** The user accepted what was built. startsTurn is false when the Accept tells the session nothing, so no turn of it follows. */
export interface Accepted {
  threadId: string;
  task: Task;
  startsTurn: boolean;
}

const lastLine = (output: string): string => output.trimEnd().split("\n").at(-1)!.trim();

/** What visor_report_built answers once it took a report: its check runs in the background, on the commits it names. */
export const checkTaken = (commits: CheckedRepo[], unread: string | null = null) =>
  `The plugin took your report and runs the project check on ${commits.map((each) => (runsNoCheck(each.command) ? `${each.repo} (no check)` : `${each.repo} ${shortCommit(each.commit)}`)).join(", ")}. It records the report once the check passes, and sends you its outcome either way.${unread ? ` Its chapters are not checked, as the change could not be read: ${unread}. Say so in your final response.` : ""} Change no file, and end your turn.`;
/** How much of a check's output a refusal quotes: its end, where a runner prints what failed. */
const CHECK_OUTPUT_SHOWN = 1500;
/** How long the plugin pauses before it reads a check again after a host call failed, as a host worker that restarts. */
const RETRY_PAUSE_MS = 5_000;
/** A report's outcome: the session's answer, whether it is a refusal, and whether a later report replaced it, which asks nothing of the session. */
type Outcome = { text: string; refused: boolean; replaced?: boolean; ran?: Ran[] };

export function createBuild(bb: BbPluginApi, deps: BuildDeps) {
  const { host, keepPictures, said, tell, notice, openThreads, readTask, updateTask, requireTask, propose, closeTask, switchToChange, remember, reposOf, aheadOf, changedFiles, projectAt, startTask, whereTaskRuns } = deps;
  const acceptedHandlers: ((accepted: Accepted) => void)[] = [];
  /** The answer tasks a Build this press starts a change task for now: a second press starts none. */
  const building = new Set<string>();

  const CHECK_TIMEOUT_MS = 20 * 60_000;
  /**
   * Each repo of a task with its main checkout and the checks the projects
   * setting names for that checkout, or why one cannot be known: check, the
   * whole check the landing runs, and quick, the part a change reaches, which
   * the Built report runs (check when the project names no quickCheck). The checkout
   * is git's, never the thread's bb project folder, so a task that works in
   * another repo than its bb project runs that repo's check. A repo whose project names no check
   * cannot hand work over until its session picks one and sets it: "none" is
   * said on purpose, never assumed.
   */
  async function repoChecks(threadId: string, task: Task) {
    const { hostId, repos } = await reposOf(threadId, task);
    const found: { name: string; path: string; checkout: string; check: string; quick: string; land: string | null; crunch: boolean; timeoutMs: number; landTitle: { rule: LandTitleRule; prefix: string } | null; squashes: boolean }[] = [];
    for (const repo of repos) {
      const { checkout } = await host.call("repoRoot", { path: repo.path }, { hostId });
      const project = await projectAt(checkout);
      const check = project?.check;
      if (!project || !check) {
        return {
          hostId,
          repos: found,
          refusal: `The project of ${repo.name} (${checkout}) names no check in the visor plugin's projects setting. Its check is yours to pick, never the user's to name: do not ask them. Read the repo (its WORKFLOW.md or README, its package.json scripts, its Makefile) and pick the command that typechecks, lints and tests it, or "none" when it has none. Set it as "check" on the entry for ${checkout} in this laptop's settings profile, as visor's settings/README.md says, read the setting back, say in one line which check you picked, and report again.`,
        };
      }
      const timeoutMs = project.timeoutMinutes ? project.timeoutMinutes * 60_000 : CHECK_TIMEOUT_MS;
      // Crunch mode runs no check, at hand-over or landing: main's own check catches what slips.
      const crunch = project.crunch === true;
      const checks = crunch ? { check: NoCheck.crunch, quick: NoCheck.crunch } : { check, quick: project.quickCheck ?? check };
      const prefix = project.tracker?.kind === "trello" ? project.tracker.prefix : undefined;
      // A part's commits land as they are: the swarm's lead gives the one title main gets.
      const landTitle = !task.part && project.landing === "main" && project.landTitle && prefix ? { rule: project.landTitle, prefix } : null;
      // A project with a landTitle rule has a land command that squashes by itself: on any other, the plugin does.
      const squashes = !task.part && project.landing === "main" && !project.landTitle;
      found.push({ name: repo.name, path: repo.path, checkout, ...checks, land: project.land ?? null, crunch, timeoutMs, landTitle, squashes });
    }
    return { hostId, repos: found, refusal: null };
  }

  /**
   * Why a report's chapters do not tell its change, or null; `unread` says why they could not be checked. The read of the
   * change fetches each repo's base, so it fails with no network: the report then goes on, as its page draws the files by
   * folder where no chapter names one, and the answer to the session says that nothing checked them.
   */
  const untoldOf = (threadId: string, task: Task | null, built: Built): Promise<{ refusal: string | null; unread: string | null }> =>
    changedFiles(threadId).then(
      (files) => ({ refusal: chaptersRefusal(built.chapters, files, task?.repos.map((repo) => repo.name) ?? []), unread: null }),
      (cause: unknown) => ({ refusal: null, unread: messageOf(cause) }),
    );

  /** Why a lead's worktrees do not hold the whole swarm, or null: each repo takes the swarm's branch before the report. */
  async function notTaken(threadId: string, task: Task): Promise<string | null> {
    if (!task.swarm) return null;
    const { hostId, repos } = await reposOf(threadId, task);
    for (const repo of repos) {
      const { commits } = await host.call("neverHeld", { worktree: repo.path, branch: task.swarm.branch }, { hostId });
      if (commits > 0) return `Your worktree of ${repo.name} never held ${count(commits, "commit")} of its parts. ${takeBranch(task.swarm, task.repos)}`;
    }
    return null;
  }

  /**
   * Start the quick check each repo of the task names, on its last commit, as a host job that outlives this call:
   * the landing runs the whole check. A swarm's lead runs the whole one here, once its parts are in: the landing runs it
   * again, on the one commit it makes of them.
   * Files not committed refuse the report at once: the check would judge files the commit does not hold.
   */
  async function startChecks(threadId: string, task: Task): Promise<{ hostId: string; commits: CheckedRepo[]; refusal: string | null }> {
    const { hostId, repos, refusal } = await repoChecks(threadId, task);
    if (refusal) return { hostId, commits: [], refusal };
    const commits: CheckedRepo[] = [];
    for (const repo of repos) {
      const command = task.swarm ? repo.check : repo.quick;
      const entry = { repo: repo.name, path: repo.path, command, timeoutMs: repo.timeoutMs, base: task.part?.branch ?? null, swarm: task.swarm !== null };
      if (runsNoCheck(command)) {
        commits.push({ ...entry, commit: "" });
        continue;
      }
      const started = await host.call("checkStart", { path: repo.path, command, timeoutMs: repo.timeoutMs, base: entry.base, swarm: entry.swarm }, { hostId, timeoutMs: CHECK_HOST_MARGIN_MS });
      if (started.files > 0) {
        return { hostId, commits, refusal: `${started.files} files in ${repo.name} are not committed, so its check would judge files the commit does not hold. Commit them, then report again.` };
      }
      commits.push({ ...entry, commit: started.commit });
    }
    return { hostId, commits, refusal: null };
  }

  /**
   * Wait for each repo's check job to end, and read what it ran. A job the host lost starts again on its commit,
   * and a host call that fails is read again after a pause, until the check's timeout: a host worker that
   * restarts never refuses a report. Null once `stillWanted` no longer holds: a later report replaced this one.
   */
  async function waitChecks(hostId: string, commits: CheckedRepo[], stillWanted: () => Promise<boolean>, lineIs: (line: string | null) => Promise<void> = async () => {}): Promise<{ ran: Ran[]; refusal: string | null } | null> {
    const ran: Ran[] = [];
    for (const repo of commits) {
      if (runsNoCheck(repo.command)) {
        ran.push({ repo: repo.repo, command: repo.command, commit: "", exit: null, output: `${noCheckSaid(repo.command)}, on purpose.`, at: Date.now() });
        continue;
      }
      const deadline = Date.now() + repo.timeoutMs + CHECK_HOST_MARGIN_MS;
      let job: Awaited<ReturnType<typeof readJob>> | null = null;
      let restartedOnce = false;
      while (!job || job.state === CheckJobState.running) {
        if (!(await stillWanted())) return null;
        job = await readJob(hostId, repo).catch(async (cause) => {
          if (Date.now() > deadline) throw cause;
          await new Promise((resolve) => setTimeout(resolve, RETRY_PAUSE_MS));
          return null;
        });
        if (job?.state === CheckJobState.running) await lineIs(job.line);
        if (job?.state === CheckJobState.lost) {
          // A job ends with no exit when the host or the machine went down under it: it runs once more, never in a loop.
          if (restartedOnce) {
            return { ran, refusal: `The check of ${repo.repo} on ${shortCommit(repo.commit)} ended twice with no exit, so the plugin runs it no more. What it printed last:\n${job.output.slice(-CHECK_OUTPUT_SHOWN)}\nRun it yourself to see why, fix it, commit, and report again.` };
          }
          restartedOnce = true;
          const restarted = await host.call("checkStart", { path: repo.path, command: repo.command, timeoutMs: repo.timeoutMs, base: repo.base, swarm: repo.swarm }, { hostId, timeoutMs: CHECK_HOST_MARGIN_MS });
          if (restarted.commit !== repo.commit || restarted.files > 0) {
            return { ran, refusal: `The check of ${repo.repo} on ${shortCommit(repo.commit)} ended with no exit, and the worktree no longer holds that commit as it was. Commit, and report again.` };
          }
          job = restarted.job;
        }
      }
      ran.push({ repo: repo.repo, command: repo.command, commit: repo.commit, exit: job.exit, output: job.output, at: Date.now() });
      if (job.exit !== 0) {
        return {
          ran,
          refusal: `The check of ${repo.repo} failed (${job.exit === null ? "stopped" : `exit ${job.exit}`}) on ${shortCommit(repo.commit)}: ${repo.command}\nIts output ends:\n${job.output.slice(-CHECK_OUTPUT_SHOWN)}\nFix it, commit, and report again.`,
        };
      }
    }
    return { ran, refusal: null };
  }

  const readJob = (hostId: string, repo: CheckedRepo) =>
    host.call("checkWait", { path: repo.path, commit: repo.commit, waitMs: CHECK_WAIT_SLICE_MS }, { hostId, timeoutMs: CHECK_WAIT_SLICE_MS + CHECK_HOST_MARGIN_MS });

  async function proposeBuilt(threadId: string, built: Built, ran: Ran[], ahead: string[], proceeds: boolean): Promise<number> {
    await keepPictures(threadId, mediaFiles(built.media));
    return propose(threadId, "built", (task, version) => ({
      ...task,
      // A new report is a new landing: the last one's state and tries belong to the report it landed.
      land: null,
      reopened: null,
      built: {
        kind: "built",
        version,
        status: proceeds ? ("approved" as const) : ("waiting" as const),
        by: proceeds ? ("plugin" as const) : ("user" as const),
        body: built,
        ran,
        ahead,
        after: task.steps.filter((step) => step.afterLanding).map((step) => step.title),
        before: decidedBuilt(task.built),
        note: null,
      },
    }));
  }
  bb.agents.registerTool({
    name: "visor_report_built",
    description: `Hand what was built to the user to try, in the fixed structure of the Evaluate stage, once every step is done. The user accepts it or sends it back there, when it lands on main or departs from the plan; otherwise it proceeds to the pull request drafts.\n\n${WRITING_RULES}\n- outcome: the title of the page: what was found or built, with its main figure when it has one, in about 100 characters. Never the ask again, and never that a requirement is met.\n- result: what came out of the work, the first thing the page draws, in 1 to ${MAX_RESULT} rows, the one that matters most first: what names the thing in a few words, now is what it is, does or shows now, and was is what it was before, null when nothing stood there. An answer gives what to do or what was found, and its figures before and after. A screen gives what it shows now, and code what it does now. Give the values themselves, never that they were found or written somewhere.\n- document: the document that is the work's result (an answer, a draft, a study), a Markdown file saved under $BB_THREAD_STORAGE and named by its path inside it. The page draws it whole in a fold, and result still says what it found. Null when the work leaves none.\n- outcome and result say you for the person who reads them, never the user: name anyone else (a manager, a visitor).\n- At every tier, structure holds a C4 view that marks the parts the work added, changed or removed; a changed component at the component level also gives outline, and a link between two changed elements also gives flow, or the report is refused: ${DIAGRAM_FLOOR} A plan that drew none still gets these views here.\n- Every diagram the plan drew, as built: one you leave out is taken from the plan as it was, so give each that departs from the plan, and list that part as a drift or an internal choice too.\n- flow: How it flows, the plan's flow as built, its participants the ids of this report's C4 elements and outline units. The plugin adds a message, from the same part to the same part, for each C4 link and each call between units of two domains this report marks added or changed that the flow lacks.\n- states: the plan's state diagrams as built, each state one of the field's values in this report's er.\n- rules: the plan's rules as built, every planned case kept with its outcome as built; a case whose outcome departs from the plan is also a drift.\n- structure: Where it changes, the plan's C4 diagrams as built, one per level the plan drew, or the C4 view of the parts the work changed when the plan drew none: a change inside one app or module at the component level, with the changed component and its neighbours.\n- outline: Code it changes, the plan's code outline as built, in the same shape. Give one when the work added, removed or rewired code units, even when the plan had none.\n- er: Data it changes, the plan's ER diagram as built, when the plan changed stored data. Otherwise null.\n- approach: how the work did it, in 1 to 3 plain lines: the mechanism and the main moves, as the user reads them beside the diff.\n- chapters: the change told in the order the user reads it, the core first, once it has more than ${FILES_IN_VIEW} files beside its tests and small edits: each with a title that says what its files do for the user, why in one plain sentence, and files, the files or folders it holds from the repo's root (a linked repo's with the repo's name first). Each file stands in one chapter. The page puts tests and edits of ${SMALL_EDIT_LINES} lines or fewer apart by itself, and what no chapter names last: do not list them. Leave it out on a smaller change and in a swarm, whose parts are its chapters.\n- doneWhen: every done-when line of the agreed intent, by number, once (with no agreed lines, the task's intent is line 1): met or not, proof saying in one plain line what was shown, and the evidence it rests on. outcome, each proof and each approach line hold no commit id, path, test total or runner flag, and one sentence each: those go in the evidence's command and output. A met line needs one of these: run, the real thing run on the laptop (the app, the server, the script, the job, a request to it, a read of what it wrote), with its command and output; seen, a picture or recording in media; cannot, why it cannot run locally, never only that it needs the user at the Mac (1Password, Touch ID, sudo, a password): propose that run as a visor_go card, and give its run once pressed. A test, its command and output, may stand beside them and never alone: specs pass while the real path fails. The user reads this list against their own words to accept.\n- drifts: each departure from the plan or the ticket that changes what someone sees or does, adds or drops scope against the agreed intent, or breaks a written rule (STANDARDS.md, an ADR, a CLAUDE.md), each with why: each drift verification-skeptic returned, copied and not fixed, and any other you know. The user reads them, and the chief judges them under Automatic. Hide none.\n- internals: every other choice the work made that the plan did not fix (where a file goes, which mechanism, how a test reads, a number), each with why: each internal choice verification-skeptic returned, and any other you know. The user reads them folded.\n- tryIt: what the user does to see it work, one action per line, in order. Leave it out when nothing can be run or seen: the diff under For reference shows the change. Never a file path the user cannot open.\n- visible: true when the change shows on a screen.\n- checks: only what you ran beyond the project's own check, which the plugin runs and shows itself: the command, whether it passed, what its output showed. Leave it out when there is none.\n- media: the screenshots and screen recordings you took of the change working, saved under $BB_THREAD_STORAGE and named by their path inside it (proof/expiry-date.png). A visible change needs at least one, and one at least with before, the same view captured on the base branch, or marked new when the view did not exist before, and one at least marked real: captured with a real record, never only seeds or sample data: on the running app, or for the visor plugin's panes, the task's own record drawn by bin/ui-gallery --fast --seeds <file>, the file outside the repo holding {"seeds":{"<name>":{"project":"<project>","title":"<title>","task":<the output of bb visor show <thread id>>}},"records":[]}. Take them yourself; never ask the user to. Short recordings as .gif play on the sheet.\n- unverified: what you did not see work beyond the done-when lines, such as a check on a phone you did not run. A judge reads it before Accept: the chief under Automatic, otherwise the user.\n- followUps: work for later that the agreed intent does not ask for: a known limit, an old fault you found, a cosmetic leftover. Never something the intent asks for: build that, or name it as a drift. The steps marked afterLanding show by themselves: do not list them.\n- Not done is the plugin's: it lists each real-system change the plan proposes in no step, which only the user accepts.\n- drafts: each draft message to a colleague the report holds, word for word as proposed with visor_propose_message after draft-copy; [] when it holds none. A draft not proposed refuses the report.\n- landTitle: on a project that lands on main, the title of the one commit main gets from this task in its own repo, whatever small commits the branch holds. Write it in the style of that repo's own git log, in one line. It says what the change does, never lists the small commits, and never names a private thing the change removes. Where the project's landTitle rule asks for one, it reads "[<card key>] <type>(<scope>): <description>", the description lowercase, saying what changed for the people who use it. Leave it out when the repo holds no commit, on a project that lands by pull request, and on a swarm's part.\n- landTitles: the same for each linked repo that holds commits and lands on main: its name and its title, in that repo's own style.\n- reviewedBy: the review agents you ran on the diff, in parallel, each briefed with the plan's steps and checks and the command to read the diff, and nothing of your reasoning; each with its verdict, after you fixed what it found. Every tier needs verification-skeptic, which also returns the drifts and the internal choices; a change above quick that shows on a screen or is in a work project adds correctness-critic, which also checks the design system; medium needs verification-skeptic and correctness-critic; heavy adds security-reviewer, and a last pass: one new correctness-critic on the whole diff once every fix is committed, listed as a further entry with finished true. A task whose every repo is in crunch mode needs none.\n\nThe plugin takes the report at once and runs each project's check on your last commit in the background; it records the report once the check passes, and sends you the outcome. Files not committed refuse it at once; a failing check refuses it in that message.`,
    presentation: { label: { pending: "Reporting what was built", completed: "Reported what was built" } },
    parameters: reportedBuiltSchema,
    async execute({ drafts, ...reported }, { threadId }) {
      const mechanic = mechanicRefusal(await readTask(threadId));
      if (mechanic) return refuse(mechanic);
      const task = await readTask(threadId);
      const stepped = task && laterRefusal(task, "evaluate");
      if (stepped) return refuse(stepped);
      const unproposed = task && unproposedDraft(task, drafts);
      if (unproposed) return refuse(unproposed);
      // A diagram the report leaves out is the plan's as built, and what the report's own diagrams say is filled in.
      // A real-system change the plan proposes in no step is not done: it keeps the report from the chief (read/asks.ts).
      const built = derivedBuilt(task?.plan?.body ?? null, { ...reported, diagram: null, notDone: realLeftOf(task?.plan?.body.realSystems ?? []) });
      if (task?.kind === "answer") return refuse("This is an answer task: it builds nothing. Report the answer with visor_report_answer.");
      const half = task && (leadRefusal(task) ?? (await notTaken(threadId, task)));
      if (half) return refuse(half);
      const left = progressOf(task?.steps ?? [], task ? hasLanded(task) : false).next;
      if (left && left.step.owner === "claude") {
        return refuse(`Step ${left.number} is not done: ${left.step.title}. Finish it first.`);
      }
      // A swarm's split is its chapters, and its lead reads a part by the files the split gives it.
      const told = task?.swarm || task?.part ? null : await untoldOf(threadId, task, built);
      // Every check of the report's shape runs before any refuses, so a refused report names all its problems at once.
      const unanswered = refusalOf([...builtProblems(built, provenLines(task), task?.plan?.body ?? null), undesignedRefusal(task?.plan?.body ?? null, built, { threadId, level: task?.tier?.level ?? "medium", task }), told?.refusal ?? null]);
      if (unanswered) return refuse(unanswered);
      const files = [...(built.document ? [built.document] : []), ...mediaFiles(built.media)];
      if (files.length > 0) {
        const storage = await bb.sdk.threads.storageLocation({ threadId });
        const { missing } = await host.call(
          "missingFiles",
          { root: storage.storageRootPath, files },
          { hostId: storage.hostId },
        );
        if (missing.length > 0) {
          return refuse(
            `Not found, or empty, in ${storage.storageRootPath}: ${missing.join(", ")}. Save each file there first.`,
          );
        }
      }
      // A part holds the commits of the parts it needs: landed first, it would carry work no one accepted.
      const unlanded: string[] = [];
      for (const need of task?.part?.needs ?? []) {
        const needed = need.thread && (await readTask(need.thread));
        if (!needed || !hasLanded(needed)) unlanded.push(`${need.part} (${need.thread ?? "not started yet"})`);
      }
      if (unlanded.length > 0) {
        return refuse(`Your work rests on ${unlanded.join(" and ")}, not landed on ${task!.part!.branch} yet: your landing would carry commits no one accepted. Tie a visor_wait on each until it lands and end your turn. Then rebase on ${task!.part!.branch}, check that git log ${task!.part!.branch}..HEAD holds your own commits alone, and report again. If one closed without landing, say so in your final response: the lead of your swarm starts it again.`);
      }
      // The review runs in this session, by agents that did not write the change: the tier names which, and a screen or a work project adds correctness-critic.
      // A task whose every repo is in crunch mode needs none, on the user's word.
      const level = task?.tier?.level ?? "medium";
      const work = task?.work ?? null;
      const inProject = work === null ? ", in a project whose setting could not be read" : work ? ", in a work project" : "";
      const { repos } = await repoChecks(threadId, task ?? taskSchema.parse({}));
      const crunch = repos.length > 0 && repos.every((repo) => repo.crunch);
      const broken = repos.map((repo) => repo.landTitle && landTitleBreaks(squashTitleOf(repo.name, repos, built), repo.landTitle.rule, task?.keys ?? [], repo.landTitle.prefix)).find((reason) => reason !== null);
      const unfit = titlesBreak(repos, built) ?? broken;
      if (unfit) return refuse(unfit);
      const untitled = untitledOf(repos, built);
      if (task && untitled.length > 0) {
        const ahead = await aheadOf(threadId, task);
        const missing = untitled.filter((name) => ahead.includes(name));
        if (missing.length > 0) return refuse(untitledWords(missing, repos));
      }
      const needed = (crunch ? [] : reviewAgents(level, { visible: built.visible, work, part: Boolean(task?.part) })).filter((agent) => !built.reviewedBy.some((each) => each.agent === agent && !each.finished));
      if (needed.length > 0) {
        return refuse(
          `This task is ${level}${inProject}${built.visible ? " and shows on a screen" : ""}: run the ${needed.join(" and ")} ${needed.length === 1 ? "agent" : "agents"} on the diff, in parallel, each briefed with the plan's steps and checks and nothing of your reasoning. Fix what blocks, commit, then list each verdict in reviewedBy.`,
        );
      }
      if (!crunch && needsLastPass(level) && !built.reviewedBy.some((each) => each.agent === "correctness-critic" && each.finished)) {
        return refuse(
          "This task is heavy, and no agent read its finished code: with every fix committed, run one new correctness-critic on the whole diff, briefed as the first was, with no word of the earlier findings. Fix only what changes behaviour or security, once, with no re-check, commit, then list its verdict in reviewedBy as a further entry with finished true.",
        );
      }
      // A report while an earlier one's check runs takes its place, before any start stops the earlier job: the
      // earlier one's wait then reads itself replaced and ends with no word.
      const at = Date.now();
      const ofThis = (change: (checking: Checking) => Checking) => (latest: Task) => (latest.checking?.at === at ? { ...latest, checking: change(latest.checking) } : latest);
      await updateTask(threadId, (latest) => ({ ...latest, checking: checkingSchema.parse({ body: built, at }) }));
      const refused = (why: string) => updateTask(threadId, ofThis((checking) => ({ ...checking, state: CheckingState.refused, endedAt: Date.now(), outcome: why })));
      const started = await startChecks(threadId, task ?? taskSchema.parse({})).catch(async (cause) => {
        await refused(messageOf(cause));
        throw cause;
      });
      if (started.refusal) {
        await refused(started.refusal);
        return refuse(started.refusal);
      }
      await updateTask(threadId, ofThis((checking) => ({ ...checking, hostId: started.hostId, commits: started.commits })));
      settleInBackground(threadId, at);
      return checkTaken(started.commits, told?.unread ?? null);
    },
  });

  /**
   * Wait for a report's check and record the report once it passes. The report is kept on the task while the check
   * runs, so a reload of the plugin waits on the same host job (the loop over open threads below). Only the latest
   * report records: a later one replaces at, and the wait of an earlier one ends with no outcome.
   */
  async function settle(threadId: string, at: number): Promise<Outcome> {
    const current = () => readTask(threadId).then((task) => task ?? taskSchema.parse({}));
    const isLatest = async () => !disposed.signal.aborted && (await current()).checking?.at === at;
    const replaced = { text: "A later report replaced this one: the plugin checks that one.", refused: true, replaced: true };
    const checking = (await current()).checking;
    if (checking?.at !== at) return replaced;
    try {
      // A report kept before the plugin named its commits cannot be waited on: its session reports again.
      if (checking.commits.length === 0 || !checking.hostId) return { text: "The plugin restarted before it started this report's check. Report again.", refused: true };
      // Each wait's last line is kept on the report while its check runs: a wait that brings no new line writes nothing.
      const lineIs = async (line: string | null) => {
        if ((await current()).checking?.line === line) return;
        await updateTask(threadId, (latest) => (latest.checking?.at === at ? { ...latest, checking: { ...latest.checking, line } } : latest));
      };
      const checked = await waitChecks(checking.hostId, checking.commits, isLatest, lineIs);
      if (!checked || !(await isLatest())) return replaced;
      if (checked.refusal) return { text: checked.refusal, refused: true, ran: checked.ran };
      const task = await current();
      // A report that lands on main, or departs from the plan, is the user's; any other proceeds to the drafts.
      const proceeds = !builtWaits(task, checking.body);
      const ahead = await aheadOf(threadId, task);
      const version = await proposeBuilt(threadId, checking.body, checked.ran, ahead, proceeds);
      // A step back while the check ran withdraws the report on the write that records it.
      const recorded = (await current()).built;
      if (recorded?.version === version && recorded.status === "withdrawn") return { text: `What was built, v${version}, passed its check, but a step back withdrew it: ${recorded.note ?? ""} Report it again once the task stands where it can be handed over.`, refused: true, ran: checked.ran };
      const later = task.steps.some((step) => step.afterLanding) ? " The Evaluate stage names the steps marked afterLanding: the plugin sends you on to them once the task landed." : "";
      if (proceeds) return { text: `What was built, v${version}, proceeds: nothing in it is the user's, and the Evaluate stage shows it. ${draftMessage(ahead)}${later}`, refused: false, ran: checked.ran };
      return { text: `${waiting("What was built,", "Evaluate", version)}${later}`, refused: false, ran: checked.ran };
    } catch (cause) {
      return { text: `The project check did not run to its end: ${messageOf(cause)}. Report again with visor_report_built.`, refused: true };
    }
  }

  /** Settle a report without holding its caller, keep its outcome on the task, and send it to the session. */
  function settleInBackground(threadId: string, at: number): void {
    void settle(threadId, at)
      .then(async (outcome) => {
        if (outcome.replaced || disposed.signal.aborted) return;
        const state = outcome.refused ? CheckingState.refused : CheckingState.passed;
        // Only the report the task still holds, and whose check still runs, ends: a replaced or settled one says nothing.
        let kept = false;
        await updateTask(threadId, (latest) => {
          if (latest.checking?.at !== at || latest.checking.state !== CheckingState.running) return latest;
          kept = true;
          const failed = outcome.refused ? (outcome.ran ?? []).filter((run) => run.exit !== 0 && !runsNoCheck(run.command)) : [];
          const swarm = latest.swarm && failed.length > 0 ? { ...latest.swarm, failedRuns: [...latest.swarm.failedRuns, ...failed.map((run) => ({ repo: run.repo, line: lastLine(run.output), at: run.at }))] } : latest.swarm;
          return { ...latest, swarm, checking: { ...latest.checking, state, endedAt: Date.now(), outcome: outcome.text, ran: outcome.ran ?? [] } };
        });
        if (!kept) return;
        await notice(threadId, {
          title: outcome.refused ? "The plugin did not record your Built report" : "The check passed, and the plugin recorded your Built report",
          lines: [outcome.text],
          ...(outcome.refused ? { next: `Fix what it names, commit, and report again with ${code("visor_report_built")}.` } : {}),
        });
      })
      .catch((cause) => bb.log.warn(`report not settled for ${threadId}: ${String(cause)}`));
  }

  // bb disposes the plugin it reloads or stops: its waits end with it, and the plugin that loads next waits again.
  const disposed = new AbortController();
  bb.onDispose(() => disposed.abort());

  // A reload of the plugin ends its waits, never the host's check jobs: each report whose check runs is waited on again.
  void (async () => {
    for (const threadId of await openThreads()) {
      const checking = (await readTask(threadId))?.checking;
      if (checking?.state === CheckingState.running) settleInBackground(threadId, checking.at);
    }
  })().catch((cause) => bb.log.warn(`report checks not resumed: ${String(cause)}`));

  async function reportAnswer(threadId: string, answer: Answer): Promise<number> {
    const task = await requireTask(threadId);
    if (task.kind !== "answer") throw new Error("This is a change task: it ends on what was built, with visor_report_built.");
    const left = progressOf(task.steps, hasLanded(task)).next;
    if (left && left.step.owner === "claude") throw new Error(`Step ${left.number} is not done: ${left.step.title}. Finish it first.`);
    const unanswered = doneWhenRefusal(answer, doneLines(task));
    if (unanswered) throw new Error(unanswered);
    const files = [
      ...(answer.document ? [answer.document] : []),
      ...answer.mockups.map((mockup) => mockup.file),
      ...mediaFiles(answer.media),
    ];
    if (files.length > 0) {
      const storage = await bb.sdk.threads.storageLocation({ threadId });
      const { missing } = await host.call("missingFiles", { root: storage.storageRootPath, files }, { hostId: storage.hostId });
      if (missing.length > 0) throw new Error(`Not found, or empty, in ${storage.storageRootPath}: ${missing.join(", ")}. Save each file there first.`);
    }
    await keepPictures(threadId, mediaFiles(answer.media));
    return propose(threadId, "answer", (current, version) => ({
      ...current,
      answer: { kind: "answer", version, status: "waiting", note: null, body: answer, buildThread: null },
    }));
  }
  bb.agents.registerTool({
    name: "visor_report_answer",
    description: `Hand an answer task's answer to the user, in the fixed structure of the Answer stage, once every step is done. The user presses End the task, replies, which sends it back to you, or, on an answer that names a change, presses ${BUILD_IT}, which makes it a change task that builds it. Only for an answer task.\n\n${WRITING_RULES}\n- answer: the answer in one sentence: what was found, or what the draft is.\n- mockups: each mockup of what the answer proposes, the first thing the Answer sheet draws, one tab each: the index.html that the visor plugin's visual/page.mjs (its folder is the one bb plugin source visor names) writes under $BB_THREAD_STORAGE, named by its path inside it, one folder per mockup (mockups/report/index.html), with a caption saying what it shows. A mockup you show in the chat goes here too.\n- media: the screenshots and recordings that show what was found, saved under $BB_THREAD_STORAGE and named by their path inside it, each with its caption, drawn under the mockups; before names the same view as it stands today, drawn beside it as a pair.\n- doneWhen: every done-when line of the agreed intent, by number, once: met or not, and its evidence (a source read, a file written).\n- findings: what was found, one per line, each with the source it rests on (a path with its line, a link, a ticket key, a command).\n- document: the draft or the full report as a Markdown file saved under $BB_THREAD_STORAGE, named by its path inside it (drafts.md); the sheet draws it whole. Null when the findings say it all.\n- unknowns: what could not be read or settled.\n- read: what you read to find it.\n- drafts: each draft message to a colleague the answer holds, word for word as proposed with visor_propose_message after draft-copy; [] when it holds none. A draft not proposed refuses the answer.\n- change: the change in a repo the answer leads to, in one line (what it does, and in which repo), which the sheet offers the user to build with its ${BUILD_IT} press beside End the task. Null when the answer leads to no change.\nGive the findings, the document, or both.`,
    presentation: { label: { pending: "Reporting the answer", completed: "Reported the answer" } },
    parameters: reportedAnswerSchema,
    async execute({ drafts, ...answer }, { threadId }) {
      const mechanic = mechanicRefusal(await readTask(threadId));
      if (mechanic) return refuse(mechanic);
      const held = await readTask(threadId);
      const stepped = held && laterRefusal(held, "evaluate");
      if (stepped) return refuse(stepped);
      const unproposed = held && unproposedDraft(held, drafts);
      if (unproposed) return refuse(unproposed);
      try {
        const version = await reportAnswer(threadId, answer);
        return waiting("The answer,", "Answer", version);
      } catch (cause) {
        return refuse(messageOf(cause));
      }
    },
  });

  const handlers = {
    built_decide: async ({ threadId, version, decision, note }: RpcInput<"built_decide">) => {
      const task = await requireTask(threadId);
      const built = decidable(task, "built", version, decision, note);
      const approve = decision === "approve";
      const outside = approve ? (leadRefusal(task) ?? (await deps.outsideOf(threadId, task))) : null;
      if (outside) throw new Error(outside);
      const outcome = { ...built, status: approve ? ("approved" as const) : ("sent-back" as const), by: deciderOf(said), note };
      const decided: Task = { ...task, built: outcome };
      // An Accept that lands on main asks nothing of the session: a turn it took would end
      // before the landing could hand it what stopped, and spend a try for nothing. One that
      // leaves nothing to land closes the task, or sends its session on to its after-landing steps.
      const closes = nothingToLand(decided);
      const silent = approve && (task.landing === "main" || closes);
      const written = await updateTask(threadId, (latest) => ({ ...latest, built: outcome }));
      await remember(threadId, task, [
        {
          item: itemKey("built", version),
          kind: "built",
          question: `Built v${version}: ${built.body.outcome}`,
          choice: approve ? "Accepted" : "Sent back",
          recommended: approve,
          note,
        },
      ]);
      if (!silent) await tell(
        threadId,
        approve
          ? [
              `I tried what was built (v${version}) and accept it.`,
              ...(task.landing === "pull-request"
                ? [draftMessage(built.ahead)]
                : task.landing === "main"
                  ? [`This task lands on ${landsOn(task)}, and the plugin lands it now. Change no file, and end your turn.`]
                  : ["This project names no landing in the visor plugin's projects setting: draft nothing, land nothing, and end your turn."]),
            ]
          : [
              `What was built (v${version}) is sent back.`,
              ...(note ? [`Change: ${note}`] : []),
              "Fix it, then report again with visor_report_built.",
              ...[writeAgain(written, task)].filter((line) => line !== null),
            ],
      );
      if (approve) for (const handler of acceptedHandlers) handler({ threadId, task: written, startsTurn: !silent });
      return written;
    },

    /** The user agrees with an answer, which closes the task, or replies, which sends it back to the session. */
    answer_decide: async ({ threadId, version, decision, note }: RpcInput<"answer_decide">) => {
      const task = await requireTask(threadId);
      const answer = decidable(task, "answer", version, decision, note);
      if (decision === "send-back" && !note) throw new Error("A reply says what to change");
      const agreed = decision === "approve";
      // Decided again on the task as it is in its turn: a switch to a change task since the read leaves no answer to agree with.
      const written = await updateTask(threadId, (latest) => ({ ...latest, answer: { ...decidable(latest, "answer", version, decision, note), status: agreed ? "approved" : "sent-back", note } }));
      await remember(threadId, task, [
        {
          item: itemKey("answer", version),
          kind: "answer",
          question: `Answer v${version}: ${answer.body.answer}`,
          choice: agreed ? "Agreed" : "Replied",
          recommended: agreed,
          note,
        },
      ]);
      if (!agreed) {
        await tell(threadId, [`My reply to the answer (v${version}): ${note}`, "Revise it, then report it again with visor_report_answer.", ...[writeAgain(written, task)].filter((line) => line !== null)]);
        return written;
      }
      // An answer agreed is the end of its task: it closes now, unless a worktree still holds work.
      await closeTask(threadId, false);
      return written;
    },

    /**
     * The user presses Build it on a waiting answer that names a change, or Build this on an agreed one. A waiting answer's task becomes a change task, and its
     * session builds that change. End the task ends an answer's task, so on an agreed answer the press starts a new change task that carries the answer.
     */
    answer_build: async ({ threadId, version }: RpcInput<"answer_build">) => {
      const task = await requireTask(threadId);
      if (task.answer?.status === "approved" && task.answer.version === version) return buildAgreed(threadId, task, task.answer);
      const answer = decidable(task, "answer", version, "approve", null);
      const change = answer.body.change;
      if (!change) throw new Error("This answer names no change to build");
      // Refused, and nothing written, when the task moved since the read: a switch, an Agree, a reply or a new version in between.
      const switchedSays = await switchToChange(threadId, change, (latest) => decidable(latest, "answer", version, "approve", null));
      // A switch card the session put waits no more: the user's press answered it, as their typed words would.
      const written = await updateTask(threadId, (latest) => ({
        ...latest,
        decisions: latest.decisions.map((each) =>
          each.status === "waiting" && each.toChange !== null ? { ...each, status: "answered" as const, answeredBy: "user" as const, choice: 0, answeredAt: Date.now() } : each,
        ),
      }));
      await remember(threadId, task, [
        {
          item: itemKey("answer", version),
          kind: "answer",
          question: `Answer v${version}: ${answer.body.answer}`,
          choice: BUILD_IT,
          recommended: false,
          note: null,
        },
      ]);
      await tell(threadId, [`I pressed ${BUILD_IT} on the answer (v${version}).`, switchedSays, builtOnPress(BUILD_IT, change)]);
      return written;
    },

    answer_document: async ({ threadId, of }: RpcInput<"answer_document">) => {
      const task = await requireTask(threadId);
      const file = of === "built" ? task.built?.body.document : (task.answer ?? task.replaced?.answer)?.body.document;
      if (!file) throw new Error(`The ${of === "built" ? "report" : "answer"} names no document`);
      const storage = await bb.sdk.threads.storageLocation({ threadId });
      const { files } = await host.call("readFiles", { paths: [`${storage.storageRootPath}/${file}`] }, { hostId: storage.hostId });
      const text = files[0]?.text;
      if (text == null) throw new Error(`${file} is not in the thread's storage folder`);
      return { root: storage.storageRootPath, file, text };
    },

    storage_root: async ({ threadId }: RpcInput<"storage_root">) => {
      const storage = await bb.sdk.threads.storageLocation({ threadId });
      return { root: storage.storageRootPath };
    },
  };

  async function buildAgreed(threadId: string, task: Task, answer: AnswerArtifact): Promise<Task> {
    const change = answer.body.change;
    if (!change) throw new Error("This answer names no change to build");
    if (answer.buildThread || building.has(threadId)) throw new Error(`${BUILD_THIS} already started the change task of this answer`);
    building.add(threadId);
    try {
      const thread = await bb.sdk.threads.get({ threadId });
      const projects = await bb.sdk.projects.list();
      const project = projects.find((each) => each.id === thread.projectId);
      if (!project) throw new Error(`The thread's bb project ${thread.projectId} is gone`);
      for (const source of project.sources) {
        if (!("path" in source)) continue;
        const frozen = (await projectAt(source.path))?.frozen;
        if (frozen) throw new Error(frozenRefusal(source.path, frozen));
      }
      const environment = await whereTaskRuns({ project, projects, kind: "change" });
      if (typeof environment === "string") throw new Error(environment);
      const storage = (await bb.sdk.threads.storageLocation({ threadId })).storageRootPath;
      const started = await startTask({
        projectId: thread.projectId,
        kind: "change",
        tier: null,
        environment,
        // The answer's own title names the change task until its session names it.
        title: thread.title,
        ask: agreedAsk({ threadId, title: thread.title ?? threadId, answer, change, storage }),
      });
      const written = await updateTask(threadId, (latest) => ({ ...latest, answer: latest.answer && { ...latest.answer, buildThread: started } }));
      await remember(threadId, task, [
        {
          item: itemKey("answer", answer.version),
          kind: "answer",
          question: `Answer v${answer.version}: ${answer.body.answer}`,
          choice: BUILD_THIS,
          recommended: false,
          note: `Started the change task ${started}.`,
        },
      ]);
      return written;
    } finally {
      building.delete(threadId);
    }
  }

  const commands: Command[] = [
    {
      name: "built",
      usage: [["bb visor built <thread-id> <json>", "Report what was built (for testing)"]],
      help: { summary: "Report what was built (for testing)", usage: "bb visor built <thread-id> <json>" },
      reads: false,
      thread: true,
      async run([threadId, json]) {
        const parsed = builtSchema.safeParse(parseJson(json));
        if (!parsed.success) return { exitCode: 1, stderr: parsed.error.message };
        const task = (await readTask(threadId!)) ?? taskSchema.parse({});
        const started = await startChecks(threadId!, task);
        if (started.refusal) return { exitCode: 1, stderr: started.refusal };
        const checked = (await waitChecks(started.hostId, started.commits, async () => true))!;
        if (checked.refusal) return { exitCode: 1, stderr: checked.refusal };
        return { exitCode: 0, stdout: `Reported v${await proposeBuilt(threadId!, parsed.data, checked.ran, await aheadOf(threadId!, task), false)}.` };
      },
    },
  ];

  function onAccepted(handler: (accepted: Accepted) => void) {
    acceptedHandlers.push(handler);
  }

  return { handlers, commands, repoChecks, onAccepted };
}

export type Build = ReturnType<typeof createBuild>;

/** The ask of the change task a Build this press on an agreed answer starts: the change, and the research it rests on, its files by their full path in the answer task's storage. */
function agreedAsk({ threadId, title, answer, change, storage }: { threadId: string; title: string; answer: AnswerArtifact; change: string; storage: string }): string {
  const { document, mockups, media } = answer.body;
  return [
    change,
    "",
    `The user agreed with the answer of the task "${title}" (${threadId}) and pressed ${BUILD_THIS} on it. ${builtOnPress(BUILD_THIS, change)}`,
    `Its answer (v${answer.version}): ${answer.body.answer}`,
    ...(answer.body.findings.length > 0 ? ["Its findings:", ...answer.body.findings.map((each) => `- ${each.text} (${each.source})`)] : []),
    ...(document ? [`Its full report: ${storage}/${document}`] : []),
    ...(mockups.length > 0 ? ["Its mockups:", ...mockups.map((each) => `- ${storage}/${each.file}: ${each.caption}`)] : []),
    ...(media.length > 0 ? ["Its pictures:", ...mediaFiles(media).map((file) => `- ${storage}/${file}`)] : []),
  ].join("\n");
}
