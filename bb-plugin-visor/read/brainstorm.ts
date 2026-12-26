// Reading a brainstorm: the round that stands, whether it waits on the user, and what comes next. The brainstorm finds a
// task's intent backwards: the session shows a few drawn possibilities, and what the user wants is written down from
// their reactions. Its writes are the intent domain's (domains/intent/brainstorm.ts).
import { count, DraftState, Reaction, type Brainstorm, type DraftLine, type IntentDraft, type Interview, type Round, type Scene, type Task } from "../model/index.js";
import { plainWords } from "./spoken.js";

type Holds = Pick<Interview, "brainstorm"> | null | undefined;

/** Whether a brainstorm runs: rounds of scenes stand in for the questions, until the user agrees what they want. */
export const brainstormRuns = (interview: Interview | null | undefined): interview is Interview & { brainstorm: Brainstorm } =>
  interview?.brainstorm != null && interview.brainstorm.endedAt === null;

/** Whether the task's intent is found by a brainstorm that did not end: one that runs, or one the ask starts with no round shown yet. */
export const brainstorms = (task: Pick<Task, "asked" | "interview">): boolean => brainstormRuns(task.interview) || (task.interview === null && task.asked?.brainstorm === true);

/** Whether the user agreed an intent that a brainstorm found. It holds no question, so an intent written again on it still needs their yes. */
export const foundByBrainstorm = (interview: Interview | null | undefined): boolean => interview?.brainstorm != null && interview.understanding !== null;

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
  return now && now.round.reactedAt === null && interview?.brainstorm?.endedAt === null ? now : null;
}

/** The lines of a round's draft that stand one way; none on a round with no draft. */
export const draftLines = (round: Pick<Round, "draft">, state: DraftState): DraftLine[] => round.draft?.lines.filter((line) => line.state === state) ?? [];

/** The heading each state of the draft stands under. */
export const STATE_SAID: Record<DraftState, string> = { wanted: "Wanted", ruledOut: "Ruled out", open: "Still open" };

/** What the sheet says of what the user wants, outside its earlier rounds. A line under none of the draft's headings has no state. */
export interface Stands {
  purpose: string | null;
  lines: readonly { text: string; state: DraftState | null }[];
}

/** What a sheet says of what the user wants, by the lists it draws. */
export const standsOf = ({ purpose, done, notWanted, touches }: { purpose: string | null; done: readonly string[]; notWanted: readonly string[]; touches: readonly string[] }): Stands => ({
  purpose,
  lines: [
    ...done.map((text) => ({ text, state: DraftState.wanted })),
    ...notWanted.map((text) => ({ text, state: DraftState.ruledOut })),
    ...touches.map((text) => ({ text, state: null })),
  ],
});

/** What an earlier round's draft said that neither a later draft nor the sheet says. */
export interface DraftApart {
  /** Its sentence; null when it is said later. */
  purpose: string | null;
  lines: DraftLine[];
  /** How many of its lines are said later. */
  again: number;
  /** Of those, how many stood under each heading, where the next one to say it has it under another. */
  moved: Partial<Record<DraftState, number>>;
}

/** Two lines say the same whatever their marks, their capitals and their last stop. */
const sameWords = (text: string): string => plainWords(text).replace(/\s+/g, " ").trim().replace(/[.?!]+$/, "").toLowerCase();

/** The first line of a draft that says again what its sentence or another line says; null when each says its own. */
export function saidTwice({ purpose, lines }: Pick<IntentDraft, "purpose" | "lines">): string | null {
  const seen = new Set([sameWords(purpose)]);
  for (const { text } of lines) {
    if (seen.has(sameWords(text))) return text;
    seen.add(sameWords(text));
  }
  return null;
}

/** The heading a line stood under in the last earlier draft that said it, when it was another; else null. */
export function stoodUnder(earlier: readonly Pick<Round, "draft">[], { text, state }: Pick<DraftLine, "text" | "state">): string | null {
  const before = earlier.flatMap(({ draft }) => draft?.lines ?? []).filter((line) => sameWords(line.text) === sameWords(text)).at(-1);
  return before && before.state !== state ? STATE_SAID[before.state] : null;
}

