// Reading a brainstorm: the round that stands, whether it waits on the user, and what comes next. The brainstorm finds a
// task's intent backwards: the session shows a few drawn possibilities, and what the user wants is written down from
// their reactions. Its writes are the intent domain's (domains/intent/brainstorm.ts).
import { Reaction, type Brainstorm, type Interview, type Round, type Scene } from "../model/index.js";

type Holds = Pick<Interview, "brainstorm"> | null | undefined;

/** Whether a brainstorm runs: rounds of scenes stand in for the questions, until the user agrees what they want. */
export const brainstormRuns = (interview: Interview | null | undefined): interview is Interview & { brainstorm: Brainstorm } =>
  interview?.brainstorm != null && interview.brainstorm.endedAt === null;

/** The drawn scenes of a round, and its small ideas: a scene with no picture is an idea in one line. */
export const drawnOf = (round: Pick<Round, "scenes">): Scene[] => round.scenes.filter((scene) => scene.picture !== null);
export const ideasOf = (round: Pick<Round, "scenes">): Scene[] => round.scenes.filter((scene) => scene.picture === null);

/** The last round shown, and its number from 1; null before the first. */
export function roundNow(interview: Holds): { round: Round; number: number } | null {
  const rounds = interview?.brainstorm?.rounds ?? [];
  const round = rounds.at(-1);
  return round ? { round, number: rounds.length } : null;
}

/** The round the user has not reacted to yet; null when the next move is Claude's. */
export function waitingRound(interview: Holds): { round: Round; number: number } | null {
  const now = roundNow(interview);
  return now && now.round.reactedAt === null ? now : null;
}

/** The number of the round Claude draws next. */
export const nextNumber = (interview: Holds): number => (roundNow(interview)?.number ?? 0) + 1;

/** What Claude does while it draws: the first round comes from the ask, each later one from what the user said. */
export function drawsSaid(interview: Holds): string {
  const next = nextNumber(interview);
  return next === 1 ? "Claude draws possibilities for you" : `Claude draws round ${next} from what you said`;
}

/** What the user said of a scene, as its sheet and its record say it; null for a scene they said nothing of. */
export function reactionSaid(scene: Pick<Scene, "name" | "picture" | "reaction">): string | null {
  switch (scene.reaction) {
    case Reaction.more: return scene.picture === null ? `Draw ${scene.name}` : `More of ${scene.name}`;
    case Reaction.mix: return `Mix in ${scene.name}`;
    case Reaction.not: return `Not ${scene.name}`;
    case Reaction.none: return null;
  }
}

/** What the user said of a round, in one text: each press by its scene's name, then their own words. */
export function saidOf(round: Pick<Round, "scenes" | "words">): string {
  const presses = round.scenes.map(reactionSaid).filter((said) => said !== null);
  return [presses.join(". "), round.words].filter(Boolean).join("\n");
}
