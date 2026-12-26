// The brainstorm's rules in code: what the session shows, and what the user's reaction writes. Two writers share the
// record, as in the interview (rules.ts): the session shows a round, and the user reacts to it on its sheet or in the
// thread's words. No reaction is ever the session's own: it passes on only words the caller found in the thread.
import { Reaction, type Interview, type Round, type ShownRound } from "../../model/index.js";
import { isAgreed } from "../../read/interview.js";
import { brainstormRuns, roundNow, waitingRound } from "../../read/brainstorm.js";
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

/**
 * The session's round, shown to the user, or why it is refused. A round they did not react to yet is replaced: they see
 * one round at a time. `ask` starts the record of a task that holds none.
 */
export function showRound(current: Interview | null, ask: string | null, shown: ShownRound, now: number): Applied {
  if (!current && ask === null) return refused("Give the ask first: the user's own words, word for word, in ask.");
  if (current && isAgreed(current)) return refused("The intent is agreed already. A question that opens later about what the user means goes through visor_intent.");
  const shared = sharedName(shown);
  if (shared) return refused(`Two scenes are called ${shared}: give each a name of its own, as the user says it back.`);
  const round: Round = {
    title: shown.title,
    why: shown.why,
    scenes: [
      ...shown.scenes.map((scene) => ({ ...scene, reaction: Reaction.none })),
      ...shown.ideas.map((idea) => ({ ...idea, picture: null, possible: null, couldFail: null, reaction: Reaction.none })),
    ],
    shownAt: now,
    words: null,
    reactedAt: null,
  };
  const held: Interview = current ?? {
    ask: "", asStated: false, branches: [], criteria: [], changedAt: now, understanding: null, statedAt: null, agreed: null, brainstorm: null,
  };
  const rounds = held.brainstorm?.rounds ?? [];
  const before = waitingRound(held) ? rounds.slice(0, -1) : rounds;
  return {
    interview: { ...held, ask: ask ?? held.ask, asStated: false, changedAt: now, brainstorm: { endedAt: null, rounds: [...before, round] } },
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
  if (words === null && scenes.every((scene) => scene.reaction === Reaction.none)) return refused("Press on a scene, or say what strikes you in your own words.");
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
