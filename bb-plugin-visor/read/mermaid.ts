// The C4, outline and ER diagrams of a plan or a report, as Mermaid source. The
// session gives each diagram as data, so the plugin can check it (every link
// names its elements, the change is marked); bb's Mermaid draws it, so the
// user gets its full-screen view, its zoom and its source.
//
// Colors follow one rule: a box's edge is cyan where the work touches it,
// magenta where a revert does not undo it, faded where it leaves it alone; its
// text is green where added, orange where changed, red and struck where removed.
import type { C4, Change, Er, Flow, Outline, Rules, StateMachine, Step, StepState } from "../model/index.js";

const CYAN = "#4fa6a0";
const MAGENTA = "#c46fa5";
/** A change's text colour by name, for a legend: the drawing shows it, a legend names it. */
export const COLOUR: Record<Exclude<Change, "untouched">, string> = { added: "green", changed: "orange", removed: "red, struck" };
/** The legend line under a drawing where no colour shows it, as in a pull request body. */
export const COLOUR_LEGEND = (Object.entries(COLOUR) as [Change, string][]).map(([change, colour]) => `${colour}: ${change}`).join(" · ");
/**
 * Text inside a quoted Mermaid label: its quotes, angle brackets and colons as entities. Mermaid drops the last ";"
 * of a line that reads as a style ending in an entity (/style.*:\S*#.*;/), which shows that entity as text: a colon
 * of the text never starts that run, and `styled` ends every style in a space.
 */
