// The visor plugin's backend. It keeps each thread's task (its steps, its
// decisions, its artifacts, its pull requests), gives sessions the tools they
// report through, and carries out what the user decides in the panes.
//
// Sessions draft; the user decides; the plugin acts. A session cannot push,
// open or merge through it: those run only from the panes' calls.
//
// This file only composes (docs/adr/0001-domain-modules.md): it creates the kernel and each domain, and
// serves the rpc contract, the tools per thread and the bb visor command line from what the domains return.
import { dirname, join } from "node:path";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { CHIEF_CHANGED, hostClient, rpcContract, sleepAware, type Task } from "./model/index.js";
import { createContext } from "./domains/context/index.js";
import { createSettings } from "./domains/settings/index.js";
import { createRepos } from "./domains/repos/index.js";
import { createTickets } from "./domains/tickets/index.js";
import { accountsOf, createDecisions, gateHeld, gateStoresOn, gateUnreadyOn } from "./domains/decisions/index.js";
import { createKeepPictures, createTasks, SESSION_INSTRUCTIONS } from "./domains/tasks/index.js";
import { createIntent } from "./domains/intent/index.js";
import { createPlan } from "./domains/plan/index.js";
import { createBuild } from "./domains/build/index.js";
import { createLanding } from "./domains/landing/index.js";
import { createMainHealth } from "./domains/mainhealth/index.js";
import { createRanks } from "./domains/ranks/index.js";
import { createPulls } from "./domains/pulls/index.js";
import { createReviews, REVIEW_TOOLS } from "./domains/reviews/index.js";
import { createNow, createSessions, folderGitOf, setupStale, whereTaskRuns, type SetupReads, type WhereTaskRuns } from "./domains/sessions/index.js";
import { createSwarm } from "./domains/swarm/index.js";
import { createShow } from "./domains/show/index.js";
import { createChief, isCapHold, setupHeld, type Chief } from "./domains/chief/index.js";
import { createDeferrals } from "./domains/deferrals/index.js";
import { createChange } from "./domains/change/index.js";
import { createSeen } from "./domains/seen/index.js";
import { createVisit } from "./domains/visit/index.js";
import { createActs, onThreadHost } from "./domains/acts/index.js";
import { createGoals } from "./domains/goals/index.js";
import { createRoutines } from "./domains/routines/index.js";
import { createFlow } from "./domains/flow/index.js";
import { withAside } from "./read/flow.js";
import { createOverview } from "./domains/overview/index.js";
import { createUsage } from "./domains/usage/index.js";
import { createTokens } from "./domains/tokens/index.js";
import { createSlack } from "./domains/slack/index.js";
import { createKernel, installedFolder, messageOf, registerCli, serveRpc, tellFault, type Notice } from "./kernel/index.js";

export { rpcContract };

