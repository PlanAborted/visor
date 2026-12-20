// The user's voice: a draft in their name is written with the voice skill first.
//
// The voice skill (draft-copy) holds the rules that make a text sound like the user, its language included. A tool
// that drafts words in the user's name takes a draft only once that skill ran for it: bb records each Skill call in
// the thread's timeline, so the check reads what ran, and nothing the session writes can stand in for it.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { rowsOf, type Row } from "./said.js";

/** The voice skill, as a Skill call or the user's slash command names it, with or without its plugin's prefix. */
export const VOICE_SKILL = "draft-copy";

/** What each drafting tool's description says of the voice skill: where its rules live, never the rules themselves. */
export const VOICE_FIRST = `Write the text with the ${VOICE_SKILL} skill first: it holds the user's voice and the language to write in. This tool refuses a draft until ${VOICE_SKILL} ran after your last draft through it.`;

const voiceSkillName = (name: unknown) => typeof name === "string" && (name === VOICE_SKILL || name.endsWith(`:${VOICE_SKILL}`));
const SLASH_COMMAND = new RegExp(`^/(?:[\\w-]+:)?${VOICE_SKILL}(?:\\s|$)`);

const isToolCall = (row: Row, tool: string) =>
  row.kind === "work" && row.workKind === "tool" && row.status === "completed" && (row.toolName === tool || (row.toolName ?? "").endsWith(`:${tool}`));

/** The voice skill ran: the session called it, or the user typed its slash command. */
const voiceRan = (row: Row) =>
  (isToolCall(row, "Skill") && voiceSkillName(row.toolArgs?.skill)) ||
  (row.kind === "conversation" && row.role === "user" && SLASH_COMMAND.test((row.text ?? "").trimStart()));

/** The tools that draft words in the user's name: the voice skill runs before each draft through any of them. */
export const DraftTool = {
  Message: "visor_propose_message",
  Replies: "visor_propose_replies",
  Go: "visor_go",
  Review: "review_propose",
} as const;
export type DraftTool = (typeof DraftTool)[keyof typeof DraftTool];

/** Whether a completed call of a drafting tool held a draft: a Go holds one only when it posts words. */
const HELD_DRAFT: Record<DraftTool, (args: Record<string, unknown>) => boolean> = {
  [DraftTool.Message]: () => true,
  [DraftTool.Replies]: () => true,
  [DraftTool.Go]: (args) => typeof args.text === "string",
  [DraftTool.Review]: () => true,
};

const isDraft = (row: Row) => (Object.keys(HELD_DRAFT) as DraftTool[]).some((tool) => isToolCall(row, tool) && HELD_DRAFT[tool](row.toolArgs ?? {}));

/**
 * Why a draft through `tool` is refused, or null when the voice skill ran after the last completed draft through any
 * drafting tool: one run of the skill stands for one draft. The call being made shows as pending, and a refused one as
 * an error, so neither counts as a draft.
 */
export async function unvoiced(bb: BbPluginApi, threadId: string, tool: DraftTool): Promise<string | null> {
  const rows = await rowsOf(bb, threadId);
  const lastDraft = rows.reduce((found, row, index) => (isDraft(row) ? index : found), -1);
  if (rows.slice(lastDraft + 1).some(voiceRan)) return null;
  return lastDraft < 0
    ? `Write this draft with the ${VOICE_SKILL} skill first (the user's voice and language), then call ${tool} again with its text.`
    : `The ${VOICE_SKILL} skill has not run since the last draft in the user's name: run it for this draft, then call ${tool} again with its text.`;
}
