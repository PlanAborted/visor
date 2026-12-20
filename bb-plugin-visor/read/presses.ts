// The user's most frequent presses, Go on a go card, Accept on a Built report and Agree on the intent, as one source:
// the panes build their call and their second-press line here. The server's handlers hold the checks: who decides, a
// stale version, a card already answered.
import type { BuiltArtifact, Decision, Interview, Landing } from "../model/index.js";

/** The option of a go card that runs its command (domains/decisions). */
export const GO_LABEL = "Go";

/** The second press's line of an answer a revert does not undo, naming the option it commits to. */
export const answerConfirm = (label: string) => `Press Confirm to answer: ${label}.`;

export const answerInput = (threadId: string, decision: Pick<Decision, "id">, choice: number, note: string | null) => ({ threadId, id: decision.id, choice, note });

/** The done-when lines the report says are not met. */
export const unmetOf = (artifact: BuiltArtifact) => artifact.body.doneWhen.filter((answer) => !answer.met).length;

/** The Accept press's label: it names the landing on main and the lines not met that it accepts. */
export function acceptLabel(landing: Landing | null, unmet: number): string {
  const accept = landing === "main" ? "Accept and land" : "Accept";
  return unmet > 0 ? `${accept}, ${unmet} ${unmet === 1 ? "line" : "lines"} not met` : accept;
}

export const builtDecideInput = (threadId: string, artifact: Pick<BuiltArtifact, "version">, decision: "approve" | "send-back", note: string | null) => ({
  threadId,
  version: artifact.version,
  decision,
  note,
});

/**
 * What an Intent answer sends: the pick's words alone (null is a yes to Claude's take), the pick's answer with the
 * details under it, which reads as the user's own words, or the details alone as their own answer. null when there is
 * nothing to send.
 */
export function answerWords(pick: { answer: string; words: string | null } | null, details: string): { words: string | null } | null {
  const more = details.trim();
  if (pick) return { words: more ? `${pick.answer}\n${more}` : pick.words };
  return more ? { words: more } : null;
}

export const agreeInput = (threadId: string, interview: Pick<Interview, "statedAt">) => ({ threadId, statedAt: interview.statedAt ?? 0 });
