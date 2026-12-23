// The drawings a plan makes as planned and a report as built, each named by the question it answers: Rules (a
// decision table), Where it changes (C4, c4model.com/diagrams/notation), Code it changes (the outline, top to
// bottom), Data it changes (the tables, only when the work changes stored data), the States of a field it changes,
// and How it flows (a sequence). Each is one row that names it and counts what it changes, over the drawing and a
// legend of only the marks it uses. The Build tab draws them open, as they are part of the plan; on a report they
// open on one press, after what decides it. bb's Mermaid draws the diagrams (mermaid.ts), so each opens full screen
// and zooms. On a phone a diagram's row opens that full-screen view at once; a rules table and the states draw in
// place, as a list of cases and of transitions.
import { createContext, useContext, type ReactNode } from "react";
import { useIsCompactViewport } from "@/components/ui/hooks/use-compact-viewport";
import { cn } from "@/lib/utils";
import { count, TABLE_CONDITIONS, type C4, type Change, type Er, type Flow, type Outline, type Rules, type StateMachine } from "../model";
import { Diagram } from "./frame";
import { change as changeInk, Disclosure, ink, line, MermaidOpener, space, Text, type } from "./ui";
import { c4Mermaid, COLOUR, erMermaid, flowMermaid, outlineMermaid, rulesMermaid, statesMermaid, type Drawn } from "../read/mermaid";
import { partsOf } from "../read/plan";

const LEVEL: Record<C4["level"], string> = { context: "System context", container: "Containers", component: "Components" };

function Legend({ used, oneWay = false, events = false }: { used: ReadonlySet<Change>; oneWay?: boolean; events?: boolean }) {
  // Each change is named in its own colour, as the drawing shows it.
  const coloured = (Object.keys(COLOUR) as (keyof typeof COLOUR)[])
    .filter((change) => used.has(change))
    .map((change) => (
      <span key={change} className={changeInk[change]}>
        {change}
      </span>
    ));
  const marks: ReactNode[] = [
    ...coloured,
    ...(used.has("untouched") ? ["faded: untouched"] : []),
    ...(oneWay ? ["pink edge: a revert does not undo it"] : []),
    ...(events ? ["solid arrow: a call", "dashed arrow: an event"] : []),
  ];
  return (
    <Text as="p" role="label" ink={3}>
      {marks.flatMap((mark, index) => (index === 0 ? [mark] : [" · ", mark]))}
    </Text>
  );
}

/** How many of the things a diagram draws the work touches, as its row says it. */
function touched(changes: readonly Change[], noun: string, oneWay = 0): string {
  const count = changes.filter((change) => change !== "untouched").length;
  return [`${count} ${noun}${count === 1 ? "" : "s"} changed`, oneWay > 0 ? `${oneWay} one way` : null].filter(Boolean).join(" · ");
}

/**
 * One diagram as a row: its name and what it changes, the drawing and its legend one press away, or drawn at once
 * when open. A phone draws no diagram in place, where its text would shrink below reading size: the whole row opens it
 * in bb's full-screen view, and the legend stays under the row.
 */
export function Folded({ label, summary, source, head, legend }: { label: string; summary: string; source: string; head?: ReactNode; legend?: ReactNode }) {
  const open = useContext(DrawnOpen);
  if (useIsCompactViewport()) {
    return (
      <div className={cn("flex flex-col", space.gap[1])}>
        <MermaidOpener source={source} label={label} summary={summary} />
        {head}
        {legend}
      </div>
    );
  }
  return (
    <Disclosure
      defaultOpen={open}
      label={<span className="min-w-0 flex-1 truncate">{label}</span>}
      trailing={<span className={cn("shrink-0", type.label, ink[2])}>{summary}</span>}
    >
      <figure className={cn("flex flex-col", space.gap[1])}>
        {head}
        <Diagram source={source} />
        {legend}
      </figure>
    </Disclosure>
  );
}

/** One C4 level: its row names the level only when the plan or report draws more than one. */
function Where({ diagram, named }: { diagram: C4; named: boolean }) {
  return (
    <Folded
      label={named ? `Where it changes, ${LEVEL[diagram.level].toLowerCase()}` : "Where it changes"}
      summary={touched(diagram.elements.map((element) => element.change), "element", diagram.elements.filter((element) => element.oneWay).length)}
      source={c4Mermaid(diagram)}
      // The level and scope head the drawing: on the row they would push out its name.
      head={
        <Text as="p" role="label" ink={2}>
          {LEVEL[diagram.level]}: {diagram.scope}
        </Text>
      }
      legend={<Legend used={new Set([...diagram.elements, ...diagram.links].map((each) => each.change))} oneWay={diagram.elements.some((element) => element.oneWay)} />}
    />
  );
}