export default async function plugin(bb: BbPluginApi) {
  const host = sleepAware(hostClient(bb));
  // Where a new task runs, its project's folder read on its host: the chief's start and Build this share it.
  const whereRuns: WhereTaskRuns = (at) => whereTaskRuns({ ...at, gitOf: folderGitOf(host) });
  // Who takes a decision, how the plugin speaks to a session, and the log of outward acts (kernel/).
  const kernel = createKernel(bb);
  const { said, outward, tell, notice } = kernel;
  const settings = createSettings(bb, {
    folderOf: (projectId) => context.folderOf(projectId),
    keepProject: async (folder, entry) => {
      const installed = await installedFolder(bb);
      if (!installed) throw new Error("bb installed the visor plugin from no folder, so no settings/local.json keeps the new repo's landing");
      const { added } = await host.call("addProfileProject", { profile: join(dirname(installed), "settings", "local.json"), folder, entry }, { hostId: await context.localHostId() });
      return added;
    },
  });
  const context = createContext(bb, {
    host,
    contextFiles: async () => (await settings.get()).contextFiles,
    onSettingsChange: settings.onChange,
    ignored: settings.ignored,
    readTask: (threadId) => readTask(threadId),
    isReviewing: (threadId) => reviews.isReviewing(threadId),
    placeOf: (threadId) => placeOf(threadId),
    // A setting that cannot be read is told to the user by the settings domain, and reads as no crunch: the checks run.
    inCrunch: (threadId) =>
      settings.projectOf(threadId).then(
        (project) => project?.crunch === true,
        (cause) => {
          bb.log.warn(`crunch mode not read for ${threadId}: ${String(cause)}`);
          return false;
        },
      ),
  });
  const { loginFor, ghFor, projectOf, modeOf } = settings;
  const { handContext, missingContext, brokenNow } = context;

  let chief: Chief | null = null;
  /** Tell the chief about a task, or a swarm's lead about its part; throws when no chief is there to tell. */
  const notifyChief = async (threadId: string, content: Notice): Promise<void> => {
    // The swarm domain is made below: a fault comes only once the plugin runs.
    if (await swarm.takeFault(threadId, content)) return;
    if (!chief?.id()) throw new Error("There is no chief yet to tell.");
    await chief.notify(threadId, content);
  };
  /** Wake who takes a resting task's move: a part's lead, a lead for its own parts, or the chief. True when one was told. */
  const wakeSupervisor = async (threadId: string): Promise<boolean> => (await swarm.rested(threadId)) || (chief ? chief.wakeFor(threadId) : false);
  /** Tell who takes a task's ask as it opens, its session at work or not: a part's lead, or the chief. */
  const wakeOnAsk = async (threadId: string): Promise<void> => void ((await swarm.asked(threadId)) || (await chief?.wakeOnAsk(threadId)));
  // Each thread's task, the index, the tools a session moves its task with, and what notifies the user (domains/tasks/).
  const tasks = createTasks(bb, {
    projectOf,
    projectAt: (folder) => settings.projectAt(folder),
    // The repos domain is made below: visor_begin reads it only once a session calls it.
    checkoutOf: (threadId) => repos.checkoutOf(threadId),
    inCheckout: (threadId) => repos.inCheckout(threadId),
    mainCheckoutRefusal: (threadId, task, checkout) => repos.mainCheckoutRefusal(threadId, task, checkout),
    // The decisions domain is made below: a mechanic task's finish reads it only once a session calls a tool.
    runningGoes: (task) => decisions.runningGoes(task),
    runAs: (threadId, kind) => runAs(threadId, kind),
    chief: () => chief,
    chiefState: async () => chief?.state() ?? null,
    // The decisions domain is made below: a quote's check reads its record only once a session calls a tool.
    records: () => decisions.records.all(),
    handContext,
    missingContext,
    brokenNow,
    // The tickets domain is made below: a step's change reads it only once a session or the user changes a step.
    mirrorSteps: (threadId) => tickets.mirrorSteps(threadId),
    finishCards: (threadId) => tickets.finishCards(threadId),
    notifyChief,
    takeStale: (threadId) => tickets.takeStale(threadId),
    // The landing domain is made below: a Defer press stops a landing only once the plugin runs.
    stopLanding: (threadId) => landing.stopForHold(threadId),
    tickets: (threadId, task) => tickets.startTickets(threadId, task),
    workLeft: (threadId, task) => repos.workLeft(threadId, task),
    tell,
    notice,
    isReviewing: (threadId) => reviews.isReviewing(threadId),
    waitsOnBackground: (threadId) => sessions.waitsOnBackground(threadId),
    turnOf: (threadId) => sessions.turnOf(threadId),
    // The deferrals domain is made below: the notifier reads it only once a task's On you is looked at.
    isDeferred: (threadId) => deferrals.isDeferred(threadId),
    // The sessions and swarm domains are made below: a task's first write that can end a wait comes once the plugin runs.
    waitFactsChanged: async (threadId) => void (await Promise.all([sessions.taskChanged(threadId), swarm.changed(threadId)])),
    dropSent: (threadId) => sessions.dropSent(threadId),
    // The ranks and deferrals domains are made below: a task's write reaches them only after the plugin loaded.
    changed: (threadId) => {
      void ranks.republish();
      // The chief's state holds what each open task was sent on, so a task opened again is read there anew.
      if (!threadId) return void bb.realtime.publish(CHIEF_CHANGED, {});
      void deferrals.outgrow(threadId);
      void wakeOnAsk(threadId).catch((cause: unknown) => bb.log.warn(`nobody told of what ${threadId} asks: ${String(cause)}`));
    },
  });
  const { readTask, updateTask, requireTask, interviewOf, updateInterview, openThreads, notifier, propose } = tasks;
  // Where a task's repos are: the thread's own, the linked worktrees, and the diff of each, from the worktree or once finished from main (domains/repos/).
  const repos = createRepos(bb, { host, readTask, updateTask, allThreads: tasks.allThreads, ghFor, projectAt: (folder) => settings.projectAt(folder) });
  const { placeOf, reposOf, aheadOf, changedFiles } = repos;
  // A task's tickets: read, taken, moved forward, and the QA plan posted once all merged (domains/tickets/).
  const tickets = createTickets(bb, {
    host,
    projectOf,
    ticketStatuses: async () => (await settings.get()).ticketStatuses,
    hostOf: async (threadId) => (await bb.sdk.threads.storageLocation({ threadId })).hostId,
    readTask,
    openThreads,
    updateTask,
    requireTask,
    outward,
    notice,
    chief: () => chief,
    titleOf: async (threadId) => (await bb.sdk.threads.get({ threadId })).title ?? "",
    retitle: async (threadId, title) => void (await bb.sdk.threads.update({ threadId, title })),
  });
  const { refreshTickets, moveTickets, afterMerge, statusesToMoveTo } = tickets;
  // The questions put to the user, their answers, a Go's command, and the decision record (domains/decisions/).
  const onHost = onThreadHost(bb, host, async () => (await settings.tools()).realSystemHook);
  const decisions = createDecisions(bb, { said, outward, notice, readTask, updateTask, requireTask, notify: (threadId) => notifier.schedule(threadId), openThreads, switchToChange: tasks.switchToChange, chief: () => chief, gateHolds: gateHeld(bb, host, settings.tools), gateUnready: gateUnreadyOn(bb, host, settings.tools), gateStores: gateStoresOn(bb, host, settings.tools), workAccounts: accountsOf(bb, host), ...onHost });
  const { records, remember, precedents } = decisions;
  // An act the user's typed words asked for, run with no press and read back (domains/acts/).
  const acts = createActs(bb, { outward, readTask, ...onHost });
  // The interview that finds a task's intent, and the user's answers and yes on the Intent sheet (domains/intent/).
  const keepPictures = createKeepPictures(bb, { host, updateTask });
  const intent = createIntent(bb, { said, notice, readTask, updateTask, requireTask, interviewOf, updateInterview, saidToTask: tasks.saidToTask, remember, precedents, quotableTickets: tickets.quotableTickets, storedReads: tickets.storedReads, describeCard: tickets.describeCard, host, keepPictures, wordsRefusalFor: context.wordsRefusalFor, projectOf });
  const plan = createPlan(bb, {
    said,
    tell,
    missingContext,
    wordsRefusalFor: context.wordsRefusalFor,
    readTask,
    updateTask,
    requireTask,
    propose,
    remember,
    precedents,
    askBuildReset: (threadId) => sessions.askBuildReset(threadId),
    namesIn: (threadId, names) => repos.namesIn(threadId, names),
    splitRepos: repos.splitRepos,
    reposOf: repos.reposOf,
    describeCard: tickets.describeCard,
    mirrorSteps: tickets.mirrorSteps,
    // The swarm domain is made below: a split comes into force only once the plugin runs.
    startParts: (leadId) => swarm.startReady(leadId),
  });
  // What a change task hands over, what an answer task answers, and each project's check (domains/build/).
  const build = createBuild(bb, {
    host,
    keepPictures,
    // The swarm domain is made below: a part's report is decided only once the plugin runs.
    outsideOf: (threadId, task) => swarm.outsideOf(threadId, task),
    said,
    tell,
    notice,
    openThreads,
    readTask,
    updateTask,
    requireTask,
    propose,
    closeTask: tasks.closeTask,
    switchToChange: tasks.switchToChange,
    remember,
    reposOf,
    aheadOf,
    changedFiles,
    projectAt: (folder) => settings.projectAt(folder),
    // The sessions domain is made below: a press starts a task only once the plugin runs.
    startTask: (start) => sessions.startTask(start),
    whereTaskRuns: whereRuns,
  });
  const { repoChecks, onAccepted } = build;

  // An accepted task lands on main, and a finished task closes by itself (domains/landing/).
  // Its thread.idle handler runs before the sessions' one: handlers of one event run in the order they were registered.
  const landing = createLanding(bb, {
    runningGoes: decisions.runningGoes,
    host,
    outsideOf: (threadId, task) => swarm.outsideOf(threadId, task),
    said,
    outward,
    notice,
    readTask,
    updateTask,
    requireTask,
    openThreads,
    closeTask: tasks.closeTask,
    finishCards: tickets.finishCards,
    repoChecks,
    aheadOf,
    onAccepted,
    // The sessions domain is made below: a landing sends a session on only once the plugin runs.
    moved: (threadId) => sessions.moved(threadId),
    waitsOnBackground: (threadId) => sessions.waitsOnBackground(threadId),
    notifyChief,
    chiefLanded: async (threadId) => chief?.landed(threadId),
  });
  // The model and effort each session runs on, the resets, the send-on and the waits woken (domains/sessions/).
  // Its thread.idle and thread.archived handlers run after the landing and the repos ones: handlers of one event run in the order they were registered.
  const setupReads: SetupReads = { holdsSetup: setupHeld(host), originAhead: ({ hostId, path }) => host.call("originAhead", { checkout: path }, { hostId }) };
  const staleSetup = async (projectId: string) => {
    const project = (await bb.sdk.projects.list()).find((each) => each.id === projectId);
    return project ? setupStale(setupReads, project) : null;
  };
  const sessions = createSessions(bb, {
    staleSetup,
    host,
    settings: () => settings.get(),
    ignored: settings.ignored,
    notice,
    senderId: kernel.senderId,
    readTask,
    updateTask,
    openThreads,
    notify: (threadId) => notifier.schedule(threadId),
    forget: (threadId) => context.forget(threadId),
    chiefId: () => chief?.id() ?? null,
    keepChiefTalk: async (talk) => chief?.keepTalk(talk),
    chiefNotes: () => chief?.notes() ?? [],
    waitTarget: tasks.waitTargetOf,
    wakeChiefFresh: async () => chief?.wake(),
    wakeChief: wakeSupervisor,
    notifyChief,
    gateSends: kernel.gateSends,
    landAfterFix: (threadId) => landing.landAfterFix(threadId),
    landRested: (threadId) => landing.landRested(threadId),
    modeOf,
    keepWords: kernel.keepWords,
  });
  const { runAs, startedAs, sentMoves } = sessions;
  const swarm = createSwarm(bb, {
    readTask,
    updateTask,
    waitTarget: tasks.waitTargetOf,
    placeOf,
    leadPlace: repos.leadPlace,
    checkouts: repos.checkouts,
    cutBranch: ({ hostId, worktree, branch }) => host.call("swarmBranch", { worktree, branch }, { hostId }),
    dropBranch: async ({ hostId, checkout, branch }) => (await host.call("dropSwarmBranch", { checkout, branch }, { hostId })).commit,
    startTask: sessions.startTask,
    notice,
    changedSince: async ({ hostId, worktree, branch }) => (await host.call("changedSince", { worktree, branch }, { hostId })).files,
    isCapHold,
    stopLanding: (threadId) => landing.stopForHold(threadId),
    landRested: (threadId) => landing.landRested(threadId),
    forgetSent: sessions.forgetSent,
    closeTask: tasks.closeTask,
    asLead: (reason, passesOn, work) => said.run({ standIn: { by: "lead", reason, passesOn } }, work),
    handlers: { ...decisions.handlers, ...plan.handlers, ...build.handlers, ...landing.handlers },
    waitsOnBackground: sessions.waitsOnBackground,
    resetAsked: sessions.resetAsked,
    moved: sessions.moved,
    notifyChief,
  });
  await swarm.load(await openThreads());

  // A task's pull requests, the replies to their reviews, and the schedule that reads them (domains/pulls/).
  const pulls = createPulls(bb, {
    host,
    outward,
    tell,
    readTask,
    updateTask,
    requireTask,
    propose,
    openThreads,
    remember,
    reposOf,
    loginFor,
    projectAt: (folder) => settings.projectAt(folder),
    ghFor,
    refreshTickets,
    moveTickets,
    afterMerge,
    statusesToMoveTo,
    closeFinished: landing.closeFinished,
    moved: sessions.moved,
    sendOnce: sessions.sendOnce,
    forgetSent: sessions.forgetSent,
  });

  // A colleague's pull request: the requests read on a schedule, the review drafted and submitted (domains/reviews/).
  const reviews = createReviews(bb, {
    hostId: context.localHostId,
    sources: async () => (await settings.get()).reviewSources,
    chiefId: () => chief?.id() ?? null,
    missingContext: (threadId) => missingContext(threadId),
    outward,
    modeOf,
    records: () => records.all(),
    keepWords: kernel.keepWords,
  });
  // The threads the user set aside until a date, from a thread's right-click menu (domains/deferrals/).
  const deferrals = createDeferrals(bb, {
    readTask,
    keepAside: async (threadId, from, back) => {
      if (await readTask(threadId)) await updateTask(threadId, (task) => ({ ...task, phases: withAside(task.phases, from, back) }));
    },
    notify: (threadId) => notifier.schedule(threadId),
    wakeChief: wakeSupervisor,
    forgetWake: async (threadId) => chief?.forgetWake(threadId),
    chiefId: () => chief?.id() ?? null,
  });
  // The one order of open tasks, which the chief sets and the user moves (domains/ranks/).
  // Whether main itself passes each repo's main check, and which open task fixes it (domains/mainhealth/).
  const mainHealth = createMainHealth(bb, { host, readTask, openThreads, reposOf, projectAt: (folder) => settings.projectAt(folder), chiefId: () => chief?.id() ?? null, changed: () => void ranks.republish() });
  const ranks = createRanks(bb, { readTask, openThreads, chiefId: () => chief?.id() ?? null, mainWaits: () => mainHealth.waits(), host, heavySuite: async () => (await settings.tools()).heavySuite, foldersOf: repos.foldersOf, changed: () => void chief?.enforceCap(), notifyChief: async (about, notice) => (about ? chief?.notify(about, notice) : chief?.inbox(notice)) });
  // The slot read's 20-second clock also watches each resting session's background work (domains/sessions/background.ts), sends on one that nothing else does (domains/sessions/stalled.ts), and ends each wait on a time that came.
  ranks.watchSlots(async () => void (await Promise.all([sessions.settleDue(), sessions.watchBackground(), sessions.watchStalled()])));
  // Each project's goal for its current phase, which the chief ranks work against (domains/goals/).
  const goals = createGoals(bb);
  // Where each project's task time went over the last 14 days, for the chief's picture (domains/flow/).
  const flow = createFlow(bb, { host, wholeTasks: tasks.wholeTasks });
  // How much of each account the work has used, from the pool or the machine's own logins (domains/usage/).
  const usage = createUsage(bb, { localHostId: context.localHostId });
  // The tokens each thread's work used, from Claude Code's transcripts (domains/tokens/).
  const tokens = createTokens(bb, { host, localHostId: context.localHostId, readTask });
  // What the Overview page reads past the tasks: main's health, the usage limits and the week (domains/overview/).
  const overview = createOverview(bb, {
    mains: () => mainHealth.all(),
    flow: async () => (await flow.read()).projects,
    deferrals: () => deferrals.all(),
    usage: usage.read,
    wholeTasks: tasks.wholeTasks,
    openThreads,
  });
  // The link to the user's Slack app, on the laptop whose slack setting turns it on, and the messages sent there (domains/slack/).
  const slack = createSlack(bb, {
    host,
    setting: settings.slack,
    legacyPeople: settings.legacyPeople,
    onSettingsChange: settings.onChange,
    hostId: context.localHostId,
    chiefId: () => chief?.id() ?? null,
    // The chief is made below: the link reaches it only once a message counts or the link fails.
    inbox: async (content) => {
      if (!chief) throw new Error("There is no chief yet");
      await chief.inbox(content);
    },
    fault: async (text) => {
      if (!chief) throw new Error("There is no chief yet");
      await chief.fault(text);
    },
    notice,
    tell,
    outward,
    openThreads,
    readTask,
    requireTask,
    updateTask,
    propose,
    remember,
    isDeferred: deferrals.isDeferred,
  });
  // Whether each routine, a bb automation, did its work: the chief hears once of one that missed it (domains/routines/).
  const routines = createRoutines(bb, {
    host,
    hostId: context.localHostId,
    // The chief is made below: a miss reaches it only once a read finds one.
    fault: async (text) => {
      if (!chief) throw new Error("There is no chief yet");
      await chief.fault(text);
    },
  });
  // What works on each thread the page looks at, folded from its events (domains/sessions/now.ts).
  const now = createNow(bb);
  // A show of the screen and the voice, recorded on the Mac, and its result as the user's message (domains/show/).
  const show = createShow(bb, { host, tell, showing: kernel.showing, openThreads, chiefId: () => chief?.id() ?? null, showTell: async () => (await settings.tools()).showTell });
  /** A press stands while what came after it failed: nobody waits for it, so the user and the chief are told, in words that say whether the session heard of it. */
  const unfinished = (threadId: string) => (cause: unknown, arrived: boolean) =>
    void tellFault(
      bb,
      arrived
        ? { title: "A decision of yours did not finish", body: `Your decision on task ${threadId} is kept and its session was told, but the plugin did not finish what follows: ${messageOf(cause)}.`, threadId }
        : { title: "Claude did not hear your decision", body: `Your decision on task ${threadId} is kept, but its session was not told of it: ${messageOf(cause)}. Say it in the task's thread.`, threadId },
      async (text) => {
        if (!chief) throw new Error("there is no chief yet");
        await chief.fault(text);
      },
    );
  /** A press that ends in a message to its session: the page is answered once that message leaves (kernel/presses.ts). */
  const kept = <Input extends { threadId: string }>(press: (input: Input) => Promise<Task>) => (input: Input): Promise<Task> =>
    // A decision the chief takes or passes on has no page that waits, and its tool says why the message failed.
    kernel.said.getStore()
      ? kernel.presses.whole(input.threadId, () => press(input))
      : kernel.presses.run(input.threadId, () => press(input), () => requireTask(input.threadId), unfinished(input.threadId));
  const handlers = {
    task_take_up: async ({ threadId }: { threadId: string }) => ({ ok: await sessions.takeUp(threadId) }),
    ...tasks.handlers,
    ...repos.handlers,
    ...tickets.handlers,
    ...decisions.handlers,
    ...intent.handlers,
    ...plan.handlers,
    ...build.handlers,
    ...landing.handlers,
    ...pulls.handlers,
    ...reviews.handlers,
    ...deferrals.handlers,
    ...createSeen(bb).handlers,
    ...createChange(bb, { requireTask, tell, showing: kernel.showing, chiefId: () => chief?.id() ?? null, sendBack: (input) => kernel.presses.whole(input.threadId, () => build.handlers.built_decide(input)) }).handlers,
    ...createVisit(bb).handlers,
    ...ranks.handlers,
    ...slack.handlers,
    ...overview.handlers,
    ...tokens.handlers,
    ...now.handlers,
    ...settings.handlers,
    ...sessions.turnHandlers,
    ...show.handlers,
    // An ask sent back, an Intent answer and a card's answer can carry a show: its words join theirs, its frames go with the message.
    built_decide: kept(show.withShow(build.handlers.built_decide, "note")),
    answer_decide: kept(show.withShow(build.handlers.answer_decide, "note")),
    plan_decide: kept(show.withShow(plan.handlers.plan_decide, "note")),
    pulls_decide: show.withShow(pulls.handlers.pulls_decide, "note"),
    replies_decide: show.withShow(pulls.handlers.replies_decide, "note"),
    outgoing_decide: show.withShow(slack.handlers.outgoing_decide, "note"),
    intent_agree: kept(intent.handlers.intent_agree),
    intent_answer: kept(show.withShow(intent.handlers.intent_answer, "words")),
    brainstorm_agree: kept(intent.handlers.brainstorm_agree),
    brainstorm_react: kept(show.withShow(intent.handlers.brainstorm_react, "words")),
    decision_answer: kept(show.withShow(decisions.handlers.decision_answer, "note")),
  };

  // The chief: its tools, what it keeps, how it is woken, its pane's handlers, and the tools each thread gets (domains/chief/).
  const theChief = await createChief({
    bb,
    records,
    precedents,
    stopLanding: (threadId) => landing.stopForHold(threadId),
    pressesKept: kernel.presses.settled,
    coverCards: (threadId, coveredBy, why) => tickets.finishCards(threadId, { by: coveredBy, why }),
    cardsBehind: tickets.cardsBehind,
    readTask,
    updateTask,
    openThreads,
    waitTarget: tasks.waitTargetOf,
    remember,
    asSaid: (quote, work) => said.run({ quote }, work),
    asChief: (reason, work) => said.run({ standIn: { by: "chief", reason } }, work),
    runAsked: acts.runAsked,
    startReview: reviews.start,
    takesReview: reviews.takes,
    holdsSetup: setupReads.holdsSetup,
    staleSetup,
    sentShow: show.sentResult,
    showStarted: show.started,
    whereTaskRuns: whereRuns,
    readFile: async (path) => {
      const { files } = await host.call("readFiles", { paths: [path] }, { hostId: await context.localHostId() });
      return files[0]?.text ?? null;
    },
    createRepo: async (repo) => {
      const hostId = await context.localHostId();
      await host.call("createRepo", repo, { hostId });
      return { hostId };
    },
    loginFor: (folder) => settings.loginFor(folder),
    landOnMain: (folder) => settings.landOnMain(folder),
    projectAt: (folder) => settings.projectAt(folder),
    crunchFolders: () => settings.crunchFolders(),
    handlers,
    modeOf,
    sessions: sessions.read,
    runAs,
    onSettingsChange: settings.onChange,
    startedAs,
    startTask: sessions.startTask,
    takeUp: sessions.takeUp,
    slackUnroutable: slack.unroutable,
    routeSlack: slack.routeToTask,
    brought: (threadId) => notifier.schedule(threadId),
    sentMoves,
    toldLeads: swarm.told,
    mute: (threadIds) => notifier.mute(threadIds),
    isDeferred: (threadId) => deferrals.isDeferred(threadId),
    ranks,
    mainHealth: () => mainHealth.all(),
    sessionCap: async () => (await settings.get()).sessionCap,
    goals,
    flow: () => flow.read(),
    usesOf: tokens.usesOf,
    session: {
      tools: [
        "visor_show",
        "visor_begin",
        "visor_ground",
        "visor_brief",
        "visor_intent",
        "visor_brainstorm",
        "visor_step",
        "visor_wait",
        "visor_rest",
        "visor_ask",
        "visor_go",
        "visor_act",
        "visor_question",
        "visor_link_repo",
        "visor_propose_plan",
        "visor_report_built",
        "visor_report_answer",
        "visor_finish",
        "visor_propose_pulls",
        "visor_review_comments",
        "visor_propose_replies",
        "visor_propose_message",
        "visor_checks_wait",
        "visor_decisions",
        "visor_reopen",
        "visor_switch",
        "visor_carry_over",
        "visor_context",
        ...REVIEW_TOOLS,
      ],
      instructions: SESSION_INSTRUCTIONS,
      leadTools: swarm.toolsOf,
    },
    runSession: routines.runSession,
    always: () => context.always(),
    keepWords: kernel.keepWords,
    notice,
    waitsOnBackground: sessions.waitsOnBackground,
    turnOf: sessions.turnOf,
    askReset: sessions.askReset,
    resetAsked: sessions.resetAsked,
    refreshPulls: async (threadId) => void (await pulls.refreshPulls(threadId, await requireTask(threadId))),
  });
  chief = theChief;
  theChief.begin();

  serveRpc(bb, rpcContract, { ...handlers, ...theChief.handlers });
  registerCli(bb, {
    name: "visor",
    summary: "Tasks: a thread's steps, decisions, artifacts and pull requests",
    commands: [
      ...tasks.commands,
      ...repos.commands,
      ...plan.commands,
      ...build.commands,
      ...pulls.commands,
      ...context.commands,
      ...kernel.commands,
      ...theChief.commands,
      ...decisions.commands,
      ...ranks.commands,
      ...tickets.commands,
      ...reviews.commands,
      ...goals.commands,
    ],
  });

  // The ranks heavy-suite reads are written at load, for what changed while the plugin was down.
  void ranks.republish();
  // A wait whose target was named while the plugin was not loaded takes its name now.
  void tasks.nameUnnamedWaits().catch((cause: unknown) => bb.log.warn(`the waits stored with no name not named: ${String(cause)}`));
  // A chief turn that ended while the plugin was down is handled once the sessions it missed are sent on: a session the
  // plugin sends on is not the chief's to be woken for. What the chief was told of since this load is its
  // next turn's: only a wake of an earlier millisecond can have been left.
  const beforeLoad = Date.now() - 1;
  void openThreads()
    .then(async (threadIds) => {
      // A session or the chief that ran before the tools took new names restarts once, before any is sent on.
      const chief = theChief.id();
      await sessions.restartForNewNames(chief ? [chief, ...threadIds] : threadIds).catch((cause: unknown) =>
        bb.log.error(`the sessions not restarted for the new tool names: ${String(cause)}`),
      );
      // The reads a session waits on start again: its task's record of the wait keeps it from being sent on meanwhile.
      void tickets.resumeReads(threadIds).catch((cause: unknown) => bb.log.error(`the ticket reads sessions wait on not started again: ${String(cause)}`));
      await sessions.sendMissed(threadIds);
      // A wait whose target changed while the plugin was not loaded got no event: it is read once now.
      await sessions.settleAll(threadIds);
      await swarm.startAll(threadIds);
      void tasks.allThreads().then(swarm.dropLeft).catch((cause: unknown) => bb.log.error(`the branches of landed swarms not read at load: ${String(cause)}`));
    })
    .then(() => theChief.turnEnded("the plugin's start", beforeLoad));
}
