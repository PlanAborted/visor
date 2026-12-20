// A pull request's body follows its repo's own template: every heading,
// comment, checklist item and rule stays, the sections are filled where the
// placeholders stood, and only the merge danger and the change outline follow.
// Built from templates in each shape a body meets, and from a repo with none.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pullDraftSchema, type PullDraft, type Template } from "../model/index.js";
import entry from "../host.js";
import { fillRefusals, pullBody, sectionsToFill } from "../domains/pulls/body.js";
import { BROKEN_COMMENT, NESTED_CHECKLIST, RULE_BULLET_PLAN, RULED } from "./templates.js";
import { git, tempDir } from "./support/repo.js";

const TICKETS = [{ key: "KEY-101", url: "https://tracker.example.com/browse/KEY-101" }];
const OUTLINE = {
  units: [{ id: "prefs", name: "ReminderPreferencesService", kind: "service", domain: "reminders", change: "added" as const, members: [{ name: "save(userId, input)", change: "added" as const }] }],
  calls: [],
  events: [],
};
const FILLED = [
  { heading: "Context", carries: "why", text: "" },
  { heading: "Solution", text: "The api keeps one reminder set per User." },
  { heading: "Changes", carries: "changes", text: "**Misc:** the docs name the new routes." },
  { heading: "Screenshots / Recordings", text: "None: the change is in the API only." },
  { heading: "Test plan", carries: "qa", text: "Integration tests cover each route." },
  { heading: "Checklist", checked: ["The description links the ticket"] },
];
const draft = (sections: unknown[] = FILLED, extra: Record<string, unknown> = {}): PullDraft =>
  pullDraftSchema.parse({
    repo: "shop-app",
    title: "[KEY-101] feat(api): store reminder preferences per user",
    why: "The apps need one reminder set per user.",
    changes: ["New routes read, save and clear the set.", "Account deletion clears it."],
    qa: ["Save a set as a User with a plan, then read it."],
    risk: { reversible: false, undo: "The table stays after a revert.", reach: "App users with reminders." },
    sections,
    ...extra,
  });
