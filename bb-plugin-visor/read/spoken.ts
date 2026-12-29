// What a session wrote in Markdown, as plain words for a line that draws no markup: its marks go, its words stay. The
// one home of that for every row, heading and short line. It reads honest text: a file's pattern (src/**), a name
// (snake_case, __init__.py) and a sum (2 * 3) keep their characters, as they do in app/ui/written.ts.

/** Private-use characters stand around the number of a text kept as it is, while the marks around it go. */
const [OPEN, CLOSE] = ["\ue000", "\ue001"];
const KEPT = new RegExp(`${OPEN}(\\d+)${CLOSE}`, "g");
/** A character its writer escaped, or a code span. */
const LITERAL = /\\(?<escaped>[!-/:-@[-`{-~])|(?<!`)(?<ticks>`+)(?!`)(?<code>.*?)(?<!`)\k<ticks>(?!`)/g;
/** A web address, which may hold what looks like a mark. */
const ADDRESS = new RegExp(`<?((?:https?://|mailto:|www\\.)[^\\s<>*${OPEN}]+)>?`, "g");
const LONE_TAG = /<(?:br|hr|img)(?:\s[^<>]*)?\/?>/gi;
/** A tag with its end, and no more than words between them. One alone (a <span>) is a word of an honest text. */
const TAGGED = /<([a-z][a-z\d]*)(?:\s[^<>]*)?>([^<>]*)<\/\1>/gi;

/** A line of bb's own: ::task[its label]{id="..."}. */
const DIRECTIVE = `:{2,}[a-z][\\w-]*(?:\\[[^\\]]*\\])?(?:\\{(?:"[^"]*"|'[^']*'|[^{}"'])*\\}|\\{[^{}]*\\})`;

/** Each mark and what stays of it, in the order they go. */
const MARKS: readonly [RegExp, string][] = [
  [/ ?<!--.*?-->/g, ""],
  // An image, then a link, which may stand around one: the words, without the address.
  [/!\[([^[\]]*)\]\((?:[^()]|\([^()]*\))*\)/g, "$1"],
  [/\[((?:[^[\]]|\[[^[\]]*\])*)\]\((?:<[^<>]*>|(?:[^()\s<]|\([^()]*\))*)(?:\s+(?:"[^"]*"|'[^']*'))?\)/g, "$1"],
  // A footnote's number, then words that link to an address the message gives by its number. No index or pattern
  // ([i][j], [^0-9]) is one.
  [/\[\^\d+\]/g, ""],
  [/(?<![\p{L}\p{N}_\])])\[([^[\]]*\p{L}{3}[^[\]]*)\]\[\d*\]/gu, "$1"],
  // bb's own: a thread's mention, whose id says nothing to a reader, and a directive.
  [/@thread:thr_\w+(?:#msg=\d+)?/g, "another task"],
  [new RegExp(` ?(?<![\\w:])${DIRECTIVE}`, "gi"), ""],
  [LONE_TAG, " "],
];
/** Marks around words. A mark that stands in a file's pattern (src/**, **\/*.ts, *.md) is that pattern's. */
const PAIRS: readonly RegExp[] = [
  /(?<![\p{L}\p{N}_*/}-])\*\*\*(?![\s*./,)])(.+?)(?<=[^\s*])\*\*\*(?!\*)/gu,
  // Words that begin as a path or a file's name (**.env**, **/healthz**) end before no other part of a path.
  /(?<![\p{L}\p{N}_*/}-])\*\*(?=[./])(.+?)(?<=[^\s/(])\*\*(?![\p{L}\p{N}_*]|[./]\S)/gu,
  /(?<![\p{L}\p{N}_*/}-])\*\*(?![\s,./)])(.+?)(?<=[^\s/(])\*\*(?!\*)/gu,
  // Bold right after a word or a path (read-**only**) ends where the word does: a power (n**k) has a word after it.
  /(?<=[\p{L}_/-])\*\*(?=[\p{L}\p{N}])(.+?)(?<=[^\s/(])\*\*(?![\p{L}\p{N}*])/gu,
  /(?<![\p{L}\p{N}_*/}-])\*(?![\s*./,)])([^*]*[^\s*])\*(?![\p{L}\p{N}*])/gu,
  // "__" stands around a name in code: it is bold only around more than one word.
  /(?<![\p{L}\p{N}_/])__(?=[^\s_])([^_]*\s[^_]*[^\s_])__(?![\p{L}\p{N}_])/gu,
  /(?<![\p{L}\p{N}_/.-])_(?=[^\s_])((?:[^_]|(?<=[\p{L}\p{N}])_(?=[\p{L}\p{N}]))*[^\s_])_(?![\p{L}\p{N}_])/gu,
  /~~(?=[^\s~])(.+?)(?<=[^\s~])~~/g,
];

/** How deep tags stand in one another in a line someone writes: a bold link in a line of a summary. */
const TAGS_DEEP = 3;
/** The text without its tags that have an end, from the innermost out. */
const untagged = (text: string): string => Array.from({ length: TAGS_DEEP }).reduce<string>((now) => now.replace(TAGGED, "$2"), text);

/** A text of one paragraph as plain words, on one line. */
export function plainWords(text: string): string {
  const kept: string[] = [];
  const keep = (words: string) => `${OPEN}${kept.push(words) - 1}${CLOSE}`;
  const literal = text.replace(/\s+/g, " ").replace(LITERAL, (...found) => {
    const { escaped, code } = found.at(-1) as { escaped?: string; code?: string };
    return keep(escaped ?? code!.trim());
  });
  const marked = MARKS.reduce((now, [mark, stays]) => now.replace(mark, stays), literal);
  const unmarked = untagged(marked).replace(ADDRESS, (_, address: string) => keep(address));
  return PAIRS.reduce((now, pair) => now.replace(pair, "$1"), unmarked)
    .replace(/ {2,}/g, " ")
    .replace(KEPT, (_, index: string) => kept[Number(index)]!)
    .trim();
}

interface Block {
  heading: boolean;
  text: string;
  /** An item of a list. */
  item: boolean;
}

const FENCE = /^(`{3,}|~{3,})/;
const COMMENT = { opens: /^<!--/, closes: /-->/ };
const HEADING = /^#{1,6}\s+(.*?)(?:\s+#+)?$/;
const UNDERLINE = /^(?:=+|-{2,})$/;
const RULE = /^([-*_])(?:\s*\1){2,}$/;
const ITEM = /^(?:(?:[-*+•]|\d{1,9}[.)])\s+)*(?:\[[ xX]\]\s+)?/;
const QUOTE = /^(?:>\s?)+/;
const TABLE_UNDERLINE = /^\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?$/;
/** A line that is a title in bold: no sentence, which ends in a stop. Over a list it is the list's lead-in. */
const BOLD_TITLE = /^\*\*[^*]*[^*.!?]\*\*:?$/;
/** A line of bb's own (::task{...}), one that only names a link's address, and a quote's kind ([!NOTE]). */
const NO_WORDS = new RegExp(`^(?:${DIRECTIVE}|:{2,}(?:[a-z][\\w-]*(?:\\[[^\\]]*\\])?)?|\\[!\\w+\\]|</?(?:details|summary|div|p)(?:\\s[^<>]*)?>|<details.*)$|^\\[[^\\]]+\\]:\\s*\\S+`, "i");

/** What a line of words leaves out: an image, an address, a footnote, a comment, a line of bb's own. */
const LEAVES_OUT = /\]\(|\]\[|\[\^|<img|<!--|:{2,}[a-z][\w-]*[[{]/i;

/** A message's blocks of words, in order, and whether it holds more than them: code, a table, a line of bb's own. */
function blocksOf(message: string): { blocks: Block[]; more: boolean } {
  const lines = message.split("\n").map((line) => line.trim().replace(QUOTE, "").trim());
  const blocks: Block[] = [];
  let open: Block | null = null;
  let more = false;
  const add = (text: string, is: { heading?: boolean; item?: boolean } = {}) => blocks[blocks.push({ heading: false, item: false, ...is, text }) - 1]!;
  /** The first line at or after `from` that ends what is skipped, or the message's end. */
  const until = (from: number, ends: (line: string) => boolean) => {
    more = true;
    const at = lines.findIndex((line, index) => index >= from && ends(line));
    return at < 0 ? lines.length : at;
  };
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]!;
    const words = line.replace(ITEM, "");
    const fence = FENCE.exec(words)?.[1];
    const heading = HEADING.exec(words);
    if (line === "") open = null;
    else if (fence) {
      open = null;
      index = until(index + 1, (each) => each.startsWith(fence) && /^(`+|~+)$/.test(each));
    } else if (COMMENT.opens.test(line) && !COMMENT.closes.test(line)) index = until(index, (each) => COMMENT.closes.test(each));
    else if (line.includes("|") && lines[index + 1]?.includes("|") && TABLE_UNDERLINE.test(lines[index + 1]!)) {
      open = null;
      index = until(index, (each) => !each.includes("|")) - 1;
    } else if (open && UNDERLINE.test(line)) {
      open.heading = true;
      open = null;
    } else if (RULE.test(line)) open = null;
    else if (NO_WORDS.test(line)) {
      open = null;
      more = true;
    } else if (heading) {
      add(heading[1]!, { heading: true });
      open = null;
    } else if (open && words === line) open.text += ` ${line}`;
    else open = add(words, { item: words !== line });
  }
  const plain = blocks.map(({ heading, text, item }, at) => ({ item, heading: heading || (BOLD_TITLE.test(text) && !item && blocks[at + 1]?.item !== true), text: plainWords(text) }));
  return { blocks: plain.filter((block) => /[\p{L}\p{N}]/u.test(block.text)), more: more || blocks.some((block) => LEAVES_OUT.test(block.text)) };
}

