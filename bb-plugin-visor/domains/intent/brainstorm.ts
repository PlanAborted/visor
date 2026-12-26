// The brainstorm's rules in code: what the session shows, and what the user's reaction writes. Two writers share the
// record, as in the interview (rules.ts): the session shows a round, and the user reacts to it on its sheet or in the
// thread's words. No reaction is ever the session's own: it passes on only words the caller found in the thread.
import { type DraftLine, DraftState, type IntentDraft, MAX_DRAFT_LINES, Reaction, type Interview, type Round, type ShownRound } from "../../model/index.js";
import { AGREED_BY_USER, isAgreed } from "../../read/interview.js";
import { agreeable, brainstormRuns, draftLines, roundNow, sceneNamed, waitingRound } from "../../read/brainstorm.js";
import { refused, type Applied } from "./rules.js";

/** One press on a scene, by the scene's name. */
export interface ScenePress {
  name: string;
  reaction: Reaction;
}

/** The first name two scenes share, whatever their capitals: a reaction names its scene. */
function sharedName(round: ShownRound): string | null {
  const seen = new Set<string>();
  for (const { name } of [...round.scenes, ...round.ideas]) {
    const key = name.toLowerCase();
    if (seen.has(key)) return name;
    seen.add(key);
  }
  return null;
}

/** The interview with its last round changed. */
function withLast(interview: Interview, round: Round): Interview {
  const rounds = interview.brainstorm?.rounds ?? [];
  return { ...interview, brainstorm: { endedAt: null, ...interview.brainstorm, rounds: [...rounds.slice(0, -1), round] } };
}

/** The heading of a round that shows the draft alone. */
const DRAFT_TITLE = "Is this what you want?";
/** What becomes of a question a brainstorm takes the place of. */
const DRAWN_INSTEAD = "Claude shows possibilities instead of asking it.";

/** The reactions that carry a line of each state. A silent scene carries none: it can only stand open. */
const CARRIES: Record<Exclude<DraftState, "open">, readonly Reaction[]> = { wanted: [Reaction.more, Reaction.mix], ruledOut: [Reaction.not] };
const STATE_SAID: Record<DraftState, string> = { wanted: "Wanted", ruledOut: "Ruled out", open: "Still open" };

/** Why a line of the draft does not rest on what the user said; null when it does. The caller checked each quote. */
function lineRefusal(interview: Interview, line: DraftLine): string | null {
  const named = `"${line.text}" under ${STATE_SAID[line.state]}`;
  const scene = line.scene === null ? null : sceneNamed(interview, line.scene);
  if (line.scene !== null && !scene) return `${named} names ${line.scene}, which no round shows: give the scene's own name.`;
  if (line.state === DraftState.open || line.quote !== null) return null;
  if (!scene) return `${named} comes from nothing the user said. Give the scene they reacted to, or quote their own words; else put it under open, or leave it out.`;
  if (scene.reaction === Reaction.none) return `${named} rests on ${scene.name}, and the user said nothing of it: silence is no reaction. Put it under open, or leave it out.`;
  if (scene.picture === null) return `${named} rests on ${scene.name}, which the user only asked to see drawn. Put it under open, or quote their own words.`;
  if (!CARRIES[line.state].includes(scene.reaction)) return `${named} says the reverse of what the user pressed on ${scene.name}.`;
  return null;
}

function draftRefusal(interview: Interview, draft: IntentDraft): string | null {
  for (const state of Object.values(DraftState)) {
    if (draftLines({ draft }, state).length > MAX_DRAFT_LINES) return `${STATE_SAID[state]} holds more than ${MAX_DRAFT_LINES} lines: join those that say one thing, and keep what matters most.`;
  }
  return draft.lines.map((line) => lineRefusal(interview, line)).find((refusal) => refusal !== null) ?? null;
}

/**
 * The session's round, shown to the user, or why it is refused. A round they did not react to yet is replaced: they see
 * one round at a time. `ask` starts the record of a task that holds none. From round two on the draft of what they want
 * stands under the scenes, or alone, with no new scene. Questions still open are dropped: the rounds ask in their place.
 */
