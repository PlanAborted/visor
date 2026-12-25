// The cases of a plan or a report, and its drawings as planned or as built, each named by the question it answers: Where it changes (C4, c4model.com/diagrams/notation), Code it changes (the outline, top to
// bottom), Data it changes (the tables, only when the work changes stored data), the States of a field it changes,
// and How it flows (a sequence). They fill one part behind a sheet: each is a heading with what it changes, over the
// drawing and a legend of only the marks it uses. bb's Mermaid draws the diagrams (mermaid.ts), so each opens full
// screen and zooms. On a phone a diagram is a row that opens that full-screen view at once; the cases and the
// states draw in place, as lists.
import type { ReactNode } from "react";
import { useIsCompactViewport } from "@/components/ui/hooks/use-compact-viewport";
import { cn } from "@/lib/utils";
import { count, TABLE_CONDITIONS, type C4, type Change, type Er, type Flow, type Outline, type Rules, type StateMachine } from "../model";
import { Diagram } from "./frame";
import { change as changeInk, INSET, line, MermaidOpener, rhythm, sheetInk, SheetPart, space, tone, Words } from "./ui";
import { caseGroups, decidesNothing, servesSeveral, whenSaid, type CaseGroup } from "../read/cases";
import { c4Mermaid, COLOUR, erMermaid, flowMermaid, outlineMermaid, rulesMermaid, statesMermaid, type Drawn as DrawnBody } from "../read/mermaid";
import { lowerFirst } from "../read/move";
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

/** What an outcome is against the one before the work: "New. Today: the branch stays". A report speaks of what was. */
function Against({ group, built }: { group: CaseGroup; built: boolean }) {
  if (group.change === "untouched") return built ? "As it was" : "As it is today";
  const gone = group.change === "removed";
  return (
    <>
      <span className={gone ? tone.bad : changeInk.changed}>{gone ? "Removed." : "New."}</span>
      {group.was ? ` ${built ? "Before" : "Today"}: ${lowerFirst(group.was)}` : null}
    </>
  );
}

/** The requirements a run of groups serves, in their own words, on its first group alone; one the task no longer holds is left out. */
function servedBy(groups: readonly CaseGroup[], index: number, requirements: readonly string[]): string | null {
  const { lines } = groups[index]!;
  if (groups[index - 1]?.lines.join() === lines.join()) return null;
  const words = lines.flatMap((line) => requirements[line - 1]?.replace(/\.$/, "") ?? []);
  return words.length > 0 ? `For: ${words.join("; ")}` : null;
}

/**
 * The cases of a rule: what happens first, against what happens today, then when. A phone lists each outcome with its
 * cases a step in; a desk draws a table, one cell for the outcome of all its cases. Past TABLE_CONDITIONS a table's
 * columns are too thin to read, so a desk draws the rule as a tree.
 */
function Cases({ rules, requirements, built }: { rules: Rules; requirements: readonly string[]; built: boolean }) {
  const phone = useIsCompactViewport();
  if (!phone && rules.conditions.length > TABLE_CONDITIONS) return <Drawn label="The cases" summary="" source={rulesMermaid(rules)} />;
  const groups = caseGroups(rules);
  const serves = (index: number) => (servesSeveral(rules) ? servedBy(groups, index, requirements) : null);
  const before = (was: string | null) => (was ? <span className={sheetInk[2]}> ({built ? "before" : "today"}: {lowerFirst(was)})</span> : null);
  const about = (group: CaseGroup) => (
    <>
      <span className="block">{group.outcome}</span>
      <span data-against="" className={cn("block", sheetInk[2])}><Against group={group} built={built} /></span>
    </>
  );
  if (phone) {
    return (
      <SheetPart label="The cases" side={`What decides: ${rules.conditions.map(lowerFirst).join(", ")}`}>
        <div className={cn("flex flex-col", rhythm.inner)}>
          {groups.map((group, index) => (
            <div key={index} className={cn("flex flex-col", rhythm.title)}>
              {serves(index) ? <p className={sheetInk[2]}>{serves(index)}</p> : null}
              <div className={sheetInk[1]}>{about(group)}</div>
              <div data-fold-inside className={INSET}>
                <p className={sheetInk[2]}>When</p>
                <ul className={cn("flex flex-col", rhythm.item)}>
                  {group.cases.map(({ when, was }, at) => <li key={at}>{whenSaid(rules.conditions, when)}{before(was)}</li>)}
                </ul>
              </div>
            </div>
          ))}
        </div>
      </SheetPart>
    );
  }
  const head = cn("text-left align-bottom font-normal", sheetInk[2], space.py[2], space.pr[4]);
  const cell = cn("align-top", space.py[2], space.pr[4]);
  return (
    <SheetPart label="The cases">
      <table className="w-full border-collapse">
        <thead>
          <tr className={line.bottom}>
            <th scope="col" className={cn(head, "w-2/5")}>What happens</th>
            {rules.conditions.map((condition) => <th key={condition} scope="col" className={head}>{condition}</th>)}
          </tr>
        </thead>
        {groups.map((group, index) => (
          <tbody key={index}>
            {serves(index) ? <tr><td colSpan={rules.conditions.length + 1} className={cn(cell, line.bottom, sheetInk[2])}>{serves(index)}</td></tr> : null}
            {group.cases.map(({ when, was }, row) => (
              <tr key={row}>
                {row === 0 ? <td rowSpan={group.cases.length} className={cn(cell, line.bottom, sheetInk[1])}>{about(group)}</td> : null}
                {when.map((value, at) => <td key={at} className={cn(cell, line.bottom, decidesNothing(value) ? sheetInk[2] : sheetInk[1])}>{value}{at === when.length - 1 ? before(was) : null}</td>)}
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </SheetPart>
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

/**
 * The cases, then the drawings in one order everywhere: where, the code, the data, the states, how it flows. A phone
 * gathers the rows that open a drawing under one title. `requirements`: the task's, which the cases name by number.
 * `built`: a report's, which says what was before the work.
 */
export function Diagrams({ body, requirements, built = false }: { body: DrawnBody; requirements: readonly string[]; built?: boolean }) {
  const phone = useIsCompactViewport();
  const drawings = [
    ...body.structure.map((diagram) => <Where key={diagram.level} diagram={diagram} named={body.structure.length > 1} />),
    body.outline ? <CodeChange key="code" outline={body.outline} /> : null,
    body.er && body.changesData !== false ? <DataChange key="data" er={body.er} /> : null,
    body.flow ? <Flowing key="flow" flow={body.flow} body={body} /> : body.diagram ? <Drawn key="flow" label="How it flows" summary="" source={body.diagram} /> : null,
  ].filter((each) => each !== null);
  const states = body.states.map((machine) => <States key={machine.field} machine={machine} />);
  return (
    <>
      {body.rules ? <Cases rules={body.rules} requirements={requirements} built={built} /> : null}
      {phone ? states : null}
      {phone && drawings.length > 0 ? <SheetPart label={drawings.length === 1 ? "The drawing" : "The drawings"}>{drawings}</SheetPart> : drawings}
      {phone ? null : states}
    </>
  );
}