const quoted = (text: string) => text.replace(/"/g, "#quot;").replace(/</g, "#lt;").replace(/>/g, "#gt;").replace(/:/g, "#58;");
/**
 * Text after a colon in a sequence or a state diagram: their lexers end the text at a ";" and a "#", so each is an
 * entity before the quoting a label takes.
 */
const lineText = (text: string) => quoted(text.replace(/[#;]/g, (mark) => (mark === "#" ? "#35;" : "#59;")));
/** A word Mermaid takes as a name or a type. */
const word = (text: string) => text.replace(/[^\w]/g, "_");
/** A node's id in the source: prefixed, so an id Mermaid reads as a keyword (end, class, style) stays a name. Its label carries what the user reads. */
const node = (id: string) => `n_${word(id)}`;

/**
 * How much of its colour a faded part keeps. A fade is never `opacity`: Mermaid copies a box's style onto its label's
 * HTML, and WebKit (the bb phone app) paints HTML with opacity inside an SVG on a layer of its own, outside the
 * drawing's scale and place. So a box fades its edge and fill, and its text fades its colour.
 */
const KEEPS = { muted: 0.65, params: 0.6, removed: 0.45, untouched: 0.55, todo: 0.55 } as const;
const PERCENT = 100;
/** A label style that fades the text's colour toward transparent, keeping `keeps` of it. */
const fade = (keeps: number) => `color:color-mix(in srgb, currentColor ${Math.round(keeps * PERCENT)}%, transparent)`;
/** A box style that fades its edge and fill; Mermaid's classDef refuses the parentheses of a colour function. */
const fadeBox = (keeps: number) => `stroke-opacity:${keeps},fill-opacity:${keeps}`;
/** The classes whose box fades, by name: their label fades with them, as `faded` wraps it. */
const FADED_CLASSES: Readonly<Record<string, number>> = { removed: KEEPS.removed, untouched: KEEPS.untouched, todo: KEEPS.todo };
/** The share of a change's colour a label keeps, inherited from a faded box's label: all of it outside one. */
const KEEP = "--keep";
/** A box's label in the fade its class gives the box, a change's colour in it included, or as it is when the class does not fade. */
const faded = (name: string | null, html: string) => {
  const keeps = name ? FADED_CLASSES[name] : undefined;
  return keeps ? styled(`${KEEP}:${Math.round(keeps * PERCENT)}%;${fade(keeps)}`, html) : html;
};
/** A change's colour, keeping the share of it its box's label gives. */
const changeColour = (token: string) => `color:color-mix(in srgb, ${token} var(${KEEP}, 100%), transparent)`;

const CLASSES = [
  `classDef added stroke:${CYAN},stroke-width:2px`,
  `classDef changed stroke:${CYAN},stroke-width:2px,stroke-dasharray:6 3`,
  `classDef removed stroke-dasharray:2 2,${fadeBox(KEEPS.removed)}`,
  `classDef untouched ${fadeBox(KEEPS.untouched)}`,
  `classDef oneway stroke:${MAGENTA},stroke-width:2px,stroke-dasharray:6 3`,
];

/**
 * A change's colour, as a label style: bb's own diff tokens, with a fallback for a host that lacks them (GitHub).
 * A label's style never holds a hash: Mermaid reads "#...;" as an entity and drops the whole style.
 */
const CHANGE_STYLE: Record<Change, string> = {
  added: changeColour("var(--diff-added, oklch(65% 0.15 163))"),
  changed: changeColour("var(--warning-text, oklch(65% 0.15 50))"),
  removed: `${changeColour("var(--diff-removed, oklch(60% 0.19 22))")};text-decoration:line-through`,
  untouched: "",
};
const MUTED = fade(KEEPS.muted);
const KIND_STYLE = `font-size:0.75em;${MUTED}`;
const DOMAIN_STYLE = `font-weight:600;letter-spacing:0.05em;${MUTED}`;
const PARAMS_STYLE = fade(KEEPS.params);
const TYPE_STYLE = "font-style:italic";
const EDGE_STYLE = `font-style:italic;${MUTED}`;
/**
 * Members read left to right; the padding keeps an italic type's last letter inside the box. A block span, never a
 * div: Mermaid wraps a label in a p, and a div would close it, leaving the members outside the size a host gives a p.
 */
const MEMBERS_STYLE = "display:block;text-align:left;padding-right:0.3em";
const members = (lines: string[]) => (lines.length > 0 ? styled(MEMBERS_STYLE, lines.join("<br/>")) : "");
/** A wrapping width wider than any signature, so a member's line stays whole. Prose labels wrap at bb's own width. */
const WHOLE_LINES = '%%{init: {"flowchart": {"wrappingWidth": 900}}}%%';

/** Label text in a span of its own style; plain when the style is empty. */
const styled = (style: string, html: string) => (style ? `<span style='${style} '>${html}</span>` : html);
const FUNCTION = /^([\w$.[\]]+)\s*\((.*)\)\s*(?::\s*(.+))?$/;
const FIELD = /^([\w$.[\]]+)\s*:\s*(.+)$/;

/**
 * A member or a call as label HTML: a function's name in its change's colour, its parameters faded and its return
 * type in italics; a field's name coloured and its type in italics; any other text coloured whole. A removed one is
 * struck through whole.
 */
function signature(change: Change, text: string): string {
  const fn = FUNCTION.exec(text);
  const field = fn ? null : FIELD.exec(text);
  const colour = change === "removed" ? "" : CHANGE_STYLE[change];
  const typed = (type: string | undefined) => (type ? styled(TYPE_STYLE, `: ${quoted(type)}`) : "");
  const html = fn
    ? `${styled(colour, quoted(fn[1]))}${styled(PARAMS_STYLE, `(${quoted(fn[2])})`)}${typed(fn[3])}`
    : field
      ? `${styled(colour, quoted(field[1]))}${typed(field[2])}`
      : styled(colour, quoted(text));
  return change === "removed" ? styled(CHANGE_STYLE.removed, html) : html;
}

/**
 * Drawn top to bottom in one column, as bb draws every diagram at the pane's width: a unit is one box with its kind,
 * its name and each member on its own whole, left-aligned line, coloured by its change; the units of one domain sit
 * in one group, and each box sits under the one before it. A call is a solid arrow; an event is its own rounded box,
 * with a dashed arrow from the unit that emits it to each unit that handles it.
 */
export function outlineMermaid(outline: Outline): string {
  // A member's own visibility mark would read as a change mark: the colour says the change.
  const member = (each: Outline["units"][number]["members"][number]) => signature(each.change, each.name.replace(/^[-+#~]+\s*/, ""));
  const event = (name: string) => `e_${word(name)}`;
  // A unit the work leaves alone, members and all, fades like an untouched C4 element.
  const classOf = (change: Change, members: Change[]) => (change === "untouched" ? (members.every((each) => each === "untouched") ? "untouched" : null) : change);
  const unitClass = (unit: Outline["units"][number]) => classOf(unit.change, unit.members.map((each) => each.change));
  const box = (unit: Outline["units"][number]) => {
    const head = [styled(KIND_STYLE, `«${quoted(unit.kind)}»`), `<b>${styled(CHANGE_STYLE[unit.change], quoted(unit.name))}</b>`].join("<br/>");
    return `${node(unit.id)}["${faded(unitClass(unit), `${head}${members(unit.members.map(member))}`)}"]`;
  };
  const domains = [...new Set(outline.units.flatMap((unit) => (unit.domain ? [unit.domain] : [])))];
  const order = [...domains.flatMap((domain) => outline.units.filter((unit) => unit.domain === domain)), ...outline.units.filter((unit) => !unit.domain)];
  const grouped = [
    ...domains.flatMap((domain, index) => [
      `  subgraph d_${index}["${styled(DOMAIN_STYLE, quoted(domain))}"]`,
      ...outline.units.filter((unit) => unit.domain === domain).map((unit) => `    ${box(unit)}`),
      "  end",
    ]),
    ...outline.units.filter((unit) => !unit.domain).map((unit) => `  ${box(unit)}`),
  ];
  const events = outline.events.map((each) => `  ${event(each.name)}(["${faded(classOf(each.change, []), styled(CHANGE_STYLE[each.change], quoted(each.name)))}"])`);
  // An invisible link from each box to the next holds them in one column.
  const ids = [...order.map((unit) => node(unit.id)), ...outline.events.map((each) => event(each.name))];
  const column = ids.slice(1).map((id, index) => `  ${ids[index]} ~~~ ${id}`);
  const calls = outline.calls.map((call) => `  ${node(call.from)} -->|"${signature(call.change, call.label)}"| ${node(call.to)}`);
  const flows = outline.events.flatMap((each) => [
    `  ${node(each.from)} -.->|"${styled(EDGE_STYLE, "emits")}"| ${event(each.name)}`,
    ...each.to.map((to) => `  ${event(each.name)} -.->|"${styled(EDGE_STYLE, "handles")}"| ${node(to)}`),
  ]);
  const classes = [
    ...outline.units.map((unit) => [node(unit.id), unitClass(unit)] as const),
    ...outline.events.map((each) => [event(each.name), classOf(each.change, [])] as const),
  ].flatMap(([id, name]) => (name ? [`  class ${id} ${name}`] : []));
  return [WHOLE_LINES, "flowchart TD", ...grouped, ...events, ...column, ...calls, ...flows, ...CLASSES.map((line) => `  ${line}`), ...classes].join("\n");
}

/** A C4 element's box: its name bold in its change's colour, its kind and technology small and faded, what it does plain. */
export function c4Mermaid(diagram: C4): string {
  const classOf = (element: C4["elements"][number]) => (element.oneWay ? "oneway" : element.change);
  const nodes = diagram.elements.map((element) => {
    const what = [element.kind, element.tech].filter(Boolean).join(", ");
    const text = [`<b>${styled(CHANGE_STYLE[element.change], quoted(element.name))}</b>`, styled(KIND_STYLE, `[${quoted(what)}]`), quoted(element.does)].join("<br/>");
    const label = faded(classOf(element), text);
    const shape = element.kind === "person" ? `(["${label}"])` : element.kind === "database" ? `[("${label}")]` : `["${label}"]`;
    return `  ${node(element.id)}${shape}`;
  });
  const links = diagram.links.map(
    (link) => `  ${node(link.from)} ${link.change === "untouched" ? "-->" : "==>"}|"${styled(CHANGE_STYLE[link.change], quoted(link.label))}"| ${node(link.to)}`,
  );
  const classes = diagram.elements.map((element) => `  class ${node(element.id)} ${classOf(element)}`);
  return ["flowchart TD", ...nodes, ...links, ...CLASSES.map((line) => `  ${line}`), ...classes].join("\n");
}

/**
 * Drawn as a flowchart, one box per table, as the outline draws a unit: Mermaid's erDiagram stripes its rows light
 * on light in bb's theme, and a class diagram's members refuse the label HTML that colours a change. A field's name
 * takes its change's colour, its type is in italics and its key small and faded; a removed field is struck through.
 */
export function erMermaid(er: Er): string {
  const row = (field: Er["entities"][number]["fields"][number]) => {
    const html = `${styled(field.change === "removed" ? "" : CHANGE_STYLE[field.change], quoted(field.name))} ${styled(TYPE_STYLE, quoted(field.type))}${field.key ? ` ${styled(KIND_STYLE, field.key.toUpperCase())}` : ""}`;
    return field.change === "removed" ? styled(CHANGE_STYLE.removed, html) : html;
  };
  // A table the work leaves alone, fields and all, fades like an untouched C4 element.
  const classOf = (entity: Er["entities"][number]) =>
    entity.change === "untouched" ? (entity.fields.every((field) => field.change === "untouched") ? "untouched" : null) : entity.change;
  const tables = er.entities.map((entity) => {
    const name = `<b>${styled(CHANGE_STYLE[entity.change], quoted(entity.name))}</b>`;
    return `  ${node(entity.name)}["${faded(classOf(entity), `${name}${members(entity.fields.map(row))}`)}"]`;
  });
  const relations = er.relations.map((relation) => `  ${node(relation.from)} -->|"1 to ${relation.many === "many" ? "many" : "1"}: ${quoted(relation.label)}"| ${node(relation.to)}`);
  const classes = er.entities.flatMap((entity) => (classOf(entity) ? [`  class ${node(entity.name)} ${classOf(entity)}`] : []));
  return [WHOLE_LINES, "flowchart TD", ...tables, ...relations, ...CLASSES.map((line) => `  ${line}`), ...classes].join("\n");
}

/** The band behind a message the work adds, changes or removes: the cyan of a touched box, faint, so its text reads in either theme. */
/** How much of the cyan the band behind a touched message lets through: faint, so its text reads in either theme. */
const BAND_ALPHA = 0.18;
/** Where each of red, green and blue sits in a #rrggbb colour, and how it reads. */
const HEX = { at: [1, 3, 5], digits: 2, base: 16 } as const;
const TOUCHED_BAND = `rgba(${HEX.at.map((at) => parseInt(CYAN.slice(at, at + HEX.digits), HEX.base)).join(", ")}, ${BAND_ALPHA})`;

/**
 * How it flows, as a Mermaid sequence: each participant by the name its C4 element or outline unit has, each message
 * top to bottom, and a band behind each message the work touches, its change named after its label. A sequence's
 * message takes no HTML colour, so the band and the word carry the change.
 */
export function flowMermaid(flow: Flow, names: ReadonlyMap<string, string>): string {
  const participants = flow.participants.map((id) => `  participant ${node(id)} as ${lineText(names.get(id) ?? id)}`);
  const messages = flow.messages.flatMap((message) => {
    const sent = `  ${node(message.from)}->>${node(message.to)}: ${lineText(message.label)}`;
    return message.change === "untouched" ? [sent] : [`  rect ${TOUCHED_BAND}`, `${sent} (${message.change})`, "  end"];
  });
  return ["sequenceDiagram", ...participants, ...messages].join("\n");
}

/**
 * A rule of more conditions than a table holds, as a tree read left to right: each level one condition, each branch
 * one of its values, each leaf a case's outcome in its change's colour, with what it was struck before it.
 */
export function rulesMermaid(rules: Rules): string {
  const nodes = new Map<string, string>();
  const edges = new Set<string>();
  const id = (path: readonly string[]) => `r_${nodes.size}_${word(path.join("_"))}`;
  const ids = new Map<string, string>();
  const nodeOf = (path: readonly string[], label: string) => {
    const key = JSON.stringify(path);
    const known = ids.get(key);
    if (known) return known;
    const made = id(path);
    ids.set(key, made);
    nodes.set(made, label);
    return made;
  };
  const leaves: string[] = [];
  for (const [index, each] of rules.cases.entries()) {
    let parent: string | null = null;
    for (const [level, value] of each.when.entries()) {
      const label = `${styled(KIND_STYLE, quoted(rules.conditions[level] ?? ""))}<br/>${quoted(value)}`;
      const at = nodeOf(each.when.slice(0, level + 1), label);
      if (parent) edges.add(`  ${parent} --> ${at}`);
      parent = at;
    }
    const was = each.was ? `${styled(CHANGE_STYLE.removed, quoted(each.was))}<br/>` : "";
    const leaf = `o_${index}`;
    leaves.push(`  ${leaf}["${faded(each.change, `${was}<b>${styled(CHANGE_STYLE[each.change], quoted(each.outcome))}</b><br/>${styled(KIND_STYLE, `line ${each.line}`)}`)}"]`);
    edges.add(`  ${parent} --> ${leaf}`);
  }
  const drawn = [...nodes].map(([at, label]) => `  ${at}["${label}"]`);
  const classes = rules.cases.map((each, index) => `  class o_${index} ${each.change}`);
  return ["flowchart LR", ...drawn, ...leaves, ...edges, ...CLASSES.map((line) => `  ${line}`), ...classes].join("\n");
}

/**
 * One field's states as a Mermaid state diagram: each state a box marked as the work touches it, each transition an
 * arrow labelled with its event, its change named after it, as a transition's label takes no HTML colour.
 */
export function statesMermaid(machine: StateMachine): string {
  // By its place, not its name: "on hold" and "on-hold" are two states and one word.
  const id = (name: string) => `s_${machine.states.findIndex((state) => state.name === name) + 1}`;
  const states = machine.states.map((state) => `  state "${faded(state.change, quoted(state.name))}" as ${id(state.name)}`);
  const transitions = machine.transitions.map(
    (transition) => `  ${id(transition.from)} --> ${id(transition.to)}: ${lineText(transition.event)}${transition.change === "untouched" ? "" : ` (${transition.change})`}`,
  );
  const classes = machine.states.map((state) => `  class ${id(state.name)} ${state.change}`);
  return ["stateDiagram-v2", ...states, ...transitions, ...CLASSES.map((line) => `  ${line}`), ...classes].join("\n");
}

/** A step's box by its state: done in cyan, in hand bold, waiting dashed, to do faded. */
const STEP_CLASSES: Record<StepState, string> = {
  done: `classDef done stroke:${CYAN},stroke-width:2px`,
  doing: "classDef doing stroke-width:3px",
  waiting: "classDef waiting stroke-dasharray:6 3",
  todo: `classDef todo ${fadeBox(KEEPS.todo)}`,
};

/**
 * The steps as a graph: one box per repo holding its steps in order, an arrow from each step to the next, and a
 * dashed arrow into a step from the task it waits on, named by the step's waitsOnName.
 */
export function stepsMermaid(steps: readonly Step[]): string {
  const box = (index: number) => `s_${index + 1}`;
  const label = (step: Step, index: number) =>
    `${box(index)}["${faded(step.state, `${index + 1}. ${quoted(step.title)}${step.afterLanding ? `<br/>${styled(KIND_STYLE, "after it lands")}` : ""}`)}"]`;
  const repos = [...new Set(steps.map((step) => step.repo))];
  const groups = repos.flatMap((repo, at) => {
    const indent = repo === null ? "  " : "    ";
    const inside = steps.flatMap((step, index) => (step.repo === repo ? [`${indent}${label(step, index)}`] : []));
    return repo === null ? inside : [`  subgraph r_${at}["${quoted(repo)}"]`, ...inside, "  end"];
  });
  const order = steps.slice(1).map((_, index) => `  ${box(index)} --> ${box(index + 1)}`);
  const waits = steps.flatMap((step, index) =>
    step.waitsOn ? [`  w_${index + 1}(["${styled(KIND_STYLE, "waits on")}<br/>${quoted(step.waitsOnName ?? "another task")}"])`, `  w_${index + 1} -.-> ${box(index)}`] : [],
  );
  const classes = steps.map((step, index) => `  class ${box(index)} ${step.state}`);
  return ["flowchart TD", ...groups, ...order, ...waits, ...Object.values(STEP_CLASSES).map((line) => `  ${line}`), ...classes].join("\n");
}

/** Whether the steps say more as a graph: one waits on another task, or they span two repos or more. */
export const drawsSteps = (steps: readonly Step[]): boolean =>
  steps.some((step) => step.waitsOn !== null) || new Set(steps.flatMap((step) => (step.repo ? [step.repo] : []))).size > 1;

/** What a plan or a report can draw. A plan draws its tables only when it changes data; a report carries them only then. */
export interface Drawn {
  structure: readonly C4[];
  outline: Outline | null;
  er?: Er | null;
  changesData?: boolean | null;
  diagram: string | null;
  flow: Flow | null;
  rules: Rules | null;
  states: readonly StateMachine[];
}

/** Whether there is any diagram to draw. */
/** What the drawings of a body show, for the one line they open under: "the messages, the code". */
export function drawnOf(body: Drawn): string {
  const parts = [
    [body.structure.length > 0, "where it changes"],
    [body.flow !== null || body.diagram !== null, "the messages"],
    [body.outline !== null, "the code"],
    [Boolean(body.er && body.changesData !== false), "the tables"],
    [body.states.length > 0, "the states"],
    [body.rules !== null, "the cases"],
  ] as const;
  return parts.flatMap(([drawn, words]) => (drawn ? [words] : [])).join(", ");
}

export const drawsAny = (body: Drawn): boolean => body.structure.length > 0 || body.outline !== null || Boolean(body.er && body.changesData !== false) || body.diagram !== null || body.flow !== null || body.rules !== null || body.states.length > 0;
