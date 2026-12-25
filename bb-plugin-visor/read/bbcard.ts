// A card of bb's own that waits in a session's chat, as the one list and its sheet say it: an access the session asks
// for, or a question. bb holds the card and takes its answer; nothing of it is kept here.
import type { BbPluginApi } from "@get-bb/plugin-sdk";

type Interactions = BbPluginApi["sdk"]["threads"]["interactions"];
export type BbCard = Awaited<ReturnType<Interactions["list"]>>[number];
export type CardAnswer = Parameters<Interactions["resolve"]>[0]["resolution"];
type Approval = Extract<BbCard["payload"], { kind: "approval" }>;
type Decision = Approval["availableDecisions"][number];
type Question = Extract<BbCard["payload"], { kind: "user_question" }>["questions"][number];

/** What an access card asks, in one question, with what it would run, change or read, whole. `written`: it is a Markdown text, not a command or a path. */
function accessSaid({ subject }: Approval): { question: string; shows: string | null; written?: boolean } {
  switch (subject.kind) {
    case "command": return { question: "Let Claude run this command?", shows: subject.command };
    case "file_change": return { question: "Let Claude change files?", shows: subject.writeScope };
    case "permission_grant": {
      const { fileSystem, network } = subject.permissions;
      const lines = [...(fileSystem?.read ?? []).map((path) => `Read ${path}`), ...(fileSystem?.write ?? []).map((path) => `Write ${path}`), ...(network?.enabled ? ["Use the network"] : [])];
      return { question: subject.toolName ? `Give ${subject.toolName} this access?` : "Give Claude this access?", shows: lines.join("\n") || null };
    }
    case "plan": return { question: "Let Claude start on this plan?", shows: subject.plan, written: true };
    case "tool_use": return { question: `Let Claude use ${subject.presentation.title ?? subject.tool}?`, shows: subject.presentation.detail ?? null };
  }
}

export const DECISION_SAID: Record<Decision, string> = { allow_once: "Allow once", allow_for_session: "Allow in this chat", deny: "Refuse" };

/** A card as its sheet draws it. `chat`: bb alone draws it, so it is answered there. */
export type CardSaid =
  | { kind: "access"; question: string; why: string | null; shows: string | null; written?: boolean; decisions: readonly Decision[] }
  | { kind: "questions"; questions: readonly Question[] }
  | { kind: "chat"; question: string };

export function cardSaid({ payload }: BbCard): CardSaid {
  if (payload.kind === "approval") {
    const access = payload as Approval;
    return { kind: "access", ...accessSaid(access), why: access.reason, decisions: access.availableDecisions };
  }
  if (payload.kind === "user_question") {
    const { questions } = payload as Extract<BbCard["payload"], { kind: "user_question" }>;
    return { kind: "questions", questions };
  }
  return { kind: "chat", question: "title" in payload ? payload.title : "Claude waits for your answer in the chat" };
}

/** The cards that still wait, oldest first. */
export const cardsWaiting = (cards: readonly BbCard[]): BbCard[] => cards.filter((card) => card.status === "pending").sort((a, b) => a.createdAt - b.createdAt);

/** The answer to an access card: the whole of what it asks, or none of it. */
export function accessAnswer({ payload }: BbCard, decision: Decision): CardAnswer {
  if (decision === "deny") return { decision };
  const { subject } = payload as Approval;
  const grantedPermissions = subject.kind === "permission_grant" ? subject.permissions : "sessionGrant" in subject && decision === "allow_for_session" ? subject.sessionGrant : null;
  return { decision, grantedPermissions };
}

/** What the user picked and typed for each question of a card, by its id. */
export type Picked = Readonly<Record<string, { selected: readonly string[]; text: string }>>;
/** Whether every question the card needs has an answer. */
export const answered = (questions: readonly Question[], picked: Picked): boolean =>
  questions.every((each) => !each.required || (picked[each.id]?.selected.length ?? 0) > 0 || (picked[each.id]?.text.trim() ?? "") !== "");
export const questionsAnswer = (questions: readonly Question[], picked: Picked): CardAnswer => ({
  kind: "user_answer",
  answers: Object.fromEntries(questions.map(({ id }) => {
    const text = picked[id]?.text.trim() ?? "";
    return [id, { selected: [...(picked[id]?.selected ?? [])], ...(text ? { freeText: text } : {}) }];
  })),
});
