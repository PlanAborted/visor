import { z } from "zod";
import { line, MAX_DONE_LINES } from "./line.js";
import { changeSchema } from "./structure.js";

// ── Rules: a business rule with several cases, as a decision table ──────

/** A table past this many conditions has columns too thin to read: the pane draws it as a list instead. */
export const TABLE_CONDITIONS = 3;
/** The most conditions one rule weighs: one of more is a rule to split. */
const MAX_CONDITIONS = 6;
/** The most cases one rule lists: a 4-by-4 table of two conditions. */
const MAX_CASES = 16;
/** A rule has a case for each of at least two outcomes, or it is one sentence. */
const MIN_OUTCOMES = 2;

/**
 * A rule whose cases end in different outcomes: what decides them (conditions, as questions or names), and each case
 * by its value for every condition, its outcome, and the done-when line it serves. A case the work changes names the
 * outcome it had before in was.
 */
export const rulesSchema = z
  .object({
    /** What decides the outcome, one per column: "Who cancels", "Days before the bake". */
    conditions: z.array(line).min(1).max(MAX_CONDITIONS),
    cases: z
      .array(
        z.object({
          /** One value per condition, in the conditions' order: "the shop", "under 2". */
          when: z.array(z.string().trim().min(1)),
          outcome: line,
          /** The outcome before the work, on a case it changes. */
          was: line.nullable().default(null),
          change: changeSchema.default("untouched"),
          /** The done-when line of the agreed intent this case serves, by number. */
          line: z.number().int().min(1).max(MAX_DONE_LINES),
        }),
      )
      .min(MIN_OUTCOMES)
      .max(MAX_CASES),
  })
  .superRefine((rules, ctx) => {
    if (new Set(rules.conditions).size !== rules.conditions.length) ctx.addIssue({ code: "custom", message: "Each condition comes once." });
    for (const [index, each] of rules.cases.entries()) {
      if (each.when.length !== rules.conditions.length) {
        ctx.addIssue({ code: "custom", message: `Case ${index + 1} gives ${each.when.length} values for ${rules.conditions.length} conditions: one per condition, in their order.` });
      }
    }
    const keys = rules.cases.map((each) => caseKey(each.when));
    if (new Set(keys).size !== keys.length) ctx.addIssue({ code: "custom", message: "Each case has its own values: two cases with the same values are one case." });
    if (new Set(rules.cases.map((each) => each.outcome)).size < MIN_OUTCOMES) {
      ctx.addIssue({ code: "custom", message: "Every case has the same outcome: that is one sentence, not a rule. Give rules only when the cases end differently." });
    }
  });
export type Rules = z.infer<typeof rulesSchema>;

/** A case's values as one key, to tell two cases apart and match a planned case to its built one. */
export const caseKey = (when: readonly string[]) => JSON.stringify(when.map((value) => value.toLowerCase()));
