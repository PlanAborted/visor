// A pull request's body, built from its repo's own template. The template is
// the format: every heading, HTML comment, checklist item and rule stays, and
// the session fills each section, carrying the pane's fields into the
// sections it names. Only the merge danger and the change outline follow the
// template's last section. A repo with no template gets the plugin's own
// shape, and the pane says so.
import { TEMPLATE_NAME, TEMPLATE_PLACES, type Outline, type PullDraft, type PullSection, type Template } from "../../model/index.js";
import { COLOUR_LEGEND, outlineMermaid } from "../../read/mermaid.js";

export type Ticket = { key: string; url: string | null };

type Part = { kind: "kept" | "placeholder" | "blank"; text: string };
/** One section of a template: its heading line, and its lines as kept, placeholder or blank. */
type Section = { heading: string; line: string | null; parts: Part[] };

const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
const CHECKLIST = /^(\s*[-*+]\s+\[)([ xX])(\]\s+)(.*?)\s*$/;
const RULE = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;

/** A template, split at its headings. Lines before the first heading are a section with an empty heading. */
export function parseTemplate(text: string): Section[] {
  const sections: Section[] = [{ heading: "", line: null, parts: [] }];
  let comment = false;
  for (const raw of text.replace(/\r\n/g, "\n").split("\n")) {
    const current = sections[sections.length - 1]!;
    if (comment || /^\s*<!--/.test(raw)) {
      comment = !raw.includes("-->");
      current.parts.push({ kind: "kept", text: raw });
      continue;
    }
    const heading = HEADING.exec(raw);
    if (heading) {
      sections.push({ heading: heading[2]!, line: raw.trimEnd(), parts: [] });
    } else if (raw.trim() === "") {
      current.parts.push({ kind: "blank", text: "" });
    } else {
      current.parts.push({ kind: CHECKLIST.test(raw) || RULE.test(raw) ? "kept" : "placeholder", text: raw.trimEnd() });
    }
  }
  // Lines before the first heading count only when they hold something.
  return sections[0]!.parts.some((part) => part.kind !== "blank") ? sections : sections.slice(1);
}

const checklistOf = (section: Section) =>
  section.parts.flatMap((part) => {
    const item = part.kind === "kept" ? CHECKLIST.exec(part.text) : null;
    return item ? [item[4]!] : [];
  });
/** A section the session must fill: every headed one, and the text before the first heading when it holds a placeholder. */
const needsFill = (section: Section) => section.line !== null || section.parts.some((part) => part.kind === "placeholder");
const label = (heading: string) => (heading === "" ? "the text before the first heading" : `"${heading}"`);

/** The sections a draft gives for a template, as the session must name them: each by its heading, in order. */
export function sectionsToFill(template: Template): { heading: string; checklist: string[] }[] {
  return parseTemplate(template.text)
    .filter(needsFill)
    .map((section) => ({ heading: section.heading, checklist: checklistOf(section) }));
}

