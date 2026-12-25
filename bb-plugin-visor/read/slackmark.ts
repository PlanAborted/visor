// A Slack post in Slack's own markup (mrkdwn), as bb's Markdown, which draws it, and as plain words for a line that holds
// no markup. Only what is shown changes: what is sent stays the text itself. The text is a post's once `readable`
// (slack.ts) wrote its names, its links and its escaped characters out, or a draft the user reads before it goes.

const FENCE = /```\n?([\s\S]*?)\n?```/g;
/** split on a pattern with one group gives, in turn, a text and the group's words. */
const ALTERNATE = 2;
/** What stays as it stands on a line: a code span, and a web address. */
const KEPT = /`[^`\n]+`|https?:\/\/[^\s<>]+/g;
/** Each of Slack's marks around words, never inside a word (snake_case) or before a space (2 * 3), with Markdown's. */
const MARKS: readonly { slack: string; markdown: string }[] = [
  { slack: "*", markdown: "**" },
  { slack: "_", markdown: "*" },
  { slack: "~", markdown: "~~" },
];
const around = (mark: string) => new RegExp(`(?<![\\p{L}\\p{N}${mark}])[${mark}](?=\\S)([^${mark}\\n]*[^\\s${mark}])[${mark}](?![\\p{L}\\p{N}${mark}])`, "gu");
const PAIRS = MARKS.map(({ slack, markdown }) => ({ pattern: around(slack), markdown }));
/** What Markdown would read as markup and Slack shows as it is. */
const ESCAPED = /[\\`*_~#[\]<>|&!]/g;
/** Private-use characters stand for a mark while the text around it is escaped. */
const FIRST_HELD = 0xe000;
const held = (index: number) => String.fromCharCode(FIRST_HELD + index);

/** Rewrites what is not kept of a line, and leaves its code spans and addresses as they are. */
function outsideKept(line: string, write: (text: string) => string, kept: (text: string) => string = (text) => text): string {
  let out = "";
  let from = 0;
  for (const found of line.matchAll(KEPT)) {
    out += write(line.slice(from, found.index)) + kept(found[0]);
    from = found.index + found[0].length;
  }
  return out + write(line.slice(from));
}

function wordsAsMarkdown(text: string): string {
  const marked = PAIRS.reduce((now, { pattern }, index) => now.replace(pattern, (_, words: string) => `${held(index)}${words}${held(index)}`), text);
  return PAIRS.reduce((now, { markdown }, index) => now.replaceAll(held(index), markdown), marked.replace(ESCAPED, "\\$&"));
}

type Block = "text" | "quote" | "list" | "blank";
/** One line: what it opens in Markdown, and its words. */
function lineAsMarkdown(line: string): { block: Block; text: string } {
  if (line.trim() === "") return { block: "blank", text: "" };
  const words = (text: string) => outsideKept(text, wordsAsMarkdown);
  const quote = /^\s*>\s?(.*)$/.exec(line);
  if (quote) return { block: "quote", text: `> ${words(quote[1]!)}` };
  const item = /^(\s*)(?:[•◦▪]|([-*])(?=\s)|(\d+)[.)](?=\s))\s*(.*)$/.exec(line);
  if (item) return { block: "list", text: `${item[1]}${item[3] ? `${item[3]}.` : "-"} ${words(item[4]!)}` };
  // A line of dashes or of equals signs would make a rule, or a heading of the line over it.
  return { block: "text", text: words(line.trim()).replace(/^(?=[-=+])/, "\\") };
}

function linesAsMarkdown(text: string): string {
  let last: Block = "blank";
  let out = "";
  for (const line of text.split("\n")) {
    const { block, text: written } = lineAsMarkdown(line);
    // A line of another kind opens a block of its own; two of one kind keep the break Slack shows between them.
    if (block !== "blank" && out !== "") out += block !== last ? "\n\n" : block === "list" ? "\n" : "  \n";
    out += written;
    last = block;
  }
  return out;
}

/** A post as bb's Markdown draws it. */
export function slackMarkdown(text: string): string {
  // Each odd part is a fence's own words: split keeps them between the texts around it.
  return text
    .split(FENCE)
    .map((part, index) => (index % ALTERNATE === 1 ? `\`\`\`\n${part}\n\`\`\`` : linesAsMarkdown(part.replace(/^\n+|\n+$/g, ""))))
    .filter((part) => part !== "")
    .join("\n\n");
}

/** A post as plain words, for a row of one line: its marks go, its words stay. */
export function slackPlain(text: string): string {
  const bare = (part: string) => PAIRS.reduce((now, { pattern }) => now.replace(pattern, "$1"), part);
  return outsideKept(text.replace(FENCE, "$1"), bare, (kept) => kept.replaceAll("`", "")).replace(/\s*\n\s*/g, " ");
}
