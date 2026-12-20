// Timeline rows of the voice check (kernel/voice.ts): a tool call as bb draws it, and the voice skill's call.
import type { Row } from "../../kernel/said.js";

/** A tool call's timeline row: bb puts the tool's server before its name (bb:visor_go). */
export const toolRow = (toolName: string, toolArgs: Record<string, unknown>, status = "completed"): Row => ({ kind: "work", workKind: "tool", toolName, toolArgs, status });
/** The session ran the voice skill. */
export const VOICED = toolRow("Skill", { skill: "bb-global-skills:draft-copy" });
