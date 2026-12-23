// Which kinds of ask show on the new sheet, one file per kind of read/asks.ts. A kind whose file holds null keeps
// today's card. To put a kind on the sheet:
//   1. In its file here, export the component that draws it with Sheet, SheetBar and Claims (app/ui/Sheet.tsx).
//      question.tsx is the example.
//   2. In app/sections.ts, give its fields their slots (<KIND>_SHEET, in place of null).
//   3. Where today's card is drawn, draw askSheet for the kind in its place. StageParts.tsx does it for a question and
//      a Go, which a pane takes as an Ask's `sheet`. An act that names where it runs puts a TargetRow in its SheetBar.
// Nothing in this file changes for a kind.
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
import { send } from "./send";
import type { AskSheet } from "./sheet";

const SHEETS: Record<AskKind, AskSheet | null> = { question, go, answer, plan, built, agree, open, post, send, merge };

/** Draws a kind of ask on its sheet; null while its file is empty, and today's card draws it. */
export function askSheet(kind: AskKind, threadId: string, task: Task): ReactNode {
  const sheet = SHEETS[kind];
  return sheet && createElement(sheet, { threadId, task });
}
