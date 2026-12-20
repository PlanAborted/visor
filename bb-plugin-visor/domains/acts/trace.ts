// What makes an act's command fixed by the user's typed words: one plain command, each value of which comes from their
// words, from the task's own tickets and pull requests, or from what a read printed before it. The check reads values,
// never verbs: a list of verbs would be a closed list, and every tool's verbs differ. What a one-way act is (a merge, a
// deploy, a delete) the real-system hook decides (gate-real-systems.sh --asked).
//
// It guards against an honest mistake (a value the session worked out and the user never named), not against a session
// that hides a value on purpose: a short value ("12") can stand in the user's words by chance.

/** The account a gh write in a work repo runs as, read by gh itself: the one command substitution an act may hold. */
const ACCOUNT_PREFIX = /^GH_TOKEN=\$\(gh auth token --user [\w-]+\)\s+/;
/** What makes a command more than one plain command: an operator, a redirection, a substitution, a subshell. */
const OPERATOR = /[;&|<>`()\n]/;
/** The leading words that name a tool's command (acli jira workitem assign), not a value: lower case letters and hyphens. */
const COMMAND_WORD = /^[a-z][a-z-]*$/;
/** The most command words after the tool's name: acli <product> <noun> <verb>. */
const MAX_COMMAND_WORDS = 3;

/** A command split into shell words, or why it is not one plain command. */
export function shellWords(command: string): { words: string[] } | { refused: string } {
  const plain = command.trim().replace(ACCOUNT_PREFIX, "");
  const words: string[] = [];
  let word: string | null = null;
  let quote: "'" | '"' | null = null;
  for (let i = 0; i < plain.length; i += 1) {
    const char = plain[i] as string;
    if (quote === "'") {
      if (char === "'") quote = null;
      else word += char;
      continue;
    }
    if (char === "$") return { refused: "a variable or a substitution, whose value the plugin cannot read before the act runs" };
    if (quote === '"') {
      if (char === '"') quote = null;
      else if (char === "\\" && i + 1 < plain.length) word += plain[++i];
      else word += char;
      continue;
    }
    if (OPERATOR.test(char)) return { refused: `the shell operator ${JSON.stringify(char)}: an act is one plain command` };
    if (char === "'" || char === '"') {
      quote = char;
      word ??= "";
    } else if (char === "\\" && i + 1 < plain.length) {
      word = (word ?? "") + plain[++i];
    } else if (/\s/.test(char)) {
      if (word !== null) words.push(word);
      word = null;
    } else {
      word = (word ?? "") + char;
    }
  }
  if (quote) return { refused: "an unclosed quote" };
  if (word !== null) words.push(word);
  return words.length ? { words } : { refused: "no command" };
}

/** A command's parts: the words of its name (its last command word, its tool's name past the first part, its option names), and its values. */
function partsOf(words: readonly string[]): { names: string[]; values: string[] } {
  const commandWords: string[] = [];
  const names: string[] = [];
  const values: string[] = [];
  let pastCommand = false;
  for (const word of words.slice(1)) {
    if (!pastCommand && commandWords.length < MAX_COMMAND_WORDS && COMMAND_WORD.test(word)) {
      commandWords.push(word);
      continue;
    }
    pastCommand = true;
    const flag = /^--?([\w-]+)(=(.*))?$/s.exec(word);
    if (flag) {
      names.push(...(flag[1] as string).split("-"));
      if (flag[3]) values.push(flag[3]);
      continue;
    }
    values.push(word);
  }
  const tool = (words[0] ?? "").split("/").pop() ?? "";
  return { names: [...commandWords.slice(-1), ...tool.split(/[-_]/).slice(1), ...names].filter(Boolean), values };
}

/** The values of a command: what is left once the tool's name, its command words and the option names are taken out. */
export const valuesOf = (words: readonly string[]): string[] => partsOf(words).values;

/**
 * Whether the user's words name the act, not only its values: a value stands in them, or a word of the command's name
 * (its verb, its tool's name past the first part, an option). "Start working on it" names no assign, so it runs none.
 */
export function namesAct(words: readonly string[], quote: string): boolean {
  const { names, values } = partsOf(words);
  return [...names, ...values].some((each) => standsIn(each, quote));
}

/** Text as the trace compares it: case and runs of white space do not count, nor curly quote marks. */
const squash = (text: string) => text.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();
const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Whether a value stands in a text as a whole, not as part of a longer word: "12" is not in "120". */
export function standsIn(value: string, text: string): boolean {
  const wanted = squash(value);
  return wanted !== "" && new RegExp(`(^|[^\\p{L}\\p{N}_])${escaped(wanted)}($|[^\\p{L}\\p{N}_])`, "u").test(squash(text));
}

/** Where a value may come from: the user's words, the task's own tickets and pull requests, and what each read printed. */
export type Sources = { quote: string; refs: readonly string[]; reads: readonly string[] };

/** The values of an act's command that come from none of its sources. */
export function untraced(values: readonly string[], { quote, refs, reads }: Sources): string[] {
  const refSet = new Set(refs.map(squash));
  return values.filter((value) => !standsIn(value, quote) && !refSet.has(squash(value)) && !reads.some((read) => standsIn(value, read)));
}

/** The refs a task names itself: its tickets' keys, and each pull request it opened by its address, repo and number. */
export function taskRefs(task: { keys: readonly string[]; opened: readonly { url: string }[] } | null): string[] {
  if (!task) return [];
  const pulls = task.opened.flatMap(({ url }) => {
    const found = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/(\d+)$/.exec(url);
    return found ? [url, found[1] as string, found[2] as string, `#${found[2]}`] : [url];
  });
  return [...task.keys, ...pulls];
}
