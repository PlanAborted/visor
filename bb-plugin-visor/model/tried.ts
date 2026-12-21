// What a session tried before it asks a person for a fact, kept on the question it asks (read/tried.ts checks it).
import { z } from "zod";
import { line } from "./line.js";

/** What the session ran or read to settle a fact itself, with what it found. */
export const triedSchema = z
  .array(z.object({ did: line.describe("A doc read, a data read or a command run, named so the user can run it again."), found: line.describe("What it showed.") }))
  .max(6)
  .default([])
  .describe("What you tried to settle the fact yourself before you ask a person: each doc read, data read or command, with what it showed.");

/** Why the tries cannot settle it, or why the question asks no fact at all (a decision, a preference, an agreement). */
export const whyNotSchema = line
  .nullable()
  .default(null)
  .describe("Why what you tried cannot settle it; or, when the question asks a person for no fact (their decision, their preference, their agreement), say so.");
