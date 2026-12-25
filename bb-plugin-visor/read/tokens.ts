// What a task used, in words.

const THOUSAND = 1000;
const MILLION = 1_000_000;

/** How many tokens, in the words of a sentence: "18 million tokens". */
export function tokensSaid(tokens: number): string {
  if (tokens < THOUSAND) return `${tokens} tokens`;
  const thousands = Math.round(tokens / THOUSAND);
  return thousands < THOUSAND ? `${thousands} thousand tokens` : `${Math.round(tokens / MILLION).toLocaleString("en-US")} million tokens`;
}

/** What a task used, from the tokens of each of its sessions, a swarm's taken together. One that is not known, null, is said, never left out in silence. */
export function useLine(uses: readonly (number | null)[]): string {
  const known = uses.filter((use) => use !== null);
  if (known.length === 0) return "The tokens it used could not be read.";
  const who = uses.length === 1 ? "" : known.length === uses.length ? `All ${known.length} sessions: ` : `${known.length} of its ${uses.length} sessions, as the rest could not be read: `;
  return `${who}${tokensSaid(known.reduce((sum, use) => sum + use, 0))}.`;
}
