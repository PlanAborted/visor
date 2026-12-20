// Pull request templates in the shapes a body is built from, each named by the case it exercises.
// All four share the headings, the comment above each section, a sample ticket link and empty bullets.
const context = "### Context\n\n<!--\n  What problem does this change answer?\n-->\n\n[KEY-XXXX](https://tracker.example.com/browse/KEY-000)\n\n### Solution\n\n<!--\n  How does the change answer it?\n-->\n\n";
const changes = (opener: string) => `### Changes\n\n${opener}\n  Name the main changes (modules, copy, behaviour, etc.)\n-->\n\n-\n\n`;
const screenshots = "### Screenshots / Recordings\n\n<!--\n  Show any visual change.\n  Drop this section when there is none.\n-->\n\n";
const testPlan = (placeholder: string) => `### Test plan\n\n<!--\n  List the steps that check the change by hand.\n-->\n\n${placeholder}\n\n`;
const nestedChecklist =
  "### Checklist\n\n-   [ ] The title follows `[KEY-123] type: description` and stays within 72 characters\n-   [ ] The description links the ticket\n-   [ ] Tests cover the change\n-   [ ] A new setting reaches every place that declares it ([guide](https://docs.example.com/settings)):\n    -   [ ] `settings.schema`\n    -   [ ] `compose.yml` if local runs need it\n    -   [ ] The team vault entry if local runs need it\n    -   [ ] `deploy.yml` if remote runs need it\n    -   [ ] The secret store of each remote environment\n";

/** A nested, indented checklist with a link inside an item, and no rule. */
export const NESTED_CHECKLIST = context + changes("<!--") + screenshots + testPlan("-") + nestedChecklist;
/** The nested checklist, with a test plan placeholder of a bullet holding a rule (`-   ***`). */
export const RULE_BULLET_PLAN = context + changes("<!--") + screenshots + testPlan("-   ***") + nestedChecklist;
/** A `---` rule after the test plan, and backticks in a checklist item. */
export const RULED = `${context}${changes("<!--")}${screenshots}${testPlan("-")}---\n\n### Checklist\n\n-   [ ] The title holds each ticket key in its own brackets (e.g. \`[KEY-123]\`, or \`[KEY-4][KEY-5]\` for several)\n-   [ ] The description links the ticket\n-   [ ] Tests cover the change\n`;
/** A malformed comment opener (`<!--co`) in Changes, and a `---` rule. */
export const BROKEN_COMMENT = `${context}${changes("<!--co")}${screenshots}${testPlan("-")}---\n\n### Checklist\n\n-   [ ] The title holds the ticket key (e.g. \`[KEY-123]\` or \`[KEY-456]\`)\n-   [ ] The description links the ticket\n-   [ ] Tests cover the change\n`;
