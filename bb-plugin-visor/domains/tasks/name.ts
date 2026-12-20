// Whether a task's name shows whole on its sidebar row. bb draws the name in Inter; its width is read from the font
// itself, kerning included, at the weight the row draws an unread task's name in (its widest), never from a count of
// characters. The room a name gets at each width the gallery draws the sidebar is name-room.json, which the gallery
// measures on the rows it draws and fails on when it differs.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import * as fontkit from "fontkit";
import rooms from "./name-room.json" with { type: "json" };

/** The room a row gives its name at one window width: the narrowest row's (an indented one), in px, and the text's size. */
export interface NameRoom {
  width: number;
  px: number;
  room: number;
}

export const NAME_ROOMS: readonly NameRoom[] = rooms;

/** One room as the field states it and the refusal names it. */
const roomText = ({ width, px, room }: NameRoom) => `at most ${room} px of ${px} px text on a ${width} px window`;

/**
 * The width of an average character of a task's name, in em, with a margin: six task names measured 0.48 to 0.51 em a
 * character in Inter 600 (2026-12-05). It turns the narrowest room into a character budget a session can count.
 */
const AVERAGE_EM = 0.55;

/** The characters of plain words that fit in every room: the narrowest room in em, over an average character. */
export const NAME_BUDGET = Math.floor(Math.min(...NAME_ROOMS.map(({ px, room }) => room / px)) / AVERAGE_EM);

/** The width a name's field states, so a session reads before the call what the check refuses. */
export const NAME_RULE = `A few words that fit on one line of the sidebar: at most ${NAME_BUDGET} characters of plain words, fewer with capitals or wide letters such as m and w. bb measures it in its font: ${NAME_ROOMS.map(roomText).join(", ")}.`;

/**
 * Inter at weight 600, the row's font-semibold, in the subsets bb's stylesheet declares, Latin first: each a cut of the
 * variable Inter bb ships, which draws the same widths. A character takes the first subset that draws it.
 */
const SUBSETS = ["latin", "latin-ext", "cyrillic", "cyrillic-ext", "greek", "greek-ext", "vietnamese"].map((subset) => `@fontsource/inter/files/inter-${subset}-600-normal.woff`);

/**
 * How much narrower than its room a name must measure: bb's variable Inter at weight 600 draws up to 0.056 px wider
 * than these static cuts (measured in Chrome on 2026-11-30, "WWWW WWWW WWWW" at 15 px: 194.250 against 194.194).
 */
const FONT_DRIFT = 1 / 16;

/**
 * The check of a task's name, with bb's font read from the plugin's own install on its first use. It says why a name
 * does not show whole on its sidebar row, or null when it does. A name with a character no subset draws is refused,
 * as bb then draws it in another font whose width this cannot read.
 */
export function createNameCheck(): (name: string) => string | null {
  let fonts: fontkit.Font[] | null = null;
  return (name) => {
    const require = createRequire(import.meta.url);
    fonts ??= SUBSETS.map((file) => fontkit.create(readFileSync(require.resolve(file))) as fontkit.Font);
    return refusalIn(fonts, name);
  };
}

/** A name's width in em: each run of characters one subset draws, laid out in it, kerning included within the run. */
function emWidth(runs: { font: fontkit.Font; text: string }[]): number {
  return runs.reduce((sum, { font, text }) => sum + font.layout(text).advanceWidth / font.unitsPerEm, 0);
}

/** A name's runs of characters, each laid out in the first subset that draws it, and the characters none draws. */
function runsWithMissing(fonts: readonly fontkit.Font[], name: string) {
  const runs: { font: fontkit.Font; text: string }[] = [];
  const missing = new Set<string>();
  for (const char of name) {
    const font = fonts.find((each) => each.hasGlyphForCodePoint(char.codePointAt(0)!));
    if (!font) missing.add(char);
    else if (runs.at(-1)?.font === font) runs.at(-1)!.text += char;
    else runs.push({ font, text: char });
  }
  return { runs, missing };
}

const runsOf = (fonts: readonly fontkit.Font[], name: string) => runsWithMissing(fonts, name).runs;

function refusalIn(fonts: readonly fontkit.Font[], name: string): string | null {
  const { runs, missing } = runsWithMissing(fonts, name);
  if (missing.size > 0) return `The name holds ${[...missing].map((each) => `"${each}"`).join(", ")}, which bb's font does not draw, so its width cannot be read. Write it in letters.`;
  const over = overflows(emWidth(runs));
  if (over.length === 0) return null;
  const widest = over.reduce((a, b) => (b.by > a.by ? b : a));
  const fit = fittingLength(fonts, name);
  return `"${name}" does not fit on one line of the sidebar: it is ${Math.ceil(widest.by)} px too wide at ${widest.width} px, where a name gets ${roomText(widest)}. Its first ${fit} of ${[...name].length} characters fit ("${[...name].slice(0, fit).join("")}"). Name the task in a few words that say what it does, without the ticket's whole title.`;
}

/** Each room a name of this width in em does not fit, with by how many px. */
function overflows(em: number) {
  return NAME_ROOMS.map((each) => ({ ...each, by: em * each.px + FONT_DRIFT - each.room })).filter((each) => each.by > 0);
}

/** How many of a name's first characters fit in every room, for a name each subset draws. */
function fittingLength(fonts: readonly fontkit.Font[], name: string): number {
  const chars = [...name];
  let fit = 0;
  while (fit < chars.length && overflows(emWidth(runsOf(fonts, chars.slice(0, fit + 1).join("")))).length === 0) fit += 1;
  return fit;
}