export function showRound(current: Interview | null, ask: string | null, shown: ShownRound | null, draft: IntentDraft | null, now: number): Applied {
  if (!current && ask === null) return refused("Give the ask first: the user's own words, word for word, in ask.");
  if (current && isAgreed(current)) return refused("The intent is agreed already. A question that opens later about what the user means goes through visor_intent.");
  const shared = shown && sharedName(shown);
  if (shared) return refused(`Two scenes are called ${shared}: give each a name of its own, as the user says it back.`);
  const round: Round = {
    title: shown?.title ?? DRAFT_TITLE,
    why: shown?.why ?? null,
    scenes: [
      ...(shown?.scenes ?? []).map((scene) => ({ ...scene, reaction: Reaction.none })),
      ...(shown?.ideas ?? []).map((idea) => ({ ...idea, picture: null, possible: null, couldFail: null, reaction: Reaction.none })),
    ],
    draft,
    shownAt: now,
    words: null,
    reactedAt: null,
  };
  const held: Interview = current ?? {
    ask: "", asStated: false, branches: [], criteria: [], changedAt: now, understanding: null, statedAt: null, agreed: null, brainstorm: null,
  };
  const rounds = held.brainstorm?.rounds ?? [];
  const before = waitingRound(held) ? rounds.slice(0, -1) : rounds;
  if (draft && before.length === 0) return refused("The user reacted to no round yet, so a draft of what they want would be your guess: show round one with scenes alone.");
  if (!draft && before.length > 0) return refused("From round two on, give draft with the round: what the user wants so far, each line with the reaction it comes from.");
  const unfounded = draft && draftRefusal({ ...held, brainstorm: { endedAt: null, rounds: before } }, draft);
  if (unfounded) return refused(unfounded);
  const branches = held.branches.map((branch) => (branch.state === "open" ? { ...branch, state: "dropped" as const, answer: DRAWN_INSTEAD, settledAt: now } : branch));
  return {
    interview: { ...held, ask: ask ?? held.ask, asStated: false, branches, changedAt: now, brainstorm: { endedAt: null, rounds: [...before, round] } },
    refusal: null,
  };
}

/** The user's yes to the draft they were shown: it becomes the intent, agreed, and the brainstorm ends. What is still open goes to the plan. */
export function agreeDraft(current: Interview | null, shownAt: number, now: number, quote = AGREED_BY_USER): Applied {
  const waits = waitingRound(current);
  if (!current || !waits || !brainstormRuns(current)) return refused("No draft waits for you here.");
  const { round } = waits;
  if (round.shownAt !== shownAt) return refused("Claude wrote this again since you read it: read it again, then agree.");
  if (!round.draft || !agreeable(round)) return refused("Nothing stands under Wanted yet, so there is nothing to agree: say what strikes you.");
  const texts = (state: DraftState) => draftLines(round, state).map((line) => line.text);
  const ended = withLast(current, { ...round, reactedAt: now });
  return {
    interview: {
      ...ended,
      brainstorm: ended.brainstorm && { ...ended.brainstorm, endedAt: now },
      understanding: { purpose: round.draft.purpose, done: texts(DraftState.wanted), notWanted: texts(DraftState.ruledOut), touches: [] },
      statedAt: now,
      agreed: { quote, at: now },
    },
    refusal: null,
  };
}

/** The user's reaction from the sheet: their presses, their words on the whole round, or both. `shownAt` names the round they saw. */
export function react(current: Interview | null, shownAt: number, presses: readonly ScenePress[], words: string | null, now: number): Applied {
  const last = roundNow(current);
  if (!current || !last || !brainstormRuns(current)) return refused("No round of scenes waits for you here.");
  const { round } = last;
  if (round.shownAt !== shownAt) return refused("Claude drew this round again since you read it: look at it again, then react.");
  if (round.reactedAt !== null) return refused("You reacted to this round already. Write to Claude in the thread to add to it.");
  const unknown = presses.find((press) => !round.scenes.some((scene) => scene.name === press.name));
  if (unknown) return refused(`This round shows no scene called ${unknown.name}.`);
  const idea = presses.find((press) => press.reaction !== Reaction.none && press.reaction !== Reaction.more && round.scenes.some((scene) => scene.name === press.name && scene.picture === null));
  if (idea) return refused(`${idea.name} is not drawn yet: it takes only Draw it.`);
  const scenes = round.scenes.map((scene) => ({ ...scene, reaction: presses.find((press) => press.name === scene.name)?.reaction ?? Reaction.none }));
  if (words === null && scenes.every((scene) => scene.reaction === Reaction.none)) return refused(scenes.length === 0 ? "Say what to change in your own words." : "Press on a scene, or say what strikes you in your own words.");
  return { interview: withLast(current, { ...round, scenes, words, reactedAt: now }), refusal: null };
}

/** What the user typed in the thread of the last round, which counts as their reaction. The caller checked the quote. Words they add after a reaction join it. */
export function reactInThread(current: Interview | null, quote: string, now: number): Applied {
  const last = roundNow(current);
  if (!current || !last || !brainstormRuns(current)) return refused("No round was shown yet, so nothing the user wrote reacts to one.");
  const { round } = last;
  if (round.words?.includes(quote)) return refused("Those words are in the user's reaction already.");
  const words = round.words === null ? quote : `${round.words}\n${quote}`;
  return { interview: withLast(current, { ...round, words, reactedAt: round.reactedAt ?? now }), refusal: null };
}