/** Every reason a draft does not fill its repo's template, or does not fit the plugin's own shape when the repo has none. */
export function fillRefusals(draft: PullDraft, template: Template | null): string[] {
  const at = draft.repo;
  if (!template) {
    return draft.sections.length > 0
      ? [`${at}: the repo has no pull request template (${TEMPLATE_PLACES.map((place) => (place ? `${place}/` : "") + TEMPLATE_NAME).join(", ")}), so give no sections: the body takes the plugin's own shape.`]
      : [];
  }
  const wanted = sectionsToFill(template);
  const given = draft.sections.map((section) => section.heading);
  if (given.length !== wanted.length || given.some((heading, index) => heading !== wanted[index]!.heading)) {
    return [
      `${at}: give one section per section of ${template.path}, by its heading, in its order: ${wanted.map((each) => label(each.heading)).join(", ")}. Read the template first.`,
    ];
  }
  const problems: string[] = [];
  for (const field of ["why", "changes", "qa"] as const) {
    const carriers = draft.sections.filter((section) => section.carries === field);
    const needed = field !== "qa" || draft.qa.length > 0;
    if (carriers.length > 1 || (needed && carriers.length === 0)) {
      problems.push(`${at}: one section carries ${field}; ${carriers.length === 0 ? "none does" : `${carriers.length} do`}.`);
    }
  }
  draft.sections.forEach((section, index) => {
    const checklist = wanted[index]!.checklist;
    const carried = section.carries === "why" || section.carries === "changes" || (section.carries === "qa" && draft.qa.length > 0);
    if (!carried && section.text === "" && checklist.length === 0) problems.push(`${at}: ${label(section.heading)} is empty. Fill it, or say why it does not apply.`);
    for (const item of section.checked) {
      if (!checklist.includes(item)) problems.push(`${at}: ${label(section.heading)} has no checklist item "${item}".`);
    }
    if (/^#{1,6}\s/m.test(section.text)) problems.push(`${at}: ${label(section.heading)} adds a heading. The template's headings are the structure.`);
    if (section.text.includes("—")) problems.push(`${at}: ${label(section.heading)} holds an em dash.`);
  });
  return problems;
}

const bullets = (items: string[]) => items.map((item) => `- ${item}`).join("\n");
const ticketLine = (tickets: Ticket[]) => tickets.map((ticket) => (ticket.url ? `[${ticket.key}](${ticket.url})` : ticket.key)).join(", ");

/** What a section carries: the ticket links with the why, the pane field, then the session's text. */
function fillOf(section: PullSection, draft: PullDraft, tickets: Ticket[]): string {
  const parts: string[] = [];
  if (section.carries === "why") parts.push(ticketLine(tickets), draft.why);
  if (section.carries === "changes") parts.push(bullets(draft.changes));
  if (section.carries === "qa") parts.push(bullets(draft.qa));
  parts.push(section.text);
  return parts.filter((part) => part.trim() !== "").join("\n\n");
}

/** A section as it goes out: its kept lines where the template has them, the fill where its first placeholder stood. */
function renderSection(section: Section, fill: string, checked: string[]): string {
  const blocks: string[] = [];
  let block: string[] = [];
  let filled = fill === "";
  const close = () => {
    if (block.length > 0) blocks.push(block.join("\n"));
    block = [];
  };
  for (const part of section.parts) {
    if (part.kind === "kept") {
      const item = CHECKLIST.exec(part.text);
      block.push(item && checked.includes(item[4]!) ? `${item[1]}x${item[3]}${item[4]}` : part.text);
    } else {
      close();
      if (part.kind === "placeholder" && !filled) {
        blocks.push(fill);
        filled = true;
      }
    }
  }
  close();
  if (!filled) blocks.push(fill);
  return [section.line, ...blocks].filter((each): each is string => each !== null).join("\n\n");
}

/** The two sections the user adds after the template's own, at its heading level. */
function addedSections(draft: PullDraft, outline: Outline | null, level: string): string[] {
  const danger = [
    `${level} Merge danger`,
    [
      `- **Door:** ${draft.risk.reversible ? "two-way" : "one-way"}. ${draft.risk.undo}`,
      `- **Blast radius:** ${draft.risk.reach}`,
    ].join("\n"),
  ].join("\n\n");
  if (!outline) return [danger];
  return [danger, `${level} Change outline\n\n\`\`\`mermaid\n${outlineMermaid(outline)}\n\`\`\`\n\nText colour: ${COLOUR_LEGEND}.`];
}

/**
 * The body a draft opens with. With a template, its sections in order, then
 * the merge danger and the change outline. Without one, the plugin's own
 * shape: why, what changed, the QA plan, then the same two.
 */
export function pullBody(draft: PullDraft, template: Template | null, tickets: Ticket[], outline: Outline | null): string {
  if (!template) {
    return [
      ["## Why", ticketLine(tickets), draft.why].filter((part) => part !== "").join("\n\n"),
      `## What changed\n\n${bullets(draft.changes)}`,
      ...(draft.qa.length > 0 ? [`## QA plan\n\n${bullets(draft.qa)}`] : []),
      ...addedSections(draft, outline, "##"),
    ].join("\n\n") + "\n";
  }
  const sections = parseTemplate(template.text);
  const filled = draft.sections.slice();
  const out = sections.map((section) => {
    const given = needsFill(section) ? filled.shift() : undefined;
    return renderSection(section, given ? fillOf(given, draft, tickets) : "", given?.checked ?? []);
  });
  const level = sections.find((section) => section.line)?.line?.match(/^#+/)?.[0] ?? "##";
  return [...out.filter((each) => each !== ""), ...addedSections(draft, outline, level)].join("\n\n") + "\n";
}
