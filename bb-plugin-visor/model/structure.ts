import { z } from "zod";
import { line } from "./line.js";

// ── Structure: a C4 diagram of what the work changes ─────────────────────

/** How the work touches an element: a pane marks each by its text colour and its edge. */
export const changeSchema = z.enum(["added", "changed", "removed", "untouched"]);
export type Change = z.infer<typeof changeSchema>;

/**
 * One C4 diagram of the work, at the Context, the Container or the Component
 * level (a change inside one app or module draws its changed component and its
 * neighbours). The pane draws it, with its title, a legend and each element's
 * description, as C4 asks.
 */
export const c4Schema = z
  .object({
    level: z.enum(["context", "container", "component"]),
    /** What the diagram covers, for its title: "price list sharing". */
    scope: line,
    /** In the order a request flows, so the pane draws the main path top to bottom. */
    elements: z
      .array(
        z.object({
          id: z.string().regex(/^[a-z][a-z0-9-]*$/, "A short lowercase id: shop-api.").max(30),
          name: line,
          kind: z.enum(["person", "system", "container", "database", "component"]),
          /** What it does, in a few words. */
          does: line,
          /** Its technology, for a container or a component. */
          tech: z.string().trim().nullable().default(null),
          change: changeSchema,
          /** A revert does not undo what the work does to it (a migration, a sent message). */
          oneWay: z.boolean().default(false),
        }),
      )
      .min(2)
      .max(8),
    links: z
      .array(z.object({ from: z.string(), to: z.string(), label: line, change: changeSchema.default("untouched") }))
      .max(10)
      .default([]),
  })
  .superRefine((diagram, ctx) => {
    const ids = new Set(diagram.elements.map((element) => element.id));
    if (ids.size !== diagram.elements.length) ctx.addIssue({ code: "custom", message: "Each element needs its own id." });
    for (const link of diagram.links) {
      for (const end of [link.from, link.to]) {
        if (!ids.has(end)) ctx.addIssue({ code: "custom", message: `A link names "${end}", which is not an element of this diagram.` });
      }
    }
    if (diagram.elements.every((element) => element.change === "untouched")) {
      ctx.addIssue({ code: "custom", message: "A diagram of the work marks at least one element added, changed or removed." });
    }
  });
export type C4 = z.infer<typeof c4Schema>;

/** The most values a field of a closed set holds, and the most states one state diagram draws: a phone list of 12 still reads at once. */
const MAX_STATES = 12;

/**
 * An ER diagram of the stored data the work changes: each table with its
 * fields, each marked as the work touches it, and how the tables relate. The
 * pane draws it, so it reads at phone width in either theme.
 */
export const erSchema = z
  .object({
    entities: z
      .array(
        z.object({
          name: z.string().trim().min(1),
          change: changeSchema,
          fields: z
            .array(
              z.object({
                name: z.string().trim().min(1),
                type: z.string().trim().min(1),
                key: z.enum(["pk", "fk"]).nullable().default(null),
                change: changeSchema.default("untouched"),
                /** The values it may hold, for a field that holds one of a closed set (a status): its states draw from them. */
                values: z
                  .array(z.string().trim().min(1))
                  .max(MAX_STATES)
                  .default([])
                  .refine((values) => new Set(values).size === values.length, "Each value comes once."),
              }),
            )
            .max(12)
            .default([]),
        }),
      )
      .min(1)
      .max(6),
    relations: z
      .array(
        z.object({
          from: z.string(),
          to: z.string(),
          /** How many of `to` one `from` holds. */
          many: z.enum(["one", "many"]),
          label: line,
        }),
      )
      .max(8)
      .default([]),
  })
  .superRefine((er, ctx) => {
    const names = new Set(er.entities.map((entity) => entity.name));
    // The diagram names a table by its word form: two names that differ only in punctuation would be one box.
    if (new Set(er.entities.map((entity) => entity.name.replace(/[^\w]/g, "_"))).size !== er.entities.length) {
      ctx.addIssue({ code: "custom", message: "Each table needs its own name, beyond punctuation." });
    }
    for (const relation of er.relations) {
      for (const end of [relation.from, relation.to]) {
        if (!names.has(end)) ctx.addIssue({ code: "custom", message: `A relation names "${end}", which is not a table of this diagram.` });
      }
    }
    const touched = er.entities.some((entity) => entity.change !== "untouched" || entity.fields.some((field) => field.change !== "untouched"));
    if (!touched) ctx.addIssue({ code: "custom", message: "An ER diagram of the change marks at least one table or field added, changed or removed." });
  });
export type Er = z.infer<typeof erSchema>;

/**
 * The outline of the code the work changes: C4's code level. Each unit is a
 * named piece of code (a service, a controller, a hook, a screen, a job, a
 * tool) with the members the work reads or changes, the calls between units,
 * and the events one unit emits and others handle. Each is marked as the work
 * touches it, and the pane draws it as a flowchart, one box per unit.
 */
