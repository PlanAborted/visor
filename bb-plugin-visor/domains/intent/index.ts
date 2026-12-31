// The intent domain: how a task's intent is found. The session maps the interview with visor_intent, and the user
// answers its questions and agrees the intent on the Intent sheet (intent_answer, intent_agree). What each writer
// may change is in rules.ts; the reads of the interview are in read/interview.ts.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { briefInputSchema, changeRowSchema, criterionSchema, DraftState, groundingInputSchema, type HostClient, INTENT_ITEM, intentDraftSchema, itemKey, line, mappedBranchSchema, MAX_BRANCHES, MAX_CHANGE_ROWS, MAX_DRAFT_LINES, MAX_IDEAS, MAX_SCENES, MIN_CHANGE_ROWS, MIN_SCENES, Reaction, type Round, shownRoundSchema, taskSchema, understandingSchema, type GroundingSource, type Interview, PARENT, type RpcInput, type Task, type Ticket } from "../../model/index.js";
import { code, deciderOf, quoted, refuse, typedSince, USER_ANSWERED, type Kernel } from "../../kernel/index.js";
import { isAgreed, nextOf, ROUND_ONE, yesIsUsers } from "../../read/interview.js";
import { writeAgain } from "../../read/withdraw.js";
import type { Context } from "../context/index.js";
import { keptPrecedent, LookAct, PRECEDENT_RULE, type Decisions } from "../decisions/index.js";
import type { Settings } from "../settings/index.js";
import type { KeepPictures, Tasks } from "../tasks/index.js";
import type { Tickets } from "../tickets/index.js";
import { AGREED_BY_CHIEF, AGREED_BY_USER } from "../../read/interview.js";
import { brainstorms, draftLines, drawnOf, reactionSaid, roundNow, saidOf } from "../../read/brainstorm.js";
import { agreeDraft, endBrainstorm, react, reactInThread, showRound } from "./brainstorm.js";
import { agreeInPane, answerInPane, applyIntent } from "./rules.js";
import { mechanicRefusal } from "../../read/mechanic.js";
import { briefRefusal } from "../../read/brief.js";
import { answersRefusal, groundingRefusal, NO_GROUNDING, pictureOf, restsRefusal } from "../../read/grounding.js";
import { offRows, rowOf, rowsSaid } from "../../read/sheets.js";
import { figmaFrames, figmaRefusal } from "../../read/figma.js";
import { proposesAsking, triedRefusal } from "../../read/tried.js";

export { agreeDraft, endBrainstorm, react, reactInThread, showRound } from "./brainstorm.js";
export { agreeInPane, answerInPane, applyIntent, type Applied, type IntentInput } from "./rules.js";

/** The intent the user agreed, which a plan's or a step list's own line never replaces. */
export const agreedIntent = (task: Task) => (isAgreed(task.interview) ? (task.interview?.understanding?.purpose ?? null) : null);

/** How many parents up a ticket's epic can sit in Jira: a subtask's story, then the epic. */
const EPIC_DEPTH = 2;

export interface IntentDeps {
  said: Kernel["said"];
  notice: Kernel["notice"];
  readTask: Tasks["readTask"];
  updateTask: Tasks["updateTask"];
  requireTask: Tasks["requireTask"];
  interviewOf: Tasks["interviewOf"];
  updateInterview: Tasks["updateInterview"];
  saidToTask: Tasks["saidToTask"];
  remember: Decisions["remember"];
  precedents: Decisions["precedents"];
  quotableTickets: Tickets["quotableTickets"];
  storedReads: Tickets["storedReads"];
  describeCard: Tickets["describeCard"];
  host: HostClient;
  keepPictures: KeepPictures;
  wordsRefusalFor: Context["wordsRefusalFor"];
  projectOf: Settings["projectOf"];
}

