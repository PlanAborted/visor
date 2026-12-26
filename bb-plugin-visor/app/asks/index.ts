// The sheet of each kind of ask, one file per kind of read/asks.ts. Every surface that asks the user something draws
// askSheet. A new kind takes two parts:
//   1. A file here that exports the component that draws it with Sheet, SheetBar and Claims (app/ui/Sheet.tsx).
//      question.tsx is the example. An act that names where it runs gives its SheetBar a TargetRow, and draws TickFirst until it is ticked.
//   2. In app/sections.ts, the slot of each of its fields (<KIND>_SHEET).
import { createElement, type ReactNode } from "react";
import type { Task } from "../../model";
import type { AskKind } from "../../read/asks";
import { agree } from "./agree";
import { answer } from "./answer";
import { built } from "./built";
import { go } from "./go";
import { merge } from "./merge";
import { open } from "./open";
import { plan } from "./plan";
import { post } from "./post";
import { question } from "./question";
import { react } from "./react";
import { send } from "./send";
import type { AskSheet } from "./sheet";

const SHEETS: Record<AskKind, AskSheet> = { question, go, react, answer, plan, built, agree, open, post, send, merge };

/** Draws a kind of ask on its sheet. `decision` names the command, where the caller draws one of several that wait. */
export function askSheet(kind: AskKind, threadId: string, task: Task, decision?: string): ReactNode {
  return createElement(SHEETS[kind], { key: threadId, threadId, task, decision });
}