const at = (path: string, text: string): Template => ({ path, text });
const headings = (body: string) => body.split("\n").filter((line) => /^#{1,6} /.test(line));
/** Every line of the template that the body must carry: headings, comments, checklist items and rules. */
const keptLines = (text: string) =>
  text.split("\n").filter((line, index, lines) => {
    const inComment = lines.slice(0, index + 1).join("\n").lastIndexOf("<!--") > lines.slice(0, index).join("\n").lastIndexOf("-->");
    return /^#{1,6} /.test(line) || inComment || /^\s*[-*+]\s+\[[ xX]\]/.test(line) || /^\s*-{3,}\s*$/.test(line);
  });

for (const [shape, text] of [["a nested checklist", NESTED_CHECKLIST], ["a rule bullet in the test plan", RULE_BULLET_PLAN], ["a rule after the test plan", RULED], ["a malformed comment opener", BROKEN_COMMENT]] as const) {
  test(`${shape}: the body keeps every heading, comment, checklist item and rule of its template`, () => {
    const template = at(".github/PULL_REQUEST_TEMPLATE.md", text);
    assert.deepEqual(sectionsToFill(template).map((each) => each.heading), ["Context", "Solution", "Changes", "Screenshots / Recordings", "Test plan", "Checklist"]);
    assert.deepEqual(fillRefusals(draft(), template), []);
    const body = pullBody(draft(), template, TICKETS, OUTLINE);
    for (const line of keptLines(text)) {
      const ticked = line.replace("[ ] The description links the ticket", "[x] The description links the ticket");
      assert.ok(body.includes(ticked), `${shape} lost: ${line}`);
    }
    // Only the merge danger and the change outline follow the template's last section, at its level.
    assert.deepEqual(headings(body), [...headings(text), "### Merge danger", "### Change outline"]);
    // The placeholders are gone: the sample ticket link and the empty bullets.
    assert.ok(!body.includes("KEY-XXXX"), "the sample ticket link stays");
    assert.ok(!/^-\s*(\*\*\*)?$/m.test(body), "an empty bullet stays");
  });
}

test("each section is filled where its placeholder stood, the ticket links with the why", () => {
  const body = pullBody(draft(), at(".github/PULL_REQUEST_TEMPLATE.md", RULED), TICKETS, null);
  const context = body.slice(body.indexOf("### Context"), body.indexOf("### Solution"));
  assert.equal(
    context.trim(),
    "### Context\n\n<!--\n  What problem does this change answer?\n-->\n\n[KEY-101](https://tracker.example.com/browse/KEY-101)\n\nThe apps need one reminder set per user.",
  );
  const plan = body.slice(body.indexOf("### Test plan"), body.indexOf("### Checklist"));
  // The template's rule stays after the fill, where the template has it.
  assert.equal(
    plan.trim(),
    "### Test plan\n\n<!--\n  List the steps that check the change by hand.\n-->\n\n- Save a set as a User with a plan, then read it.\n\nIntegration tests cover each route.\n\n---",
  );
  assert.match(body, /### Changes\n\n<!--\n {2}Name the main changes \(modules, copy, behaviour, etc\.\)\n-->\n\n- New routes read, save and clear the set\.\n- Account deletion clears it\.\n\n\*\*Misc:\*\*/);
  assert.match(body, /### Merge danger\n\n- \*\*Door:\*\* one-way\. The table stays after a revert\.\n- \*\*Blast radius:\*\* App users with reminders\.\n$/);
});

test("the change outline is the built outline, drawn by GitHub from its Mermaid source, with its colours named under it", () => {
  const body = pullBody(draft(), at(".github/PULL_REQUEST_TEMPLATE.md", NESTED_CHECKLIST), TICKETS, OUTLINE);
  assert.match(body, /### Change outline\n\n```mermaid\n%%\{init: [^\n]*\}%%\nflowchart TD\n[\s\S]*ReminderPreferencesService[\s\S]*'color:color-mix\(in srgb, var\(--diff-added[^']*'>save<\/span><span style='color:color-mix\(in srgb, currentColor 60%, transparent\) '>\(userId, input\)[\s\S]*\n```\n\nText colour: green: added · orange: changed · red, struck: removed\.\n$/);
});

test("a nested checklist item is ticked by its own words, and the rest stay as the template has them", () => {
  const body = pullBody(
    draft(FILLED.map((each) => (each.heading === "Checklist" ? { ...each, checked: ["`settings.schema`"], text: "No new settings." } : each))),
    at(".github/PULL_REQUEST_TEMPLATE.md", RULE_BULLET_PLAN),
    TICKETS,
    null,
  );
  assert.ok(body.includes("    -   [x] `settings.schema`"));
  assert.ok(body.includes("-   [ ] The description links the ticket"));
  assert.match(body, /The secret store of each remote environment\n\nNo new settings\./);
});

test("a draft that does not fill the template is refused with every reason, naming the template's sections", () => {
  const template = at(".github/PULL_REQUEST_TEMPLATE.md", NESTED_CHECKLIST);
  const missing = fillRefusals(draft(FILLED.slice(0, 5)), template);
  assert.equal(missing.length, 1);
  assert.match(missing[0]!, /shop-app: give one section per section of \.github\/PULL_REQUEST_TEMPLATE\.md, by its heading, in its order: "Context", "Solution", "Changes", "Screenshots \/ Recordings", "Test plan", "Checklist"/);
  const wrong = fillRefusals(
    draft([
      { heading: "Context", text: "Why." },
      { heading: "Solution", text: "" },
      { heading: "Changes", carries: "changes", text: "## A heading of its own" },
      { heading: "Screenshots / Recordings", text: "None — API only." },
      { heading: "Test plan", carries: "qa" },
      { heading: "Checklist", checked: ["Tests pass"] },
    ]),
    template,
  );
  assert.deepEqual(wrong, [
    "shop-app: one section carries why; none does.",
    'shop-app: "Solution" is empty. Fill it, or say why it does not apply.',
    'shop-app: "Changes" adds a heading. The template\'s headings are the structure.',
    'shop-app: "Screenshots / Recordings" holds an em dash.',
    'shop-app: "Checklist" has no checklist item "Tests pass".',
  ]);
});

test("a repo with no template takes no sections, and its body takes the plugin's own shape", () => {
  assert.match(fillRefusals(draft(), null)[0]!, /shop-app: the repo has no pull request template \(\.github\/pull_request_template\.md, pull_request_template\.md, docs\/pull_request_template\.md\), so give no sections/);
  const body = pullBody(draft([]), null, TICKETS, null);
  assert.deepEqual(headings(body), ["## Why", "## What changed", "## QA plan", "## Merge danger"]);
  assert.match(body, /^## Why\n\n\[KEY-101\]\(https:\/\/tracker\.example\.com\/browse\/KEY-101\)\n\nThe apps need/);
});

test("text before the first heading is a section only when it holds a placeholder", () => {
  const template = at("pull_request_template.md", "Describe the change.\n\n## Testing\n\n-\n");
  assert.deepEqual(sectionsToFill(template).map((each) => each.heading), ["", "Testing"]);
  const filled = draft([{ heading: "", carries: "why", text: "" }, { heading: "Testing", carries: "qa" }], { changes: ["One change."] });
  assert.deepEqual(fillRefusals(filled, template), ["shop-app: one section carries changes; none does."]);
  const commented = at("pull_request_template.md", "<!-- Keep it short. -->\n\n## Summary\n");
  assert.deepEqual(sectionsToFill(commented).map((each) => each.heading), ["Summary"]);
  assert.match(pullBody(draft([{ heading: "Summary", carries: "why", text: "**Changes:** see below." }]), commented, [], null), /^<!-- Keep it short\. -->\n\n## Summary\n\nThe apps need/);
});

// ── Where the host finds the template ─────────────────────────────────────

const find = (path: string) => (entry.handlers.pullTemplate as unknown as (input: unknown) => Promise<Template | null>)({ path });
const repo = (t: TestContext, files: Record<string, string>) => {
  const root = tempDir(t, "template-");
  git(root, "init", "-q");
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(join(root, file, ".."), { recursive: true });
    writeFileSync(join(root, file), text);
  }
  return root;
};

test("the host finds the template where GitHub does, in any case, .github first", async (t) => {
  assert.deepEqual(await find(repo(t, { ".github/PULL_REQUEST_TEMPLATE.md": "## A\n" })), { path: ".github/PULL_REQUEST_TEMPLATE.md", text: "## A\n" });
  assert.deepEqual(await find(repo(t, { "docs/pull_request_template.md": "## B\n" })), { path: "docs/pull_request_template.md", text: "## B\n" });
  assert.deepEqual(await find(repo(t, { "Pull_Request_Template.md": "## C\n", ".github/pull_request_template.md": "## D\n" })), { path: ".github/pull_request_template.md", text: "## D\n" });
  // A folder of templates is not a default body on GitHub, so it is none here.
  assert.equal(await find(repo(t, { ".github/PULL_REQUEST_TEMPLATE/feature.md": "## E\n", "README.md": "x" })), null);
});