function DataChange({ er }: { er: Er }) {
  return (
    <Folded
      label="Data it changes"
      summary={touched(er.entities.map((entity) => entity.change), "table")}
      source={erMermaid(er)}
      legend={<Legend used={new Set(er.entities.flatMap((entity) => [entity.change, ...entity.fields.map((field) => field.change)]))} />}
    />
  );
}

/** C4's code level: the units the work changes, their members, the calls between them and the events. */
function CodeChange({ outline }: { outline: Outline }) {
  const used = new Set([
    ...outline.units.flatMap((unit) => [unit.change, ...unit.members.map((member) => member.change)]),
    ...outline.calls.map((call) => call.change),
    ...outline.events.map((event) => event.change),
  ]);
  return (
    <Folded
      label="Code it changes"
      summary={touched(outline.units.map((unit) => unit.change), "unit")}
      source={outlineMermaid(outline)}
      legend={<Legend used={used} events={outline.events.length > 0} />}
    />
  );
}

/** How it flows: the messages between the parts the other diagrams name, in order, the changed ones on a band. */
function Flowing({ flow, body }: { flow: Flow; body: Drawn }) {
  return (
    <Folded
      label="How it flows"
      summary={touched(flow.messages.map((message) => message.change), "message")}
      source={flowMermaid(flow, partsOf(body))}
      legend={
        <Text as="p" role="label" ink={3}>
          tinted band: a message the work adds, changes or removes, its change named after it
        </Text>
      }
    />
  );
}

/** A case's outcome in its change's colour, after what it was, struck. */
function Outcome({ rule }: { rule: Rules["cases"][number] }) {
  return (
    <>
      {rule.was ? <span className={cn(changeInk.removed, space.mr[2])}>{rule.was}</span> : null}
      <span className={rule.change === "untouched" ? ink[1] : changeInk[rule.change]}>{rule.outcome}</span>
    </>
  );
}

/** A rule's summary on its row: how many cases, how many the work touches. */
const casesSummary = (rules: Rules) => {
  const touchedCases = rules.cases.filter((each) => each.change !== "untouched").length;
  return [`${rules.cases.length} cases`, touchedCases > 0 ? `${touchedCases} changed` : null].filter(Boolean).join(" · ");
};

/**
 * Rules: a decision table, one row per case and one column per condition, then the outcome and the done-when line it
 * serves. A phone stacks each case, its values over its outcome. Past TABLE_CONDITIONS a table reads wider than a
 * phone, so the rule draws as a tree.
 */
