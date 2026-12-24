// The drawings a plan makes as planned and a report as built, each named by the question it answers: Rules (a
// decision table), Where it changes (C4, c4model.com/diagrams/notation), Code it changes (the outline, top to
// bottom), Data it changes (the tables, only when the work changes stored data), the States of a field it changes,
// and How it flows (a sequence). They fill one part behind a sheet: each is a heading with what it changes, over the
// drawing and a legend of only the marks it uses. bb's Mermaid draws the diagrams (mermaid.ts), so each opens full
// screen and zooms. On a phone a diagram is a row that opens that full-screen view at once; a rules table and the
// states draw in place, as a list of cases and of transitions.
import type { ReactNode } from "react";
import { useIsCompactViewport } from "@/components/ui/hooks/use-compact-viewport";
import { cn } from "@/lib/utils";
import { count, TABLE_CONDITIONS, type C4, type Change, type Er, type Flow, type Outline, type Rules, type StateMachine } from "../model";
import { Diagram } from "./frame";
import { change as changeInk, line, MermaidOpener, sheetInk, SheetPart, space, type, Words } from "./ui";
import { c4Mermaid, COLOUR, erMermaid, flowMermaid, outlineMermaid, rulesMermaid, statesMermaid, type Drawn as DrawnBody } from "../read/mermaid";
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
  // One mark tells no two things apart.
  if (marks.length <= 1) return null;
  return (
    <Words quiet>{marks.flatMap((mark, index) => (index === 0 ? [mark] : [", ", mark]))}</Words>
  );
}

/** How many of the things a diagram draws the work touches, as its row says it. */
function touched(changes: readonly Change[], noun: string, oneWay = 0): string {
  const count = changes.filter((change) => change !== "untouched").length;
  return [`${count} ${noun}${count === 1 ? "" : "s"} changed`, oneWay > 0 ? `${oneWay} one way` : null].filter(Boolean).join(", ");
}

/** One drawing under its name and what it changes. */
function Drawing({ label, summary, children }: { label: string; summary: string; children: ReactNode }) {
  return (
    <SheetPart label={label} side={summary || null}>
      <figure className={cn("flex min-w-0 flex-col", space.gap[2])}>{children}</figure>
    </SheetPart>
  );
}

/**
 * One diagram. A phone draws none in place, where its text would shrink below reading size: a row opens it in bb's
 * full-screen view, alone, as a legend with no drawing beside it says nothing.
 */
function Drawn({ label, summary, source, head, legend }: { label: string; summary: string; source: string; head?: ReactNode; legend?: ReactNode }) {
  if (useIsCompactViewport()) {
    return (
      <MermaidOpener source={source} label={label} summary={summary} />
    );
  }
  return (
    <Drawing label={label} summary={summary}>
      {head}
      <Diagram source={source} />
      {legend}
    </Drawing>
  );
}

/** One C4 level: its row names the level only when the plan or report draws more than one. */
function Where({ diagram, named }: { diagram: C4; named: boolean }) {
  return (
    <Drawn
      label={named ? `Where it changes, ${LEVEL[diagram.level].toLowerCase()}` : "Where it changes"}
      summary={touched(diagram.elements.map((element) => element.change), "element", diagram.elements.filter((element) => element.oneWay).length)}
      source={c4Mermaid(diagram)}
      // The level and scope head the drawing: on the row they would push out its name.
      head={
        <Words quiet>
          {LEVEL[diagram.level]}: {diagram.scope}
        </Words>
      }
      legend={<Legend used={new Set([...diagram.elements, ...diagram.links].map((each) => each.change))} oneWay={diagram.elements.some((element) => element.oneWay)} />}
    />
  );
}

function DataChange({ er }: { er: Er }) {
  return (
    <Drawn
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
    <Drawn
      label="Code it changes"
      summary={touched(outline.units.map((unit) => unit.change), "unit")}
      source={outlineMermaid(outline)}
      legend={<Legend used={used} events={outline.events.length > 0} />}
    />
  );
}

/** How it flows: the messages between the parts the other diagrams name, in order, the changed ones on a band. */
function Flowing({ flow, body }: { flow: Flow; body: DrawnBody }) {
  return (
    <Drawn
      label="How it flows"
      summary={touched(flow.messages.map((message) => message.change), "message")}
      source={flowMermaid(flow, partsOf(body))}
      legend={
        <Words quiet>
          tinted band: a message the work adds, changes or removes, its change named after it
        </Words>
      }
    />
  );
}