export function createIntent(bb: BbPluginApi, deps: IntentDeps) {
  const { said, notice, readTask, updateTask, requireTask, interviewOf, updateInterview, saidToTask, remember, precedents, quotableTickets, storedReads, describeCard, host, keepPictures, wordsRefusalFor, projectOf } = deps;

  /**
   * Whether one of a task's tickets sits under one of the epics, its parent or its parent's parent, or why the
   * caller waits for a parent's read. called is the start of the tool call that asks.
   */
  async function underEpic(threadId: string, own: readonly Pick<Ticket, "links">[], epics: readonly string[], called: number): Promise<boolean | string> {
    let level = own.map((ticket) => ticket.links);
    for (let depth = 1; depth <= EPIC_DEPTH; depth++) {
      const parents = level.flatMap((links) => links.find((link) => link.relation === PARENT)?.key ?? []);
      if (parents.some((parent) => epics.includes(parent))) return true;
      if (depth === EPIC_DEPTH || parents.length === 0) return false;
      const reads = await storedReads(threadId, parents, parents, called);
      if (typeof reads === "string") return reads;
      level = parents.map((parent) => reads.get(parent)?.links ?? []);
    }
    return false;
  }

  /**
   * Why a grounding in a project that sets figmaEpics cannot stand yet, or null when it holds or the project sets
   * none: a task under one of those epics cites each Figma frame its tickets and their linked tickets link to.
   * called is the start of the tool call that asks.
   */
  async function figmaGroundingRefusal(threadId: string, own: readonly Pick<Ticket, "key" | "links">[], sources: readonly GroundingSource[], called: number): Promise<string | null> {
    const epics = (await projectOf(threadId))?.figmaEpics;
    if (!epics) return null;
    const under = await underEpic(threadId, own, epics, called);
    if (under === false) return null;
    if (typeof under === "string") return under;
    const linked = own.flatMap((ticket) => ticket.links.filter((link) => link.relation !== PARENT).map((link) => link.key));
    // Read again: a frame linked since the last read is one the grounding must cite.
    const keys = [...own.map((ticket) => ticket.key), ...linked];
    const reads = await storedReads(threadId, keys, keys, called);
    if (typeof reads === "string") return reads;
    const storage = await bb.sdk.threads.storageLocation({ threadId });
    return figmaRefusal(figmaFrames([...reads.values()].flatMap((read) => read.urls)), sources, storage.storageRootPath);
  }

  bb.agents.registerTool({
    name: "visor_ground",
    description: `Record what the brief and every question rest on, before the brief, in any task: a change or an answer, in any repo or project. Never infer: open each source and look at it.\n- sources: each thing you opened, with what it shows (seen). A ticket by its key, read through the tracker. A file by its absolute path: code, config, a doc, a design export. A page by its web address, with image, the absolute path of a screenshot you took of it.\n- consumers: who or what uses the task's outcome (an app, a screen, a partner, a person, another ticket), how it reaches them (via), and the sources you opened for each. Follow every link and dependency both ways; use a sub-agent when the chain spans repos. The task's own ticket alone grounds no consumer.\n- facts: how it works today, end to end, each with its sources.\n- end: the person at the end of the chain, what they see or get today and after the task, with its sources.\n- dismissed: a ticket linked to the task's tickets (both ways, or its parent) that uses none of the outcome, with why. Every linked ticket is cited as a source or dismissed.\nCalled again, it replaces the grounding.`,
    presentation: { label: { pending: "Recording what the brief rests on", completed: "Recorded what the brief rests on" } },
    parameters: groundingInputSchema,
    async execute(input, { threadId }) {
      const task = await readTask(threadId);
      const mechanic = mechanicRefusal(task);
      if (mechanic) return refuse(mechanic);
      if (!task) return refuse("No task yet. Name it with visor_begin first.");
      // The task's own tickets are read again: a ticket linked since the last read is one the grounding must account for.
      const called = Date.now();
      const cited = input.sources.flatMap((source) => (source.kind === "ticket" ? [source.ref] : []));
      const reads = await storedReads(threadId, [...task.keys, ...cited], task.keys, called);
      if (typeof reads === "string") return refuse(reads);
      const own = task.keys.map((key) => ({ key, links: reads.get(key)?.links ?? [] }));
      const record = groundingRefusal(input, own);
      if (record) return refuse(record);
      const figma = await figmaGroundingRefusal(threadId, own, input.sources, called);
      if (figma) return refuse(figma);
      // A file source may be a folder the session opened; a page's screenshot is a file.
      const files = input.sources.flatMap((source) => (source.kind === "file" ? [source.ref] : []));
      const images = input.sources.flatMap((source) => (source.kind === "page" && source.image ? [source.image] : []));
      if (files.length + images.length > 0) {
        const storage = await bb.sdk.threads.storageLocation({ threadId });
        const unseen = async (paths: string[], folders: boolean) => (paths.length > 0 ? (await host.call("unseenFiles", { paths, folders }, { hostId: storage.hostId })).missing : []);
        const missing = [...(await unseen(files, true)), ...(await unseen(images, false))];
        if (missing.length > 0) return refuse(`Not found, or empty, on the thread's machine: ${missing.join(", ")}. Cite a file or folder you opened, and save a page's screenshot before you cite it.`);
      }
      await keepPictures(threadId, input.sources.flatMap((source) => pictureOf(source) ?? []));
      await updateTask(threadId, (latest) => ({ ...latest, grounding: { ...input, at: Date.now() } }));
      return "The grounding is recorded. Write the brief with visor_brief: what the end person sees today and after, in the words its sources use.";
    },
  });

  bb.agents.registerTool({
    name: "visor_brief",
    description: `Write what the task is about, once, after you grounded the task with visor_ground and before any question: the user reads it at the top of the task's page, and the chief reads it to explain the task. Write it for a reader who knows nothing of the ticket, in the words a non-engineer follows (the /explain register).\n- problem: the problem as the person at the end of the chain sees it.\n- build: what the task builds or finds.\n- where: the epic, the screen with its Figma link, and the tickets before and after this one; leave out what the task has none of.\n- words: the words your questions use, each with a short meaning. Where the workspace keeps a CONTEXT.md, read it first: each word is one of its terms, and a name you found in code or in a ticket's title is none. The plugin refuses a word it lacks, and a word that looks like code in the brief.\n- links: the ticket, the epic, the designs.\n- revision: why you write it again, on a second call; null on the first.`,
    presentation: { label: { pending: "Writing the brief", completed: "Wrote the brief" } },
    parameters: briefInputSchema.extend({ revision: line.nullable().default(null) }),
    async execute({ revision, ...input }, { threadId }) {
      const task = await readTask(threadId);
      const mechanic = mechanicRefusal(task);
      if (mechanic) return refuse(mechanic);
      if (!task) return refuse("No task yet. Name it with visor_begin first.");
      if (!task.grounding) return refuse(NO_GROUNDING);
      const words = await wordsRefusalFor(threadId, { words: input.words.map((each) => each.word), texts: [input.problem, input.build, ...input.words.map((each) => each.meaning)] });
      if (words) return refuse(words);
      if (task.brief && revision === null) {
        return refuse(`The brief is written already (v${task.brief.version}). To write it again, say why in revision: the user sees it.`);
      }
      const written = await updateTask(threadId, (latest) => ({
        ...latest,
        brief: { ...input, version: (latest.brief?.version ?? 0) + 1, revision: latest.brief ? revision : null, at: Date.now() },
      }));
      const card = await describeCard(threadId);
      return [`The brief v${written.brief?.version ?? 1} is at the top of the task's page. Go on with the task.`, card].filter(Boolean).join("\n");
    },
  });

  bb.agents.registerTool({
    name: "visor_intent",
    description:
      `Record how the task's intent is found, before the task is sized and whenever a question about what the user means opens later. The user answers the questions in the Intent stage, one after the other, while you keep the tree right: each answer reaches you as a notice. One call records any of these, applied in this order.\n- ask: the user's or the ticket's own words, word for word; for a long ticket, the sentences that ask. The first call gives it.\n- criteria: with an ask on a ticket, each acceptance criterion as you restate it (line), the ticket it comes from (key), the ticket's own words it restates (quote, found in the ticket as read), and the fields or things it asks for (terms). A line the ticket does not hold (from grooming, Figma or another ticket) is no criterion: map it as a question of the user's. A term the ticket's payload or scope leaves out, while they name its siblings, is a conflict: map it as a question of the user's with id conflict-<term>.\n- asStated: true when two careful readers of the ask would build the same thing. It holds no branch, and the task is sized at once.\n- branches: the decisions of the design tree, in the order the user should meet them. Each has an id, a title of a few words, its question, why you ask (what the answer decides), plain and changes on a question of the user's (the question in plain words a non-engineer follows, with the brief's words, and changes: one row per answer, { answer, effect: what it changes for the product's users or the teams building on it, rests: the ids among the question's rests of what shows this answer, such as its mock, isTake: true on the one row your take gives, replaces: true on a row that changes what the precedent decided }, two to four), your take (worded so a yes accepts it), the branches it dependsOn, on a question of the user's the ids of the grounding's facts, consumers or sources it rests on (rests: what the user needs to answer it, and never what those facts answer already), its precedent on a question of the user's (${PRECEDENT_RULE}), and whose it is: user for a decision, session for a fact you find; on a question that proposes asking a person (the PO, a colleague, a partner), tried and whyNot: what you tried to settle the fact yourself and why that cannot, or why it asks no fact. A branch given again is rewritten: it opens again, and an answer it held is asked again.\n- keep: open questions whose take still holds after an answer in the user's own words, or a fact, given since you wrote it. Until you keep or rewrite it, the question is off on the sheet, after the questions the user can answer now.\n- drop: open questions that no longer apply, each with why in one line; the user sees why.\n- settled: a fact you found, with where you read it. It settles a branch that is yours (whose: session), never a decision of the user's, which stays theirs for good.\n- answers: an answer the user typed in the thread instead of on the sheet, as you read it, with their words that say it as quote; the plugin checks them against what they wrote since the question was written. When they pick a row, answer is that row's, word for word; ownWords true says they pick none. Answers given on the sheet are recorded already.\n- understanding: the intent written back: its purpose, how the user judges it done, what they do not want, who else it touches. Write it after the last answer: one written before stands for nothing, as every answer changes the tree.\n- agreed: the user's own words saying the understanding is right, exactly as they typed them in the thread after it was written. A yes pressed on the sheet is recorded already.\nThe answer says what to do next. A choice between named options of what the user means is a branch, its options the changes rows; every other decision of the user's is a visor_ask.`,
    presentation: { label: { pending: "Recording the intent", completed: "Recorded the intent" } },
    parameters: z.object({
      ask: z.string().trim().min(1).nullable().default(null),
      criteria: z.array(criterionSchema).max(20).nullable().default(null),
      asStated: z.boolean().default(false),
      branches: z
        .array(
          mappedBranchSchema
            .extend({ title: line, why: line, changes: z
                .array(changeRowSchema)
                .max(MAX_CHANGE_ROWS)
                .nullable()
                .default(null)
                .describe(`One row per answer, { answer, effect, rests?, isTake? }: at least ${MIN_CHANGE_ROWS} rows and at most ${MAX_CHANGE_ROWS} rows.`),
            })
            .refine((branch) => branch.whose === "session" || (branch.plain !== null && branch.changes !== null), {
              message: "A question of the user's gives plain (the question in plain words) and changes (what each answer changes for the product's users or the teams building on it).",
            })
            .refine((branch) => branch.changes === null || branch.changes.length >= MIN_CHANGE_ROWS, {
              message: `changes holds one row per answer, { answer, effect: what it changes }, and at least ${MIN_CHANGE_ROWS} rows: a question with one outcome asks nothing.`,
              path: ["changes"],
            }),
        )
        .max(20)
        .default([])
        .describe(`The branches to map or map again, at most 20 a call: the task's whole tree holds at most ${MAX_BRANCHES} branches.`),
      keep: z.array(z.string().trim().min(1)).max(20).default([]),
      drop: z.array(z.object({ id: z.string().trim().min(1), why: line })).max(20).default([]),
      settled: z.array(z.object({ id: z.string().trim().min(1), answer: z.string().trim().min(1) })).max(20).default([]),
      answers: z
        .array(z.object({ id: z.string().trim().min(1), answer: z.string().trim().min(1), quote: z.string().trim().min(2), ownWords: z.boolean().default(false) }))
        .max(20)
        .default([]),
      understanding: understandingSchema.nullable().default(null),
      agreed: z.string().trim().min(1).nullable().default(null),
    }),
    async execute(input, { threadId }) {
      const task = await readTask(threadId);
      const mechanic = mechanicRefusal(task);
      if (mechanic) return refuse(mechanic);
      const noBrief = briefRefusal(task);
      if (noBrief) return refuse(noBrief);
      if (task && task.interview === null && brainstorms(task)) return refuse(ROUND_ONE);
      const shown = [
        ...input.branches.flatMap((branch) => [branch.title, branch.plain, branch.question, branch.why, ...(branch.changes ?? []).flatMap((row) => [row.answer, row.effect]), branch.take]),
        ...(input.understanding ? [input.understanding.purpose, ...input.understanding.done, ...input.understanding.notWanted, ...input.understanding.touches] : []),
      ].filter((text): text is string => text !== null);
      const words = await wordsRefusalFor(threadId, { texts: shown });
      if (words) return refuse(words);
      for (const branch of input.branches) {
        const asking = proposesAsking([branch.question, branch.plain, branch.take, ...(branch.changes ?? []).flatMap((row) => [row.answer, row.effect])]);
        const untried = asking ? triedRefusal(`Question ${branch.id}`, branch.tried, branch.whyNot) : null;
        if (untried) return refuse(untried);
      }
      for (const branch of input.branches.filter((each) => each.whose === "user")) {
        const unrested = restsRefusal(task?.grounding ?? null, branch.rests, `Question ${branch.id}`) ?? answersRefusal(task?.grounding ?? null, branch);
        if (unrested) return refuse(unrested);
      }
      const unread = await precedents.refusal(
        threadId,
        LookAct.Question,
        input.branches
          .filter((each) => each.whose === "user")
          .map(({ question, changes, precedent }) => ({ question, options: (changes ?? []).map((row) => row.answer), precedent, replaces: (changes ?? []).some((row) => row.replaces) })),
      );
      if (unread) return refuse(unread);
      // Only what the user typed in this task's own thread, after a moment, answers what was written then.
      // What they wrote to another thread, the chief's included, is about something else.
      const before = await interviewOf(threadId);
      for (const given of input.answers) {
        const branch = before?.branches.find((each) => each.id === given.id);
        // A question written in this same call was never in front of the user: nothing they typed answers it.
        // One carried over from an older plugin has no time it was written: the user answers it in the pane.
        if (!branch || branch.at === 0 || input.branches.some((mapped) => mapped.id === given.id)) {
          return refuse(`Question ${given.id} was not written before this call: the user cannot have answered it. Map it, and let them answer.`);
        }
        if (!quoted(await typedSince(bb, threadId, branch.at), given.quote, true)) {
          return refuse(`The quote for ${given.id} is not in what the user typed in this thread since that question was written. Quote their own words exactly; an answer they gave in the Intent stage is recorded already.`);
        }
        if (!given.ownWords && offRows(branch, given.answer)) {
          return refuse(`An answer to ${given.id} changes an earlier decision, and yours is no row's: give answer as the row the user's words pick, word for word (${rowsSaid(branch)}), or ownWords true when they pick none.`);
        }
      }
      if (input.agreed && !(before?.statedAt != null && quoted(await typedSince(bb, threadId, before.statedAt), input.agreed, true))) {
        return refuse("That quote is not in what the user typed in this thread after the understanding was written. Quote their own words exactly, or wait for them; a yes pressed on the sheet is recorded already.");
      }
      // Quotes being written meet the ticket as read again now (storedReads); criteria held from before meet it as last read.
      const writing = input.ask !== null || input.criteria !== null;
      const tickets = task && (writing || (before?.criteria.length ?? 0) > 0) ? await quotableTickets(threadId, task, writing) : [];
      if (typeof tickets === "string") return refuse(tickets);
      type Reply = string | ReturnType<typeof refuse>;
      const named = { ...input, branches: input.branches.map((branch) => ({ ...branch, precedent: keptPrecedent(branch.precedent) })) };
      let written = null as Interview | null;
      const reply = await updateInterview<Reply>(threadId, (current) => {
        // The quotes were checked against the interview as it stood a moment ago: a question rewritten since is not the one they answered.
        const moved = input.answers.find((given) => current?.branches.find((each) => each.id === given.id)?.at !== before?.branches.find((each) => each.id === given.id)?.at);
        if (moved) return { interview: null, out: refuse(`Question ${moved.id} changed while you recorded its answer: read the interview again with visor_show.`) };
        if (input.agreed && (current?.statedAt ?? null) !== (before?.statedAt ?? null)) {
          return { interview: null, out: refuse("The understanding was written again while you recorded the yes: it is not the one the user agreed.") };
        }
        const applied = applyIntent(current, named, Date.now(), tickets);
        if (applied.refusal !== null) return { interview: null, out: refuse(applied.refusal) };
        written = applied.interview;
        return { interview: applied.interview, out: nextOf(applied.interview) };
      });
      // A question written again withdraws what waited from a later phase; an agreement asks for it to be written again.
      const after = task && typeof reply === "string" ? await readTask(threadId) : null;
      const again = task && after ? writeAgain(after, input.agreed ? null : task) : null;
      const told = typeof reply === "string" && again ? `${reply}\n${again}` : reply;
      // What the user said in the thread is their decision as much as a press in the pane.
      if (written && task) {
        const interview: Interview = written;
        const answers = await Promise.all(
          input.answers.map(async (given) => {
            const branch = interview.branches.find((each) => each.id === given.id);
            return {
              item: itemKey("branch", given.id),
              kind: "intent" as const,
              question: branch?.question ?? given.id,
              choice: given.answer,
              replaces: await precedents.replacedWith({ answer: branch && rowOf(branch, given.answer), precedent: branch?.precedent ?? null, by: "user", threadId, item: itemKey("branch", given.id) }),
              source: `Said in the task's thread: "${given.quote}"`,
            };
          }),
        );
        await remember(threadId, task, [
          ...answers,
          ...(input.agreed
            ? [{ item: INTENT_ITEM, kind: "intent" as const, question: `The intent: ${interview.understanding?.purpose ?? ""}`, choice: "Agreed", source: `Said in the task's thread: "${input.agreed}"` }]
            : []),
        ]);
        const card = await describeCard(threadId);
        if (card && typeof told === "string") return `${told}\n${card}`;
      }
      return told;
    },
  });

  bb.agents.registerTool({
    name: "visor_brainstorm",
    description: `Find what the user wants by showing them possibilities, when their ask asks to see what is possible or holds no clear picture yet (the run-task skill's stages/brainstorm.md). It stands in for visor_intent's questions. The user reacts to a whole round at once, on the Intent stage's sheet or in this thread, and you draw the next round from what they said.\n- ask: the user's own words, word for word. The first call gives it.\n- reaction: what the user typed in this thread on the last round, as quote, exactly as they wrote it, whole; the plugin checks it. A reaction given on the sheet is recorded already.\n- round: the scenes to show. title: what they are all about, as the sheet's heading. why: one line on what they come from. scenes: ${MIN_SCENES} to ${MAX_SCENES} drawn possibilities, each with a name the user can say back, moment (who, when, what happens, from a real day), picture (the absolute path of the image you drew, which you opened and looked at), possible (what it makes possible) and couldFail (why it could fail). ideas: up to ${MAX_IDEAS} smaller ones, a name and one moment each, which the user can ask you to draw. Mark none as the best: a taste has no recommended answer.\n- draft: from round two on, with every round: what the user wants so far, written from their reactions, which they correct or agree under the scenes. purpose: one sentence on what the scenes they liked share. lines: at most ${MAX_DRAFT_LINES} of each state, wanted, ruledOut or open, each said once and with what it comes from: scene (the name of the scene they reacted to) or quote (their own words, exactly, wherever they wrote them to this task: here, through the chief, in its ask or on a sheet). A wanted or ruledOut line with neither is refused, and silence on a scene is no reaction: what they said nothing of stands under open, or is left out. With nothing left to draw, give the draft alone, with no round; given alone while a round waits, it replaces that round's draft and its scenes stay.\n- agreed: when the user agreed the draft in this thread, their own words saying it, exactly. A yes pressed on the sheet is recorded already.\n- ends: when the user asks for no brainstorm in this thread ('no, just build X'), their own words saying it, exactly: it ends, and visor_intent takes what they want.\nA round shown before the user reacted to the last one replaces it. After it, end your turn: a round that waits is the user's.`,
    presentation: { label: { pending: "Showing possibilities", completed: "Showed possibilities" } },
    parameters: z.object({
      ask: z.string().trim().min(1).nullable().default(null),
      reaction: z.object({ quote: z.string().trim().min(1) }).nullable().default(null),
      round: shownRoundSchema.nullable().default(null),
      draft: intentDraftSchema.nullable().default(null),
      agreed: z.object({ quote: z.string().trim().min(1) }).nullable().default(null),
      ends: z.object({ quote: z.string().trim().min(1) }).nullable().default(null),
    }),
    async execute({ ask, reaction, round, draft, agreed, ends }, { threadId }) {
      const task = await readTask(threadId);
      const refusal = mechanicRefusal(task) ?? briefRefusal(task);
      if (refusal) return refuse(refusal);
      if (!task) return refuse("No task yet. Name it with visor_begin first.");
      if (task.part) return refuse("A part of a swarm builds what its split says, and brainstorms nothing.");
      if (ends) {
        if (round || draft || reaction || agreed) return refuse("Record ends alone: the brainstorm is over on the user's word.");
        if (!brainstorms(task)) return refuse("No brainstorm runs here.");
        if (!quoted(await typedSince(bb, threadId, roundNow(task.interview)?.round.shownAt ?? 0), ends.quote, true)) return refuse("That quote is not in what the user typed in this thread since the last round: only their own words end a brainstorm.");
        // A yes pressed while the words were read ended it first, and stands.
        const refusal = task.interview && (await updateInterview<string | null>(threadId, (current) => {
          const ended = endBrainstorm(current, Date.now());
          return { interview: ended.interview, out: ended.refusal };
        }));
        if (refusal) return refuse(refusal);
        await updateTask(threadId, (latest) => ({ ...latest, asked: latest.asked && { ...latest.asked, brainstorm: false } }));
        return "The brainstorm ended on the user's word. Record what they want with visor_intent: their words as the ask, as stated or with the questions it leaves open.";
      }
      if (agreed && (round || draft || reaction)) return refuse("The user agrees the draft as they read it: record agreed alone.");
      if (!round && !draft && !reaction && !agreed) return refuse("Give a round to show, the draft, or the user's reaction to the last one.");
      const shown = [
        ...(round ? [round.title, round.why, ...round.scenes.flatMap((scene) => [scene.name, scene.moment, scene.possible, scene.couldFail]), ...round.ideas.flatMap((idea) => [idea.name, idea.moment])] : []),
        ...(draft ? [draft.purpose, ...draft.lines.map((line) => line.text)] : []),
      ];
      const words = await wordsRefusalFor(threadId, { texts: shown.filter((text) => text !== null) });
      if (words) return refuse(words);
      if (round) {
        const storage = await bb.sdk.threads.storageLocation({ threadId });
        const { missing } = await host.call("unseenFiles", { paths: round.scenes.map((scene) => scene.picture), folders: false }, { hostId: storage.hostId });
        if (missing.length > 0) return refuse(`Not found, or empty, on the thread's machine: ${missing.join(", ")}. Draw each scene's picture and look at it before you show it.`);
        await keepPictures(threadId, round.scenes.map((scene) => scene.picture));
      }
      const last = roundNow(await interviewOf(threadId));
      const typed = reaction || agreed ? await typedSince(bb, threadId, last?.round.shownAt ?? 0) : [];
      if (agreed) {
        if (!last || !quoted(typed, agreed.quote, true)) return refuse("That quote is not in what the user typed in this thread since the draft was shown. Quote their own words exactly, or wait for them; a yes pressed on the sheet is recorded already.");
        const open = await agree(threadId, last.round.shownAt, agreed.quote);
        return open.refusal !== null ? refuse(open.refusal) : [open.next, ...open.lines].join("\n");
      }
      for (const { text, quote } of draft?.lines ?? []) {
        if (quote !== null && !(await saidToTask(threadId, task, quote, true))) {
          return refuse(`The quote under "${text}" is not in what the user wrote to this task: here, through the chief, in the ask, on a card or on a sheet. Quote their own words exactly, or name the scene they reacted to.`);
        }
      }
      if (reaction && !(last && quoted(typed, reaction.quote, true))) {
        return refuse("That quote is not in what the user typed in this thread since the last round was shown. Quote their own words exactly, or wait for them; a reaction given on the sheet is recorded already.");
      }
      // The whole message is their reaction: a part of it could leave out what they set as a condition.
      const message = reaction && (typed.filter((text) => quoted([text], reaction.quote, true)).at(-1) ?? reaction.quote);
      type Reply = string | ReturnType<typeof refuse>;
      let reacted = null as Round | null;
      const reply = await updateInterview<Reply>(threadId, (current) => {
        if (reaction && roundNow(current)?.round.shownAt !== last?.round.shownAt) return { interview: null, out: refuse("The round changed while you recorded the reaction: read it again with visor_show.") };
        const now = Date.now();
        const heard = message ? reactInThread(current, message, now) : null;
        if (heard && heard.refusal !== null) return { interview: null, out: refuse(heard.refusal) };
        const held = heard ? heard.interview : current;
        reacted = heard ? (roundNow(held)?.round ?? null) : null;
        const applied = round || draft ? showRound(held, ask, round, draft, now) : null;
        if (applied && applied.refusal !== null) return { interview: null, out: refuse(applied.refusal) };
        const interview = applied ? applied.interview : held;
        return interview ? { interview, out: nextOf(interview) } : { interview: null, out: refuse("No round was shown yet.") };
      });
      if (reaction && reacted && typeof reply === "string") await rememberReaction(threadId, task, reacted, `Said in the task's thread: "${message}"`);
      return reply;
    },
  });

  const rememberReaction = (threadId: string, task: Task, round: Round, source?: string) =>
    remember(threadId, task, [{ item: itemKey("round", round.shownAt), kind: "intent", question: round.title, choice: saidOf(round), ...(source ? { source } : {}) }]);

  /** The user's yes to the draft: the intent stands agreed and the brainstorm ends. What the session hears of it, or why it is refused. */
  async function agree(threadId: string, shownAt: number, quote?: string): Promise<{ refusal: string } | { refusal: null; next: string; lines: string[] }> {
    const { refusal, round } = await updateInterview<{ refusal: string | null; round: Round | null }>(threadId, (current) => {
      const applied = agreeDraft(current, shownAt, Date.now(), quote);
      if (applied.refusal !== null) return { interview: null, out: { refusal: applied.refusal, round: null } };
      return { interview: applied.interview, out: { refusal: null, round: roundNow(applied.interview)!.round } };
    });
    if (refusal !== null || round === null) return { refusal: refusal ?? "No draft waits for the user." };
    const task = await requireTask(threadId);
    await remember(threadId, task, [
      { item: itemKey("round", round.shownAt), kind: "intent", question: `The intent: ${round.draft?.purpose ?? ""}`, choice: "Agreed", ...(quote ? { source: `Said in the task's thread: "${quote}"` } : {}) },
    ]);
    const card = await describeCard(threadId);
    const open = draftLines(round, DraftState.open).map((line) => line.text);
    return {
      refusal: null,
      next: afterYes(task),
      lines: [...(open.length > 0 ? [`Still open, for you to settle with what you propose next, never as a question of what they want: ${open.join("; ")}.`] : []), ...(card ? [card] : [])],
    };
  }

  /** What follows an agreed intent: what a step back withdrew is written again first, a started work goes on, and a new one is sized. */
  const afterYes = (task: Task): string => writeAgain(task, null) ?? (task.steps.length > 0 || task.plan ? "Go on with the work, on the intent as it now stands." : "Size the task.");

  const handlers = {
    /** The user's yes to the draft of a brainstorm. No chief path reaches it, as to a reaction. */
    brainstorm_agree: async ({ threadId, round }: RpcInput<"brainstorm_agree">) => {
      if (deciderOf(said) !== "user") throw new Error("Only the user agrees what a brainstorm found");
      const agreed = await agree(threadId, round);
      if (agreed.refusal !== null) throw new Error(agreed.refusal);
      await notice(threadId, { title: "The user agreed what they want", lines: agreed.lines, next: agreed.next }, { mode: "steer-if-active" });
      return requireTask(threadId);
    },
    // The user's reaction to a round of scenes. No chief path reaches it: what the user likes is theirs to say.
    brainstorm_react: async ({ threadId, round: shownAt, reactions, words }: RpcInput<"brainstorm_react">) => {
      if (deciderOf(said) !== "user") throw new Error("Only the user reacts to a scene");
      const { round, number } = await updateInterview(threadId, (current) => {
        const applied = react(current, shownAt, reactions, words, Date.now());
        if (applied.refusal !== null) throw new Error(applied.refusal);
        return { interview: applied.interview, out: roundNow(applied.interview)! };
      });
      await rememberReaction(threadId, await requireTask(threadId), round);
      const silent = drawnOf(round).filter((scene) => scene.reaction === Reaction.none).map((scene) => scene.name);
      await notice(
        threadId,
        {
          title: `The user reacted to round ${number}`,
          lines: [
            ...round.scenes.map(reactionSaid).filter((each) => each !== null),
            ...(round.words ? [`In their own words: ${round.words}`] : []),
            ...(silent.length > 0 ? [`They pressed nothing on ${silent.join(", ")}: that rules nothing out.`] : []),
          ],
          next: `Draw round ${number + 1} from it, and show it with visor_brainstorm.`,
        },
        { mode: "steer-if-active" },
      );
      return (await readTask(threadId)) ?? taskSchema.parse({});
    },
    // The user's presses in the interview: recorded at once, so the pane moves on with no turn of the session,
    // and told to the session in its running turn, so it keeps the rest of the tree right behind them.
    intent_answer: async ({ threadId, id, at, words }: RpcInput<"intent_answer">) => {
      const held = await readTask(threadId);
      const before = (await interviewOf(threadId))?.branches.find((each) => each.id === id);
      const by = deciderOf(said);
      if (by !== "user" && before && offRows(before, words)) {
        throw new Error(`An answer to ${id} changes an earlier decision: give words as one row's answer, word for word (${rowsSaid(before)}), or bring the user the question.`);
      }
      const replaces = await precedents.replacedWith({ answer: before && rowOf(before, words), precedent: before?.precedent ?? null, by, threadId, item: itemKey("branch", id) });
      const { branch, resting } = await updateInterview(threadId, (current) => {
        const asked = current?.branches.find((each) => each.id === id);
        if (at !== undefined && asked && asked.at !== at) throw new Error("Claude rewrote this question since you read it: read it again, then answer");
        const applied = answerInPane(current, id, words, Date.now(), deciderOf(said));
        if (applied.refusal !== null) throw new Error(applied.refusal);
        // The questions an answer bears on: a changed answer can leave theirs, given for the old one, out of date.
        const later = applied.interview.branches.filter((each) => each.dependsOn.includes(id) && each.state !== "dropped");
        return { interview: applied.interview, out: { branch: applied.interview.branches.find((each) => each.id === id), resting: later } };
      });
      const byChief = said.getStore()?.standIn?.reason;
      if (branch) {
        const task = await requireTask(threadId);
        await remember(threadId, task, [{ item: itemKey("branch", branch.id), kind: "intent", question: branch.question, choice: branch.answer ?? "", recommended: words === null, note: words, replaces }]);
      }
      // An answer can open an agreed intent again: the card then shows the Done when the record holds now.
      const card = await describeCard(threadId);
      await notice(
        threadId,
        {
          title: `${byChief !== undefined ? "The chief answered" : USER_ANSWERED}: ${branch?.title ?? id}`,
          lines: [
            ...(byChief !== undefined ? [`The chief answered in the user's place, under their Automatic switch (${byChief}).`] : []),
            `The answer: ${branch?.answer ?? ""}`,
            ...(card ? [card] : []),
            // A changed answer opens the intent again: what waited from a later phase is withdrawn.
            ...[writeAgain((await readTask(threadId)) ?? taskSchema.parse({}), held)].filter((line) => line !== null),
          ],
          ...(resting.length > 0
            ? { next: `It bears on ${resting.map((each) => `${code(each.id)} (${each.state})`).join(", ")}: keep, rewrite or drop each, and ask again an answer it changes.` }
            : {}),
        },
        { mode: "steer-if-active" },
      );
      return (await readTask(threadId)) ?? taskSchema.parse({});
    },
    intent_agree: async ({ threadId, statedAt }: RpcInput<"intent_agree">) => {
      const byChief = said.getStore()?.standIn?.reason;
      await updateInterview(threadId, (current) => {
        if (byChief !== undefined && yesIsUsers(current)) throw new Error("Only the user agrees what a brainstorm found");
        const applied = agreeInPane(current, statedAt, Date.now(), byChief !== undefined ? AGREED_BY_CHIEF : AGREED_BY_USER);
        if (applied.refusal !== null) throw new Error(applied.refusal);
        return { interview: applied.interview, out: null };
      });
      const sized = await readTask(threadId);
      // A plan or a later ask withdrawn while the intent was asked again is written again first.
      const next = sized ? afterYes(sized) : "Size the task.";
      if (sized) {
        await remember(threadId, sized, [{ item: INTENT_ITEM, kind: "intent", question: `The intent: ${sized.interview?.understanding?.purpose ?? ""}`, choice: "Agreed" }]);
      }
      const card = await describeCard(threadId);
      await notice(
        threadId,
        {
          title: byChief !== undefined ? "The chief agreed the intent" : "The user agreed the intent",
          lines: [...(byChief !== undefined ? [`The chief agreed it in the user's place, under their Automatic switch (${byChief}).`] : []), ...(card ? [card] : [])],
          next,
        },
        { mode: "steer-if-active" },
      );
      return (await readTask(threadId)) ?? taskSchema.parse({});
    },
  };

  return { handlers };
}