/** The most characters of a line said: about four lines of a phone's sheet, at 390 px. */
const LINE_MOST = 160;
/** What a message that holds no words, as code alone, is told as. */
export const NO_WORDS_SAID = "Claude wrote in its chat, with no words to show here.";
const SENTENCE_END = /(?<=[.!?…]["'”’»)\]]*)\s+(?=["'“‘«([]?[\p{Lu}\p{N}])/u;

/** The first sentences that fit a line, one at least; a first one too long for it is cut after a word. */
function shortOf(text: string): string {
  const [first, ...rest] = text.split(SENTENCE_END) as [string, ...string[]];
  if (first.length > LINE_MOST) {
    const cut = new RegExp(`^.{1,${LINE_MOST - 1}}(?=\\s)`, "u").exec(first) ?? new RegExp(`^.{1,${LINE_MOST - 1}}`, "u").exec(first)!;
    return `${cut[0].replace(/[\s,;:]+$/, "")}…`;
  }
  let line = first;
  for (const sentence of rest) {
    if (line.length + 1 + sentence.length > LINE_MOST) break;
    line += ` ${sentence}`;
  }
  return line;
}

/** The last paragraph of a thought, or its title when it has none, in plain words: it says what Claude turns to now. Null when the thought holds no words. */
export function thoughtOf(thought: string): string | null {
  const { blocks } = blocksOf(thought);
  return (blocks.filter((each) => !each.heading).at(-1) ?? blocks.at(-1))?.text ?? null;
}

/**
 * A message as one short line of plain sentences: its first paragraph says what the rest holds. A lead-in to a list
 * ends in a full stop, as its list is not shown. `whole` when the line leaves nothing of the message out.
 */
export function spokenOf(message: string): { text: string; whole: boolean } {
  const { blocks, more } = blocksOf(message);
  const block = blocks.find((each) => !each.heading) ?? blocks[0];
  if (!block) return { text: NO_WORDS_SAID, whole: false };
  const line = shortOf(block.text);
  return { text: line.replace(/\s*:$/, "."), whole: !more && blocks.length === 1 && line === block.text };
}

/** The words that name a secret: the sentence beside one can hold it, so the whole thought goes. */
const NAMES_SECRET = /\b(?:password|passwd|passphrase|passcode|secret|token|credential|bearer|api key)s?\b|\b(?:key|pin|code)\b\s*(?:is|was|:|=)/i;
/** What a line under the user's eyes never holds: a key, a path or a file, a command, a name in code, someone's words. Text lost to a wide pattern costs a sentence. */
const UNTELLABLE: readonly RegExp[] = [
  // A key or a token: a known start, a long run that mixes letters and digits, or the words that give one away.
  /\b(?:sk|pk|rk|gh[a-z]|xox[a-z]|AKIA|ASIA|eyJ)[-_]?\w{6,}|\b(?=[\w+=-]*\d)(?=[\w+=-]*[a-z])[\w+=-]{6,}/i,
  /\b[a-z]{24,}\b|\b\d{4,8}\b|\b(?:key|pin|pass|code)\b.*\d/i,
  /[\w.~*@-]*\/[\w.*@~-]+|[\w.*-]*\w\.[a-z][a-z\d]{0,4}\b|(?:^|\s)\.\w+|\S@\S/i,
  /\b(?:npm|npx|pnpm|yarn|git|acli|trelly|psql|kubectl|terraform|varlock|sqlite3?|chmod|mkdir|curl|ssh|sudo|systemctl|pip3?|cargo)\b|\b(?:runs?|then) (?:make|go|node|bun|ls|cd|cat|op|sed|grep|rm)\b/i,
  /[|$<>=`{}\\#]|&&|--\w|(?:^|\s)-[a-z]|\b(?:bun|node|deno|tsc|gh|aws|cdk|op|sed|awk|grep|rg|wget|python3?|rm|cp|mv|ls|cd|cat|scp|rsync|docker|brew|kill|pkill) [a-z]|\bbb (?:thread|visor|plugin|settings|terminal|guide)\b/,
  /\w_\w|\b[a-z]\w*[a-z][A-Z]|\w\(|::/,
  /["“”«»]|(?<!\b(?:user|I) )\b(?:wrote|writes|says|said|told|asks|asked|replied|mentioned)\b|\baccording to\b/i,
];

/** The sentences of plain words a chat can show, as one short line, or null when none can: Claude's thoughts are notes to itself. No pattern knows a colleague's words told with neither quotes nor a verb that names them. */
export function tellable(words: string): string | null {
  if (NAMES_SECRET.test(words)) return null;
  const told = words.split(SENTENCE_END).filter((sentence) => !UNTELLABLE.some((each) => each.test(sentence)));
  return told.length > 0 ? shortOf(told.join(" ")) : null;
}
