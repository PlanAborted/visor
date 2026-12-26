// Which earlier decisions come closest to some words. A rare word tells more than a common one: this is the BM25
// ranking (Robertson and Zaragoza, "The Probabilistic Relevance Framework: BM25 and Beyond", 2009), counted over the
// records given.
import type { DecisionRecord } from "../../model/index.js";

/** How soon a word that repeats in one decision stops adding to its score: the usual value of BM25's k1. */
const REPEAT_LIMIT = 1.2;
/** How far a long decision is marked down for its length, from 0 to 1: the usual value of BM25's b. */
const LENGTH_WEIGHT = 0.75;
/** BM25's smoothing of a word's rarity: it keeps the rarity above zero for a word every decision holds. */
const RARITY_SMOOTHING = 0.5;

const STOP = new Set(
  "a an and are as at be by do does for from how i if in is it its of on or our should that the their then this to we what when which who will with you your".split(" "),
);
const wordsOf = (text: string) =>
  text
    .toLowerCase()
    .split(/[^a-z0-9à-ÿ]+/)
    .filter((word) => word.length > 1 && !STOP.has(word));

const textOf = (record: DecisionRecord) =>
  [record.question, record.options.join(" "), record.choice, record.note ?? "", record.task].join(" ");

function countsOf(words: readonly string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const word of words) counts.set(word, (counts.get(word) ?? 0) + 1);
  return counts;
}

/** The records that share a word with the query, the closest first, and the newest first among equals. */
export function closestTo(query: string, records: readonly DecisionRecord[]): DecisionRecord[] {
  const held = records.map((record) => {
    const words = wordsOf(textOf(record));
    return { record, counts: countsOf(words), length: words.length };
  });
  const holders = countsOf(held.flatMap((each) => [...each.counts.keys()]));
  const meanLength = held.reduce((sum, each) => sum + each.length, 0) / held.length;
  const rarityOf = (word: string) => {
    const holding = holders.get(word) ?? 0;
    return Math.log(1 + (held.length - holding + RARITY_SMOOTHING) / (holding + RARITY_SMOOTHING));
  };
  const asked = [...new Set(wordsOf(query))];
  return held
    .map(({ record, counts, length }) => {
      const damping = REPEAT_LIMIT * (1 - LENGTH_WEIGHT + (LENGTH_WEIGHT * length) / meanLength);
      const score = asked.reduce((sum, word) => {
        const count = counts.get(word) ?? 0;
        return sum + (rarityOf(word) * count * (REPEAT_LIMIT + 1)) / (count + damping);
      }, 0);
      return { record, score };
    })
    .filter((each) => each.score > 0)
    .sort((a, b) => b.score - a.score || b.record.at - a.record.at)
    .map((each) => each.record);
}
