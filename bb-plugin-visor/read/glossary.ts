// A workspace's glossary, its CONTEXT.md, and the words a session writes to the user held to it.
//
// A guardrail against an honest slip, not against evasion: a session that names a domain thing by a word
// it found in code or in a ticket's title, where the glossary has a term for it. It checks the words the
// brief lists as its vocabulary, and every word in what the user reads that looks like code.

/** A CONTEXT.md as the check reads it: its canonical terms, and each alias it avoids with the term it names. */
export interface Glossary {
  path: string;
  terms: string[];
  avoid: { alias: string; term: string }[];
}

/** The terms of a CONTEXT.md, each a `**Term**:` line; "BU (Business Unit)" gives both names. */
export function parseGlossary(path: string, text: string): Glossary {
  const terms: string[] = [];
  const avoid: Glossary["avoid"] = [];
  let current: string | null = null;
  for (const raw of text.split("\n")) {
    const term = /^\*\*(.+?)\*\*:?\s*$/.exec(raw.trim());
    if (term) {
      const [name, aside] = [term[1]!.replace(/\s*\(.*\)\s*$/, "").trim(), /\((.+)\)/.exec(term[1]!)?.[1]?.trim()];
      terms.push(name, ...(aside ? [aside] : []));
      current = name;
      continue;
    }
    const avoided = /^_Avoid_:\s*(.+)$/.exec(raw.trim());
    if (avoided && current) {
      for (const alias of avoided[1]!.split(",")) {
        // An alias may carry a note: "scheme (use only inside iOS-specific context)" avoids "scheme".
        const bare = alias.replace(/\(.*?\)/g, "").replace(/["“”]/g, "").trim();
        if (bare && !/\bwhen\b/.test(bare)) avoid.push({ alias: bare, term: current });
      }
    }
  }
  return { path, terms, avoid };
}

const fold = (word: string) => word.trim().toLowerCase().replace(/\s+/g, " ");
/** A word's forms the glossary accepts for a term: itself, and its plural. */
const formsOf = (term: string) => {
  const base = fold(term);
  return [base, `${base}s`, `${base}es`, base.endsWith("y") ? `${base.slice(0, -1)}ies` : base];
};

/** The term a word is, or a direct form of; null when the glossary holds none. */
export function termOf(glossary: Glossary, word: string): string | null {
  const folded = fold(word);
  return glossary.terms.find((term) => formsOf(term).includes(folded)) ?? null;
}

/** The term an alias the glossary avoids stands for; null when the word is no avoided alias. */
const avoidedFor = (glossary: Glossary, word: string) =>
  glossary.avoid.find((each) => formsOf(each.alias).includes(fold(word)))?.term ?? null;

/** The shapes of a name in code: camelCase (validForStore, not macOS), snake_case, three or more joined capitalised parts (ValidForStore), and a dotted name (bake_plans.remaining). */
const CODE_SHAPE = /\b(?:[a-z_]{2,}\.[a-z_]{2,}[A-Za-z0-9_.]*|[a-z]{2,}[A-Z][a-z][A-Za-z0-9]*|[A-Za-z]+_[A-Za-z0-9_]+|[A-Z][a-z]+(?:[A-Z][a-z0-9]+){2,})\b/g;
/** A route: a path of two or more parts, with or without its method (GET /bakery/stores). */
const ROUTE = /(?:^|\s)(\/[a-z0-9-]+\/[\w/?=&.-]*)/g;

/**
 * The words in text that look like code: in backticks, a route, or a name in a shape of code. A web
 * address is no code word. A name a tool gave a field is never the domain's word for it.
 */
export function codeWords(text: string): string[] {
  const ticked = [...text.matchAll(/`([^`]+)`/g)].map((match) => match[1]!);
  const bare = text.replace(/`[^`]+`/g, " ").replace(/https?:\/\/\S+/g, " ");
  const routes = [...bare.matchAll(ROUTE)].map((match) => match[1]!);
  const shaped = [...bare.replace(ROUTE, " ").matchAll(CODE_SHAPE)].map((match) => match[0]);
  return [...new Set([...ticked, ...routes, ...shaped])];
}

/**
 * Why the words a session writes to the user do not hold to the glossary, or null when they do: each word
 * the brief lists that is no term, each that is an alias the glossary avoids, and each code word in what
 * the user reads that is no term. A missing term is the user's to add, so the refusal says how to ask.
 */
export function wordsRefusal(glossary: Glossary, given: { words?: readonly string[]; texts: readonly string[] }): string | null {
  const problems: string[] = [];
  for (const word of given.words ?? []) {
    if (termOf(glossary, word)) continue;
    const term = avoidedFor(glossary, word);
    problems.push(term ? `"${word}" is an alias ${glossary.path} avoids: write ${term}.` : `"${word}" is no term of ${glossary.path}.`);
  }
  const code = [...new Set(given.texts.flatMap(codeWords))].filter((word) => !termOf(glossary, word));
  if (code.length > 0) problems.push(`${code.map((word) => `"${word}"`).join(", ")} look like code, and ${glossary.path} has no such term: a name in code is no source for the domain's word.`);
  if (problems.length === 0) return null;
  return [
    ...problems,
    `Read ${glossary.path} and use its terms. Where it lacks one, leave the word out, and once the brief is written ask the user with visor_ask to add it: "Add to CONTEXT.md: **<term>** (<meaning>, avoid: <aliases>)?", its rests naming the source you found the word in. The code word it replaces goes in the question as a gap.`,
  ].join("\n");
}
