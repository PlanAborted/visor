// A text a session or the chief wrote, made ready for bb's Markdown, which draws HTML and GitHub's extensions: a tag,
// an entity or a file's pattern in it would run or lose characters there. Each is escaped, so it shows as text, while
// headings, lists, code, bold and links still draw, and a line ends where its writer ended it. This guards against
// honest text, such as "<value>" or "src/**": bb's renderer is what keeps a hostile tag from running. A backslash is
// read as its writer's own escape, and an escape in a code block made by indents alone would show.

/** A line that opens or closes a fenced block, at any depth of a list: its marks. */
const FENCE = /^[ \t]*(?:(?:[-*+]|\d+[.)])[ \t]+)*(`{3,}(?=[^`]*$)|~{3,})/;

/** What a text outside a fence holds that is kept or escaped, in the order it is tried. */
const MARKS = new RegExp(
  [
    // Kept: a character its writer escaped, and a code span, which can run over lines but never over a blank one.
    /(?<kept>\\[\s\S]|(?<!`)(?<ticks>`+)(?!`)(?:(?!\n[ \t]*\n)[\s\S])*?(?<!`)\k<ticks>(?!`))/,
    // A web address, which links by itself. A tag right after it would join the link and lose its escape.
    /<?(?<address>(?:https?:\/\/|www\.)[^\s<>]+)(?<then>[<>]?)/,
    // A line's end inside a paragraph, which Markdown would join to the next line.
    /(?<end>(?<=\S)\n(?=[ \t]*\S))/,
    // Escaped: a tag's or a comment's "<", and an entity's "&".
    /<|&(?=#?\w+;)/,
    // Escaped: the "*" of a pattern (src/**, feature-*.ts, visor_*, *.md, a*b), and a "__" (__init__.py; bold is "**").
    /(?<=[-/_}])\*+|(?<!\*)\*(?=\.\w)|(?<=\w)\*(?=\w)|__+/,
  ]
    .map((each) => each.source)
    .join("|"),
  "g",
);

/** A web address as it draws: closed in its own marks before a tag, or, for one with no scheme, kept from linking. */
function addressed(found: string, address: string, then: string): string {
  if (then !== "<") return found;
  return address.startsWith("www.") ? `${address.replace(".", "\\.")}\\<` : `<${address}>\\<`;
}

function escaped(text: string): string {
  return text.replace(MARKS, (found: string, ...rest: unknown[]) => {
    const { kept, address, then, end } = rest.at(-1) as Partial<Record<"kept" | "address" | "then" | "end", string>>;
    if (kept !== undefined) return kept;
    if (address !== undefined) return addressed(found, address, then ?? "");
    // Two spaces before a line's end break the line there.
    if (end !== undefined) return "  \n";
    return found.replace(/./g, "\\$&");
  });
}

/** The text with everything that is no markup of its writer's escaped, its fenced blocks untouched. */
export function asWritten(text: string): string {
  const parts: { code: boolean; lines: string[] }[] = [];
  let fence: string | null = null;
  const put = (code: boolean, line: string) => {
    const last = parts.at(-1);
    if (last?.code === code) last.lines.push(line);
    else parts.push({ code, lines: [line] });
  };
  for (const line of text.split("\n")) {
    const mark = FENCE.exec(line)?.[1] ?? null;
    if (fence === null) {
      put(mark !== null, line);
      fence = mark;
      continue;
    }
    put(true, line);
    // A fence closes on its own mark, as long as the one that opened it, with nothing after it.
    if (mark?.startsWith(fence) && line.trim() === mark) fence = null;
  }
  return parts.map(({ code, lines }) => (code ? lines.join("\n") : escaped(lines.join("\n")))).join("\n");
}
