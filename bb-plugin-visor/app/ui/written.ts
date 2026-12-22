// A text a session or the chief wrote, made ready for bb's Markdown, which draws HTML and GitHub's extensions: a tag,
// an entity or a file's pattern in it would run or lose characters there. Each is escaped, so it shows as text, while
// code, bold and links still draw. This guards against honest text, such as "<value>" or "src/**": bb's renderer is
// what keeps a hostile tag from running. A backslash is read as its writer's own escape. The text is one line (model/line.ts).

/** What a text holds that is kept or escaped, in the order it is tried. */
const MARKS = new RegExp(
  [
    // Kept: a character its writer escaped, and a code span.
    /(?<kept>\\[\s\S]|(?<!`)(?<ticks>`+)(?!`)[\s\S]*?(?<!`)\k<ticks>(?!`))/,
    // A web address, which links by itself. A tag right after it would join the link and lose its escape.
    /<?(?<address>(?:https?:\/\/|www\.)[^\s<>]+)(?<then>[<>]?)/,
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

/** The text with everything that is no markup of its writer's escaped. */
export function asWritten(text: string): string {
  return text.replace(MARKS, (found: string, ...rest: unknown[]) => {
    const { kept, address, then } = rest.at(-1) as Partial<Record<"kept" | "address" | "then", string>>;
    if (kept !== undefined) return kept;
    if (address !== undefined) return addressed(found, address, then ?? "");
    return found.replace(/./g, "\\$&");
  });
}