const unitId = z.string().regex(/^[a-z][a-z0-9-]*$/, "A short lowercase id: share-service.").max(30);
export const outlineSchema = z
  .object({
    units: z
      .array(
        z.object({
          id: unitId,
          /** As the code names it: CartPreferencesService, useShareLink. */
          name: z.string().trim().min(1),
          /** What kind of code it is, in the stack's own word: service, controller, repository, hook, screen, job, tool. */
          kind: z.string().trim().min(1),
          /** The domain or module that holds it, as the code names it: bakery, shared, the app. Units of one domain draw together. */
          domain: z.string().trim().min(1).nullable().default(null),
          change: changeSchema,
          /** Its methods, functions, endpoints, props or handlers that the work touches or calls, each with its signature. */
          members: z
            .array(z.object({ name: z.string().trim().min(1), change: changeSchema.default("untouched") }))
            .max(8)
            .default([]),
        }),
      )
      .min(1)
      .max(10),
    /** One unit calls another: in-process, over HTTP, or through an RPC. */
    calls: z
      .array(z.object({ from: z.string(), to: z.string(), label: line, change: changeSchema.default("untouched") }))
      .max(12)
      .default([]),
    /** An event, message or notification one unit emits and others handle, across a domain or an app. */
    events: z
      .array(
        z.object({
          name: z.string().trim().min(1),
          from: z.string(),
          /** The units that handle it; empty when only code outside the outline does. */
          to: z.array(z.string()).max(6).default([]),
          change: changeSchema,
        }),
      )
      .max(6)
      .default([]),
  })
  .superRefine((outline, ctx) => {
    const ids = new Set(outline.units.map((unit) => unit.id));
    if (ids.size !== outline.units.length) ctx.addIssue({ code: "custom", message: "Each unit needs its own id." });
    // The diagram names an event by its word form: two names that differ only in punctuation would be one box.
    if (new Set(outline.events.map((event) => event.name.replace(/[^\w]/g, "_"))).size !== outline.events.length) {
      ctx.addIssue({ code: "custom", message: "Each event needs its own name, beyond punctuation." });
    }
    const ends = [...outline.calls.flatMap((call) => [call.from, call.to]), ...outline.events.flatMap((event) => [event.from, ...event.to])];
    for (const end of ends) {
      if (!ids.has(end)) ctx.addIssue({ code: "custom", message: `A call or an event names "${end}", which is not a unit of this outline.` });
    }
    const touched =
      outline.units.some((unit) => unit.change !== "untouched" || unit.members.some((member) => member.change !== "untouched")) ||
      [...outline.calls, ...outline.events].some((each) => each.change !== "untouched");
    if (!touched) ctx.addIssue({ code: "custom", message: "An outline of the change marks at least one unit, member, call or event added, changed or removed." });
  });
export type Outline = z.infer<typeof outlineSchema>;

/** At most one diagram per C4 level. */
export const structureSchema = z
  .array(c4Schema)
  .max(3)
  .default([])
  .refine((diagrams) => new Set(diagrams.map((diagram) => diagram.level)).size === diagrams.length, "One diagram per C4 level.");

/**
 * How it flows: a sequence of messages between the parts the other diagrams name. Each participant is the id of a
 * C4 element or an outline unit of the same plan or report, so the sequence draws with their names and names nothing
 * they lack (flowRefusal). Messages read top to bottom, in the order they happen.
 */
/** A message goes from one part to another. */
const MIN_PARTICIPANTS = 2;
/**
 * Every end flowRefusal can require: three C4 levels of 8 elements and an outline of 10 units. A flow that long reads
 * only in bb's full-screen view, where it zooms.
 */
const MAX_PARTICIPANTS = 34;
/** One per C4 link (three levels of 10 at most) and per outline call (12 at most): every message flowRefusal can require. */
const MAX_MESSAGES = 42;
export const flowSchema = z
  .object({
    participants: z.array(z.string().trim().min(1)).min(MIN_PARTICIPANTS).max(MAX_PARTICIPANTS),
    messages: z
      .array(z.object({ from: z.string(), to: z.string(), label: line, change: changeSchema.default("untouched") }))
      .min(1)
      .max(MAX_MESSAGES),
  })
  .superRefine((flow, ctx) => {
    const ids = new Set(flow.participants);
    if (ids.size !== flow.participants.length) ctx.addIssue({ code: "custom", message: "Each participant comes once." });
    for (const message of flow.messages) {
      for (const end of [message.from, message.to]) {
        if (!ids.has(end)) ctx.addIssue({ code: "custom", message: `A message names "${end}", which is not a participant of this flow.` });
      }
    }
  });
export type Flow = z.infer<typeof flowSchema>;

/** A state diagram's field, as the ER diagram names it: its table and its field, each a name with no dot, spaces allowed as the ER diagram allows them. */
const fieldRef = z.string().regex(/^[^.]+\.[^.]+$/, "The field as table.field, as the ER diagram names them: bookings.status.");
/** A state machine moves through at least two states. */
export const MIN_STATES = 2;
/** One transition between each two states and back, for a machine of a few states. */
const MAX_TRANSITIONS = 16;
/** A plan changes at most a few such fields at once: one drawing each. */
export const MAX_MACHINES = 3;

/**
 * The states of one ER field of a closed set (a status) and the events that move it between them. Each state is a
 * value the ER field lists, so the drawing names nothing the data lacks (statesRefusal).
 */
export const stateMachineSchema = z
  .object({
    field: fieldRef,
    states: z.array(z.object({ name: z.string().trim().min(1), change: changeSchema.default("untouched") })).min(MIN_STATES).max(MAX_STATES),
    transitions: z
      .array(z.object({ from: z.string(), to: z.string(), event: line, change: changeSchema.default("untouched") }))
      .max(MAX_TRANSITIONS)
      .default([]),
  })
  .superRefine((machine, ctx) => {
    const names = new Set(machine.states.map((state) => state.name));
    if (names.size !== machine.states.length) ctx.addIssue({ code: "custom", message: "Each state comes once." });
    for (const transition of machine.transitions) {
      for (const end of [transition.from, transition.to]) {
        if (!names.has(end)) ctx.addIssue({ code: "custom", message: `A transition names "${end}", which is not a state of ${machine.field}.` });
      }
    }
  });
export type StateMachine = z.infer<typeof stateMachineSchema>;
export const statesSchema = z
  .array(stateMachineSchema)
  .max(MAX_MACHINES)
  .default([])
  .refine((machines) => new Set(machines.map((machine) => machine.field)).size === machines.length, "One state diagram per field.");