/** What each earlier round's draft said differently, so that no line stands twice; null for a round with no draft. */
export function draftsApart(earlier: readonly Pick<Round, "draft">[], stands: Stands | null): (DraftApart | null)[] {
  const later = new Map<string, DraftState | null>();
  const say = ({ purpose, lines }: Stands) => {
    if (purpose !== null) later.set(sameWords(purpose), null);
    for (const { text, state } of lines) later.set(sameWords(text), state);
  };
  if (stands) say(stands);
  const apartOf = ({ draft }: Pick<Round, "draft">): DraftApart | null => {
    if (!draft) return null;
    const apart: DraftApart = { purpose: later.has(sameWords(draft.purpose)) ? null : draft.purpose, lines: [], again: 0, moved: {} };
    const own = new Set([sameWords(draft.purpose)]);
    for (const line of draft.lines) {
      const words = sameWords(line.text);
      if (own.has(words)) continue;
      own.add(words);
      if (!later.has(words)) {
        apart.lines.push(line);
        continue;
      }
      apart.again += 1;
      if (later.get(words) !== line.state) apart.moved[line.state] = (apart.moved[line.state] ?? 0) + 1;
    }
    say(draft);
    return apart;
  };
  // The newest first: each draft is read against all that came after it.
  return [...earlier].reverse().map(apartOf).reverse();
}

/** How much of a round's draft is said later, and where that stood when the next to say it has it elsewhere; null when none is. `agreed`: its draft became the intent. */
export function againSaid({ purpose, lines, again, moved }: DraftApart, number: number, agreed = false): string | null {
  if (again === 0) return null;
  const more = purpose !== null || lines.length > 0 ? "more line" : "line";
  const stood = Object.values(DraftState).flatMap((state) => (moved[state] ? [{ heading: STATE_SAID[state], held: moved[state] }] : []));
  const from = stood.map(({ heading, held }) => (again === 1 ? `It stood under ${heading}.` : `${held} of them stood under ${heading}.`));
  return [`${count(again, more)} of round ${number}'s draft ${again === 1 ? "stands" : "stand"} ${agreed ? "in the intent" : "again later"}.`, ...from].join(" ");
}

/** Whether the user can agree the round's draft as what they want: it holds something wanted. */
export const agreeable = (round: Pick<Round, "draft">): boolean => draftLines(round, DraftState.wanted).length > 0;

/** The scene of that name the user reacted to last, whatever its capitals; else the last one shown; null when no round showed it. */
export function sceneNamed(interview: Holds, name: string): Scene | null {
  const shown = (interview?.brainstorm?.rounds ?? []).flatMap((round) => round.scenes).filter((scene) => scene.name.toLowerCase() === name.toLowerCase());
  return shown.filter((scene) => scene.reaction !== Reaction.none).at(-1) ?? shown.at(-1) ?? null;
}

/** Whether the user wrote something on the round that first shows the scene, or on a later one: their words can speak of it, though they pressed nothing on it. */
export function wordsMaySpeakOf(interview: Holds, name: string): boolean {
  const rounds = interview?.brainstorm?.rounds ?? [];
  const first = rounds.findIndex((round) => round.scenes.some((scene) => scene.name.toLowerCase() === name.toLowerCase()));
  return first !== -1 && rounds.slice(first).some((round) => round.words !== null);
}

/** What a line of the draft comes from, as the sheet says it beside the line; null on an open line that names nothing. */
export function draftSource(interview: Holds, { quote, scene: name }: Pick<DraftLine, "quote" | "scene">): string | null {
  if (quote !== null) return `“${quote}”`;
  const scene = name === null ? null : sceneNamed(interview, name);
  if (!scene) return null;
  switch (scene.reaction) {
    case Reaction.more: return scene.picture === null ? `You asked to see ${scene.name} drawn` : `You said more of ${scene.name}`;
    case Reaction.mix: return `You asked to mix in ${scene.name}`;
    case Reaction.not: return `You said not this to ${scene.name}`;
    case Reaction.none: return wordsMaySpeakOf(interview, scene.name) ? `You pressed nothing on ${scene.name}` : `You said nothing of ${scene.name}`;
  }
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
