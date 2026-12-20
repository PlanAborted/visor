// What the plugin works out from a plan's or a report's own diagrams, so a
// session never has to give it twice: the messages of How it flows from the
// changed C4 links and calls, the states of a closed-set field from its ER
// values, a rule case's change from its was, and a report's diagrams the
// session left out from the plan it builds. The checks of read/plan.ts then
// refuse only what nothing here can work out.
import type { Built, Er, Flow, Plan, Rules, StateMachine } from "../model/index.js";
import { MAX_MACHINES, MIN_STATES } from "../model/structure.js";
import { partsOf, touches, unsentPaths } from "./plan.js";

type Drawn = Pick<Plan, "flow" | "structure" | "outline" | "er" | "states" | "rules"> & { changesData?: boolean };

/** A plan or a report with what its own diagrams already say filled in. A plan's ER diagram counts only when it changes stored data. */
export function derived<Body extends Drawn>(body: Body): Body {
  const flow = derivedFlow(body);
  if (body.changesData === false) return { ...body, flow, rules: derivedRules(body.rules) };
  const { er, states } = derivedStates(body.er, body.states);
  return { ...body, flow, er, states, rules: derivedRules(body.rules) };
}

/** A Built report with each diagram it leaves out taken from its plan as built, then filled in like a plan. */
export function derivedBuilt<Body extends Pick<Built, "flow" | "structure" | "outline" | "er" | "states" | "rules" | "diagram">>(
  plan: Pick<Plan, "flow" | "structure" | "outline" | "er" | "states" | "rules" | "changesData"> | null,
  built: Body,
): Body {
  if (!plan) return derived(built);
  return derived({
    ...built,
    structure: [...built.structure, ...plan.structure.filter((each) => !built.structure.some((drawn) => drawn.level === each.level))],
    outline: built.outline ?? plan.outline,
    er: built.er ?? (plan.changesData ? plan.er : null),
    flow: built.flow ?? (built.diagram ? null : plan.flow),
    rules: built.rules ?? plan.rules,
    states: [...built.states, ...plan.states.filter((each) => !built.states.some((drawn) => drawn.field === each.field))],
  });
}

/**
 * How it flows with each participant given by a part's name turned into that part's id, and a message, in the order
 * the diagrams list them, for each changed C4 link and cross-domain call it lacks.
 */
function derivedFlow(body: Drawn): Flow | null {
  const parts = partsOf(body);
  const idOf = (given: string) => {
    if (parts.has(given)) return given;
    const named = [...parts].filter(([, name]) => name.trim().toLowerCase() === given.trim().toLowerCase());
    return named.length === 1 ? (named[0]?.[0] ?? given) : given;
  };
  const named = body.flow && {
    participants: [...new Set(body.flow.participants.map(idOf))],
    messages: body.flow.messages.map((message) => ({ ...message, from: idOf(message.from), to: idOf(message.to) })),
  };
  const unsent = unsentPaths({ ...body, flow: named });
  if (unsent.length === 0) return named;
  const messages = [...(named?.messages ?? []), ...unsent.map(({ from, to, label, change }) => ({ from, to, label, change }))];
  const participants = [...new Set([...(named?.participants ?? []), ...messages.flatMap((message) => [message.from, message.to])])];
  return { participants, messages };
}

/**
 * The ER diagram with each field a state diagram draws given its states as values when it lists none, and a state
 * diagram, its values as states with no transitions, for each closed-set field the work adds or changes and no
 * diagram draws.
 */
function derivedStates(er: Er | null, states: readonly StateMachine[]): { er: Er | null; states: StateMachine[] } {
  if (!er) return { er, states: [...states] };
  const drawnBy = (ref: string) => states.find((machine) => machine.field === ref);
  const entities = er.entities.map((entity) => ({
    ...entity,
    fields: entity.fields.map((field) => {
      const machine = drawnBy(`${entity.name}.${field.name}`);
      return field.values.length === 0 && machine ? { ...field, values: machine.states.map((state) => state.name) } : field;
    }),
  }));
  const undrawn = entities.flatMap((entity) =>
    entity.fields
      .filter((field) => field.values.length >= MIN_STATES && touches(field.change) && !drawnBy(`${entity.name}.${field.name}`))
      .map((field) => ({
        field: `${entity.name}.${field.name}`,
        states: field.values.map((name) => ({ name, change: field.change === "added" ? ("added" as const) : ("untouched" as const) })),
        transitions: [],
      })),
  );
  // A plan draws at most MAX_MACHINES state diagrams: the fields first in the ER diagram take the room left.
  return { er: { ...er, entities }, states: [...states, ...undrawn.slice(0, Math.max(0, MAX_MACHINES - states.length))] };
}

/** A rule case that names what it was is a case the work changed, unless the work removes it. */
function derivedRules(rules: Rules | null): Rules | null {
  if (!rules) return null;
  return { ...rules, cases: rules.cases.map((each) => (each.was !== null && each.change !== "changed" && each.change !== "removed" ? { ...each, change: "changed" as const } : each)) };
}
