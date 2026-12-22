// A text a session or the chief wrote, made ready for bb's Markdown, which draws HTML and GitHub's extensions: a tag,
// an entity or a path in it would run or lose characters there. Each is escaped, so it shows as it was written, while
// headings, lists, code, bold and links still draw. This guards against honest text, such as "<value>" or "(~/a)": bb's
// renderer is what keeps a hostile tag from running. An escape in a code block made by indents alone would show, so a
// block needs its fence.

/** A line that opens or closes a fenced block, at any depth of a list: its marks. */
const FENCE = /^[ \t]*(?:(?:[-*+]|\d+[.)])[ \t]+)*(`{3,}(?=[^`]*$)|~{3,})/;

/**
 * What a line outside a fence holds that is kept or escaped, in the order it is tried. Kept: a character escaped
 * already, a code span (which can run over lines, never over a blank one), a web address. Escaped: a tag's or a
 * comment's "<", an entity's "&", a lone "~" (GitHub strikes what two of them hold), the "*" of a path's pattern
 * ("src/**") and a "__" (a file's name, "__init__.py"; bold is written with "**").
 */
const MARKS = /(?<kept>\\[\s\S]|(?<!`)(?<ticks>`+)(?!`)(?:(?!\n[ \t]*\n)[\s\S])*?(?<!`)\k<ticks>(?!`)|<?https?:\/\/[^\s<>]+>?)|<|&(?=#?\w+;)|(?<!~)~(?!~)|(?<=\/)\*+|__+/g;

const escaped = (text: string): string => text.replace(MARKS, (found, kept?: string) => kept ?? found.replace(/[^\s]/g, "\\$&"));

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