/** A case's outcome in its change's colour, after what it was, struck. */
function Outcome({ rule }: { rule: Rules["cases"][number] }) {
  return (
    <>
      {rule.was ? <span className={cn(changeInk.removed, space.mr[2])}>{rule.was}</span> : null}
      <span className={rule.change === "untouched" ? sheetInk[1] : changeInk[rule.change]}>{rule.outcome}</span>
    </>
  );
}

/** A rule's summary on its row: how many cases, how many the work touches. */
const casesSummary = (rules: Rules) => {
  const touchedCases = rules.cases.filter((each) => each.change !== "untouched").length;
  return [`${rules.cases.length} cases`, touchedCases > 0 ? `${touchedCases} changed` : null].filter(Boolean).join(", ");
};

/**
 * Rules: a decision table, one row per case and one column per condition, then the outcome and the done-when line it
 * serves. A phone stacks each case, its values over its outcome. Past TABLE_CONDITIONS a table reads wider than a
 * phone, so the rule draws as a tree.
 */
function RulesTable({ rules }: { rules: Rules }) {
  const phone = useIsCompactViewport();
  const legend = (
    <Words quiet>
      line: the requirement a case serves, struck: what a changed case gave before
    </Words>
  );
  if (rules.conditions.length > TABLE_CONDITIONS) return <Drawn label="Rules" summary={casesSummary(rules)} source={rulesMermaid(rules)} legend={legend} />;
  const head = cn("text-left align-bottom", sheetInk[2], space.py[1], space.px[2]);
  const cell = cn("align-top", sheetInk[1], space.py[1], space.px[2]);
  return (
    <Drawing label="Rules" summary={casesSummary(rules)}>
        {phone ? (
          <ol className={cn("flex flex-col", space.gap[2])}>
            {rules.cases.map((each, index) => (
              <li key={index} className={cn("flex flex-col", line.bottom, space.py[2])}>
                <span className={sheetInk[2]}>{rules.conditions.map((condition, at) => `${condition}: ${each.when[at]}`).join(", ")}</span>
                <span>
                  <Outcome rule={each} />
                </span>
                <span className={sheetInk[2]}>line {each.line}</span>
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
                  <td className={cn(cell, type.mono, sheetInk[2])}>{each.line}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {legend}
    </Drawing>
  );
}

/**
 * The states one field moves through and the events between them. A phone lists each transition, from, event and
 * to, where a state diagram would draw too small to read; a desk draws the diagram.
 */
function States({ machine }: { machine: StateMachine }) {
  const label = `States of ${machine.field}`;
  const changed = [...machine.states, ...machine.transitions].filter((each) => each.change !== "untouched").length;
  const summary = `${count(machine.states.length, "state")}${changed > 0 ? `, ${changed} changed` : ""}`;
  const legend = <Legend used={new Set([...machine.states, ...machine.transitions].map((each) => each.change))} />;
  if (!useIsCompactViewport()) return <Drawn label={label} summary={summary} source={statesMermaid(machine)} legend={legend} />;
  const inkOf = (change: Change) => (change === "untouched" ? sheetInk[1] : changeInk[change]);
  const stateOf = (name: string) => machine.states.find((state) => state.name === name)?.change ?? "untouched";
  return (
    <Drawing label={label} summary={summary}>
      <ol className={cn("flex flex-col", space.gap[1])}>
        {machine.transitions.map((transition, index) => (
          <li key={index}>
            <span className={inkOf(stateOf(transition.from))}>{transition.from}</span>
            <span className={cn(space.px[1], inkOf(transition.change))}>→ {transition.event} →</span>
            <span className={inkOf(stateOf(transition.to))}>{transition.to}</span>
          </li>
        ))}
        {/* A state no event reaches or leaves still shows, alone on its line. */}
        {machine.states
          .filter((state) => !machine.transitions.some((transition) => transition.from === state.name || transition.to === state.name))
          .map((state) => (
            <li key={state.name} className={inkOf(state.change)}>
              {state.name}
            </li>
          ))}
      </ol>
      {legend}
    </Drawing>
  );
}

/** The drawings, in one order everywhere: the rules, where, the code, the data, the states, then how it flows. */
export function Diagrams({ body }: { body: DrawnBody }) {
  return (
    <>
      {body.rules ? <RulesTable rules={body.rules} /> : null}
      {body.structure.map((diagram) => <Where key={diagram.level} diagram={diagram} named={body.structure.length > 1} />)}
      {body.outline ? <CodeChange outline={body.outline} /> : null}
      {body.er && body.changesData !== false ? <DataChange er={body.er} /> : null}
      {body.states.map((machine) => <States key={machine.field} machine={machine} />)}
      {body.flow ? <Flowing flow={body.flow} body={body} /> : body.diagram ? <Drawn label="How it flows" summary="" source={body.diagram} /> : null}
    </>
  );
}