function RulesTable({ rules }: { rules: Rules }) {
  const open = useContext(DrawnOpen);
  const phone = useIsCompactViewport();
  const legend = (
    <Text as="p" role="label" ink={3}>
      line: the done-when line a case serves · struck: what a changed case gave before
    </Text>
  );
  if (rules.conditions.length > TABLE_CONDITIONS) return <Folded label="Rules" summary={casesSummary(rules)} source={rulesMermaid(rules)} legend={legend} />;
  const head = cn("text-left align-bottom", type.label, ink[2], space.py[1], space.px[2]);
  const cell = cn("align-top", type.body, ink[1], space.py[1], space.px[2]);
  return (
    <Disclosure
      defaultOpen={open}
      label={<span className="min-w-0 flex-1">Rules</span>}
      trailing={<span className={cn("shrink-0", type.label, ink[2])}>{casesSummary(rules)}</span>}
    >
      <figure className={cn("flex flex-col", space.gap[1])}>
        {phone ? (
          <ol className={cn("flex flex-col", space.gap[2])}>
            {rules.cases.map((each, index) => (
              <li key={index} className={cn("flex flex-col", line.bottom, space.py[1])}>
                <span className={cn(type.label, ink[2])}>{rules.conditions.map((condition, at) => `${condition}: ${each.when[at]}`).join(" · ")}</span>
                <span className={type.body}>
                  <Outcome rule={each} />
                </span>
                <span className={cn(type.label, ink[3])}>line {each.line}</span>
              </li>
            ))}
          </ol>
        ) : (
          <table className="w-full border-collapse">
            <thead>
              <tr className={line.bottom}>
                {rules.conditions.map((condition) => (
                  <th key={condition} scope="col" className={head}>
                    {condition}
                  </th>
                ))}
                <th scope="col" className={head}>
                  Outcome
                </th>
                <th scope="col" className={head}>
                  Line
                </th>
              </tr>
            </thead>
            <tbody>
              {rules.cases.map((each, index) => (
                <tr key={index} className={line.bottom}>
                  {each.when.map((value, at) => (
                    <td key={at} className={cell}>
                      {value}
                    </td>
                  ))}
                  <td className={cell}>
                    <Outcome rule={each} />
                  </td>
                  <td className={cn(cell, type.mono, ink[3])}>{each.line}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {legend}
      </figure>
    </Disclosure>
  );
}

/**
 * The states one field moves through and the events between them. A phone lists each transition, from, event and
 * to, where a state diagram would draw too small to read; a desk draws the diagram.
 */
function States({ machine }: { machine: StateMachine }) {
  const open = useContext(DrawnOpen);
  const label = `States of ${machine.field}`;
  const changed = [...machine.states, ...machine.transitions].filter((each) => each.change !== "untouched").length;
  const summary = `${count(machine.states.length, "state")}${changed > 0 ? ` · ${changed} changed` : ""}`;
  const legend = <Legend used={new Set([...machine.states, ...machine.transitions].map((each) => each.change))} />;
  if (!useIsCompactViewport()) return <Folded label={label} summary={summary} source={statesMermaid(machine)} legend={legend} />;
  const inkOf = (change: Change) => (change === "untouched" ? ink[1] : changeInk[change]);
  const stateOf = (name: string) => machine.states.find((state) => state.name === name)?.change ?? "untouched";
  return (
    <Disclosure defaultOpen={open} label={<span className="min-w-0 flex-1">{label}</span>} trailing={<span className={cn("shrink-0", type.label, ink[2])}>{summary}</span>}>
      <ol className={cn("flex flex-col", space.gap[1])}>
        {machine.transitions.map((transition, index) => (
          <li key={index} className={type.body}>
            <span className={inkOf(stateOf(transition.from))}>{transition.from}</span>
            <span className={cn(space.px[1], inkOf(transition.change))}>→ {transition.event} →</span>
            <span className={inkOf(stateOf(transition.to))}>{transition.to}</span>
          </li>
        ))}
        {/* A state no event reaches or leaves still shows, alone on its line. */}
        {machine.states
          .filter((state) => !machine.transitions.some((transition) => transition.from === state.name || transition.to === state.name))
          .map((state) => (
            <li key={state.name} className={cn(type.body, inkOf(state.change))}>
              {state.name}
            </li>
          ))}
      </ol>
      {legend}
    </Disclosure>
  );
}

/** Whether each diagram is drawn at once (the Build tab) or waits on a press on its row (the Evaluate tab). */
const DrawnOpen = createContext(false);

/** A body with no drawing but where the work changes. */
const NO_REST = { outline: null, er: null, diagram: null, flow: null, rules: null, states: [] };

/**
 * The drawings, in one order on every pane: the rules, where, the code, the data, the states, then how it flows. The
 * plan's sheet draws where the work changes apart from the rest (`only`).
 */
export function Diagrams({ body: whole, open = false, only = null }: { body: Drawn; open?: boolean; only?: "where" | "rest" | null }) {
  const body = only === "where" ? { structure: whole.structure, ...NO_REST } : whole;
  return (
    <DrawnOpen.Provider value={open}>
      <div className={cn("flex flex-col", space.gap[1])}>
        {body.rules ? <RulesTable rules={body.rules} /> : null}
        {(only === "rest" ? [] : body.structure).map((diagram) => (
          <Where key={diagram.level} diagram={diagram} named={body.structure.length > 1} />
        ))}
        {body.outline ? <CodeChange outline={body.outline} /> : null}
        {body.er && body.changesData !== false ? <DataChange er={body.er} /> : null}
        {body.states.map((machine) => (
          <States key={machine.field} machine={machine} />
        ))}
        {body.flow ? <Flowing flow={body.flow} body={body} /> : body.diagram ? <Folded label="How it flows" summary="" source={body.diagram} /> : null}
      </div>
    </DrawnOpen.Provider>
  );
}
