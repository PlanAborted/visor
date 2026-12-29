// How Claude got to a reply: the block it ends a longer turn's reply with, read into lines, and what Claude is told of it.
// The chat draws it folded under the reply (app/HowIGotHere.tsx).

/** The language of the fenced block. */
export const STORY_LANGUAGE = "how-i-got-here";

/** What a line of the story tells, by the word it starts with. */
export const StoryKind = { found: "Found", tried: "Tried", wrongTurn: "Wrong turn", gaveUp: "Gave up", decided: "Decided" } as const;
export type StoryKind = (typeof StoryKind)[keyof typeof StoryKind];

export interface StoryLine {
  /** Null for a line that starts with none of the words: it is shown as it is written. */
  kind: StoryKind | null;
  text: string;
}

const KINDS = Object.values(StoryKind);
const LINE = new RegExp(`^(?:[-*]\\s+)?(${KINDS.join("|")}):\\s+(.+)$`, "i");

export function storyOf(block: string): StoryLine[] {
  return block.split("\n").map((line) => line.trim()).filter(Boolean).map((line) => {
    const [, word, text] = LINE.exec(line) ?? [];
    const kind = KINDS.find((each) => each.toLowerCase() === word?.toLowerCase());
    return kind ? { kind, text: text! } : { kind: null, text: line };
  });
}

/** What went wrong, as the user reads it with no press: the first wrong turn, else the first thing given up. */
export function wrongTurnOf(story: readonly StoryLine[]): StoryLine | null {
  return story.find((line) => line.kind === StoryKind.wrongTurn) ?? story.find((line) => line.kind === StoryKind.gaveUp) ?? null;
}

export function triedText(story: readonly StoryLine[]): string | null {
  const tried = story.filter((line) => line.kind === StoryKind.tried).length;
  return tried === 0 ? null : `${tried} ${tried === 1 ? "thing" : "things"} tried`;
}

/** What the chief and every session are told of the block. */
export const STORY_RULE = `## How you got to a reply

End the reply of a turn of longer work (ten tool calls or more) with one fenced block in the language \`${STORY_LANGUAGE}\`, as its last lines. The chat folds it under the reply. A shorter turn gets none, whatever it found, and neither does a turn with no reply to the user.
It holds 2 to 5 lines in the order they happened, each one plain sentence after its word: \`${StoryKind.found}:\`, \`${StoryKind.tried}:\`, \`${StoryKind.gaveUp}:\`, \`${StoryKind.decided}:\`, and \`${StoryKind.wrongTurn}:\` for what cost real time or changed the result, never a small retry. The user sees the first \`${StoryKind.wrongTurn}\` or \`${StoryKind.gaveUp}\` with no press.
It never holds a secret, a command, a path or a colleague's words. The reply still says all the user must know or decide, and never speaks of the block.`;
