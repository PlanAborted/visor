// What the one line over a sheet's folds says it holds (Fold.tsx, Behind).
import { count } from "../../model/index.js";

/** The parts a line names before it counts the rest. */
const NAMED = 2;
const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/** "6 parts: the diff, try it yourself and 4 more"; up to three parts are all named. */
export function behindSaid(titles: readonly string[]): string {
  const names = titles.map(lowerFirst);
  const left = names.length - NAMED;
  const said = left > 1 ? `${names.slice(0, NAMED).join(", ")} and ${left} more` : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  return `${count(titles.length, "part")}: ${said}`;
}
