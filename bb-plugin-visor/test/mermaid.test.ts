// The C4, outline and ER diagrams as Mermaid source (read/mermaid.ts): the change marks
// survive as text colours and classes, and a label's quotes cannot break the source.
import { test } from "node:test";
import assert from "node:assert/strict";
import { c4Schema, erSchema, flowSchema, outlineSchema, rulesSchema, statesSchema, taskSchema } from "../model/index.js";
import { c4Mermaid, erMermaid, flowMermaid, outlineMermaid, rulesMermaid, statesMermaid, stepsMermaid } from "../read/mermaid.js";

test("a C4 diagram marks each element's change by colour and class, and a one-way element as one-way", () => {
  const source = c4Mermaid(
    c4Schema.parse({
      level: "container",
      scope: "price list",
      elements: [
        { id: "customer", name: "Customer", kind: "person", does: "Opens the \"link\".", change: "untouched" },
        { id: "page", name: "Price page", kind: "container", does: "Shows prices.", change: "added" },
        { id: "db", name: "Database", kind: "database", does: "Holds links.", change: "changed", oneWay: true },
      ],
      links: [{ from: "customer", to: "page", label: "opens the link" }, { from: "page", to: "db", label: "stores it", change: "changed" }],
    }),
  );
  assert.match(source, /n_page ==>\|"<span style='color:color-mix\(in srgb, var\(--warning-text[^']*'>stores it<\/span>"\| n_db/);
  assert.match(source, /^flowchart TD\n/);
  assert.match(source, /n_customer\(\["<span style='--keep:55%;color:color-mix\(in srgb, currentColor 55%, transparent\) '><b>Customer<\/b><br\/><span style='font-size:0\.75em;[^']*'>\[person\]<\/span><br\/>Opens the #quot;link#quot;\.<\/span>"\]\)/);
  assert.match(source, /n_page\["<b><span style='color:color-mix\(in srgb, var\(--diff-added[^']*'>Price page<\/span><\/b>/);
  assert.match(source, /n_db\[\("<b><span style='color:color-mix\(in srgb, var\(--warning-text[^']*'>Database<\/span><\/b>/);
  assert.match(source, /n_customer -->\|"opens the link"\| n_page/);
  assert.doesNotMatch(source, /[+~−] (Price page|Database)/);
  assert.deepEqual(source.split("\n").filter((line) => line.trim().startsWith("class ")).map((line) => line.trim()), [
    "class n_customer untouched",
    "class n_page added",
    "class n_db oneway",
  ]);
});

test("an ER diagram is one box per table, each field coloured by its change", () => {
  const source = erMermaid(
    erSchema.parse({
      entities: [
        { name: "price_lists", change: "untouched", fields: [{ name: "id", type: "uuid", key: "pk" }] },
        { name: "share_links", change: "added", fields: [{ name: "token", type: "text", key: "pk", change: "added" }, { name: "note", type: "text", change: "removed" }] },
      ],
      relations: [{ from: "price_lists", to: "share_links", many: "many", label: "shared by" }, { from: "share_links", to: "price_lists", many: "one", label: "points at" }],
    }),
  );
  assert.match(source, /n_share_links -->\|"1 to 1: points at"\| n_price_lists/);
  assert.match(source, /^%%\{init: [^\n]*\}%%\nflowchart TD/);
  // A field's name takes its change's colour, its type is in italics and its key small; a removed field is struck through whole.
  assert.match(
    source,
    /n_share_links\["<b><span style='color:color-mix\(in srgb, var\(--diff-added[^']*'>share_links<\/span><\/b><span style='display:block;text-align:left;[^']*'><span style='color:color-mix\(in srgb, var\(--diff-added[^']*'>token<\/span> <span style='font-style:italic '>text<\/span> <span style='font-size:0\.75em;[^']*'>PK<\/span><br\/><span style='color:color-mix\(in srgb, var\(--diff-removed[^']*;text-decoration:line-through '>note <span style='font-style:italic '>text<\/span><\/span><\/span>"\]/,
  );
  assert.match(source, /n_price_lists\["<span style='--keep:55%;color:color-mix\(in srgb, currentColor 55%, transparent\) '><b>price_lists<\/b><span style='display:block[^>]*>id <span style='font-style:italic '>uuid<\/span>/);
  assert.match(source, /n_price_lists -->\|"1 to many: shared by"\| n_share_links/);
  assert.match(source, /class n_share_links added/);
  assert.match(source, /class n_price_lists untouched/);
  assert.doesNotMatch(source, /style='[^']*#/);
});

test("an id Mermaid reads as a keyword stays a name in the source", () => {
  const source = c4Mermaid(
    c4Schema.parse({
      level: "container",
      scope: "the end",
      elements: [
        { id: "end", name: "End", kind: "container", does: "Ends.", change: "added" },
        { id: "class", name: "Class", kind: "container", does: "Classes.", change: "untouched" },
      ],
      links: [{ from: "end", to: "class", label: "calls" }],
    }),
  );
  assert.match(source, /n_end -->\|"calls"\| n_class/);
  assert.doesNotMatch(source, /^\s+end\b/m);
});

test("an outline is drawn top to bottom in one column: units by domain, members marked, calls solid and events through their own box", () => {
  const source = outlineMermaid(
    outlineSchema.parse({
      units: [
        {
          id: "share",
          name: "ShareService",
          kind: "service",
          domain: "api/lists",
          change: "added",
          members: [{ name: "share(listId): Promise<Link>", change: "added" }, { name: "props: { id }" }, { name: "-legacy()", change: "removed" }, { name: "token: string", change: "added" }],
        },
        { id: "old", name: "OldShare", kind: "service", domain: "api/lists", change: "removed" },
        { id: "mail", name: "Mailer", kind: "job", change: "untouched", members: [{ name: "send(to)" }] },
      ],
      calls: [{ from: "share", to: "old", label: "no longer: calls it", change: "removed" }, { from: "share", to: "mail", label: "hands it over", change: "added" }],
      events: [{ name: "list.shared", from: "share", to: ["mail"], change: "added" }],
    }),
  );
  // An added field's name takes its colour, and so does an added call's plain label.
  assert.match(source, /<br\/><span style='color:color-mix\(in srgb, var\(--diff-added[^']*'>token<\/span><span style='font-style:italic '>: string<\/span><\/span>"\]/);
  assert.match(source, /n_share -->\|"<span style='color:color-mix\(in srgb, var\(--diff-added[^']*'>hands it over<\/span>"\| n_mail/);
  assert.match(source, /^%%\{init: \{"flowchart": \{"wrappingWidth": \d+\}\}\}%%\nflowchart TD\n/);
  // A domain's real name labels its group; its units sit inside it, each one box with its kind, its name and its members.
  assert.match(source, /subgraph d_0\["<span style='[^']*'>api\/lists<\/span>"\]\n {4}n_share\[/);
  assert.match(source, /n_share\["<span style='font-size:0\.75em;[^']*'>«service»<\/span><br\/><b><span style='color:color-mix\(in srgb, var\(--diff-added[^']*'>ShareService<\/span><\/b>/);
  // A function's name takes its change's colour, its parameters fade and its return type is in italics.
  assert.match(source, /<span style='display:block;text-align:left;[^']*'><span style='color:color-mix\(in srgb, var\(--diff-added[^']*'>share<\/span><span style='color:color-mix\(in srgb, currentColor 60%, transparent\) '>\(listId\)<\/span><span style='font-style:italic '>: Promise#lt;Link#gt;<\/span><br\/>/);
  // An untouched field keeps the text colour, with its type in italics; a removed member is struck through whole.
  assert.match(source, /<br\/>props<span style='font-style:italic '>: \{ id \}<\/span><br\/><span style='color:color-mix\(in srgb, var\(--diff-removed[^']*;text-decoration:line-through '>legacy<span style='color:color-mix\(in srgb, currentColor 60%, transparent\) '>\(\)<\/span><\/span><br\/>/);
  assert.match(source, /\n {2}end\n {2}n_mail\["[^"]*«job»[^"]*<b>Mailer<\/b><span style='display:block;text-align:left;[^']*'>send<span style='color:color-mix\(in srgb, currentColor 60%, transparent\) '>\(to\)<\/span><\/span><\/span>"\]/);
  assert.match(source, /e_list_shared\(\["<span style='color:color-mix\(in srgb, var\(--diff-added[^']*'>list\.shared<\/span>"\]\)/);
  // No change glyph is left: the colour says the change.
  assert.doesNotMatch(source, /[+~−] (ShareService|share|legacy|list\.shared|no longer)/);
  // A label's style never holds a hash, which Mermaid reads as an entity.
  assert.doesNotMatch(source, /style='[^']*#/);
  // Every box sits under the one before it: a pane is narrow, and bb draws a diagram at its width.
  assert.match(source, /n_share ~~~ n_old\n {2}n_old ~~~ n_mail\n {2}n_mail ~~~ e_list_shared/);
  assert.match(source, /n_share -->\|"<span style='color:color-mix\(in srgb, var\(--diff-removed[^']*[^']*'>no longer#58; calls it<\/span>"\| n_old/);
  assert.match(source, /n_share -\.->\|"<span style='font-style:italic;[^']*'>emits<\/span>"\| e_list_shared\n {2}e_list_shared -\.->\|"<span style='[^']*'>handles<\/span>"\| n_mail/);
  assert.match(source, /class n_old removed/);
  assert.match(source, /class n_mail untouched/);
});

test("a removed table is struck through and drawn as removed", () => {
  const source = erMermaid(erSchema.parse({ entities: [{ name: "old_links", change: "removed" }] }));
  assert.match(source, /n_old_links\["<span style='--keep:45%;color:color-mix\(in srgb, currentColor 45%, transparent\) '><b><span style='color:color-mix\(in srgb, var\(--diff-removed[^']*;text-decoration:line-through '>old_links<\/span><\/b><\/span>"\]/);
  assert.match(source, /class n_old_links removed/);
});

test("no line Mermaid's entity step would cut: a label's style and text never read as a style that ends in an entity", () => {
  // Mermaid drops the last ";" of any line matching this, which turns a label's last entity into literal text.
  const cut = /style.*:\S*#.*;/;
  const outline = outlineMermaid(
    outlineSchema.parse({
      units: [
        {
          id: "repo",
          name: "Repo<T>",
          kind: "class",
          change: "removed",
          members: [{ name: "find(a:Map<K>): T", change: "removed" }, { name: "keys: Set<K>", change: "added" }],
        },
      ],
      events: [{ name: "repo:<saved>", from: "repo", change: "removed" }],
    }),
  );
  const er = erMermaid(erSchema.parse({ entities: [{ name: "old<links>", change: "removed", fields: [{ name: "a:b<c>", type: "text", change: "removed" }] }] }));
  const c4 = c4Mermaid(
    c4Schema.parse({
      level: "container",
      scope: "s",
      elements: [
        { id: "a", name: "Repo<T>", kind: "container", tech: "a:b<c>", does: "x:<y>", change: "removed" },
        { id: "b", name: "B", kind: "container", does: "B.", change: "added" },
      ],
      links: [{ from: "a", to: "b", label: "a:<b>", change: "removed" }],
    }),
  );
  for (const line of [outline, er, c4].flatMap((source) => source.split("\n"))) assert.doesNotMatch(line, cut);
});

test("no diagram kind fades with opacity, which WebKit draws outside the drawing: a faded box fades its edge, fill and text colour", () => {
  const sources = {
    c4: c4Mermaid(
      c4Schema.parse({
        level: "container",
        scope: "fade",
        elements: [
          { id: "old", name: "Old", kind: "container", does: "Goes.", change: "removed" },
          { id: "same", name: "Same", kind: "container", does: "Stays.", change: "untouched" },
          { id: "store", name: "Store", kind: "database", does: "Keeps.", change: "untouched", oneWay: true },
        ],
        links: [{ from: "old", to: "same", label: "calls" }],
      }),
    ),
    outline: outlineMermaid(
      outlineSchema.parse({
        units: [
          { id: "u", name: "Unit", kind: "service", change: "untouched", members: [{ name: "run(a)" }] },
          { id: "n", name: "New", kind: "service", change: "added" },
          { id: "m", name: "Mixed", kind: "service", change: "untouched", members: [{ name: "go()", change: "changed" }] },
        ],
        calls: [],
        events: [{ name: "gone", from: "n", to: ["u"], change: "removed" }],
      }),
    ),
    er: erMermaid(erSchema.parse({ entities: [{ name: "rows", change: "untouched", fields: [{ name: "id", type: "uuid", key: "pk" }] }, { name: "links", change: "added" }, { name: "mixed", change: "untouched", fields: [{ name: "note", type: "text", change: "changed" }] }] })),
    rules: rulesMermaid(
      rulesSchema.parse({
        conditions: ["Who"],
        cases: [
          { when: ["shop"], outcome: "Full", line: 1 },
          { when: ["customer"], outcome: "Half", change: "removed", line: 1 },
        ],
      }),
    ),
    states: statesMermaid(statesSchema.parse([{ field: "t.s", states: [{ name: "on" }, { name: "off", change: "removed" }], transitions: [{ from: "on", to: "off", event: "stop" }] }])[0]!),
    steps: stepsMermaid(taskSchema.parse({ steps: [{ title: "Later", owner: "claude" }] }).steps),
    flow: flowMermaid(flowSchema.parse({ participants: ["a", "b"], messages: [{ from: "a", to: "b", label: "go" }] }), new Map()),
  };
  for (const [kind, source] of Object.entries(sources)) assert.doesNotMatch(source, /(?<![-\w])opacity:/, kind);
  const fadedLabel = (keeps: number) => new RegExp(`\\["<span style='--keep:${keeps}%;color:color-mix\\(in srgb, currentColor ${keeps}%, transparent\\) '>`);
  const line = (source: string, id: string) => {
    const found = source.split("\n").find((each) => each.includes(`${id}[`));
    assert.ok(found, `${id} is drawn`);
    return found;
  };
  assert.match(sources.c4, /classDef removed [^\n]*stroke-opacity:0\.45,fill-opacity:0\.45/);
  assert.match(sources.c4, /classDef untouched stroke-opacity:0\.55,fill-opacity:0\.55/);
  // A faded box's coloured text fades too: its label hands its share down to the change's colour.
  assert.match(line(sources.c4, "n_old"), /\["<span style='--keep:45%;color:color-mix\(in srgb, currentColor 45%, transparent\) '><b><span style='color:color-mix\(in srgb, var\(--diff-removed[^']*\) var\(--keep, 100%\), transparent\);text-decoration:line-through '>Old</);
  assert.match(line(sources.c4, "n_same"), fadedLabel(55));
  assert.match(line(sources.outline, "n_u"), fadedLabel(55));
  assert.doesNotMatch(line(sources.outline, "n_n"), fadedLabel(55));
  assert.match(line(sources.er, "n_rows"), fadedLabel(55));
  // A label fades with its box's class, not its own change: these boxes do not fade.
  assert.doesNotMatch(line(sources.c4, "n_store"), fadedLabel(55));
  assert.doesNotMatch(line(sources.outline, "n_m"), fadedLabel(55));
  assert.doesNotMatch(line(sources.er, "n_mixed"), fadedLabel(55));
  assert.match(sources.outline, new RegExp(`e_gone\\(${fadedLabel(45).source}`));
  assert.match(line(sources.rules, "o_0"), fadedLabel(55));
  assert.match(line(sources.rules, "o_1"), fadedLabel(45));
  assert.match(sources.states, /state "<span style='--keep:45%;color:color-mix\(in srgb, currentColor 45%, transparent\) '>off<\/span>" as s_2/);
  assert.match(sources.steps, /classDef todo stroke-opacity:0\.55,fill-opacity:0\.55/);
  assert.match(line(sources.steps, "s_1"), fadedLabel(55));
});
