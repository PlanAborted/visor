// The user's notes on the lines of a task's change: where one press sends them, and in which words.
import type { ChangeNote, Task } from "../model/index.js";
import { count, LineSide } from "../model/index.js";
import { allMerged, hasLanded } from "./move.js";

/** Where the notes go: with the waiting report sent back, as an ask that opens the landed task again, or to the session as it works. */
export const NotesWay = { sendBack: "send-back", reopen: "reopen", steer: "steer" } as const;
export type NotesWay = (typeof NotesWay)[keyof typeof NotesWay];

/** Where the task's notes go now, or why it takes none. */
export function notesWay(task: Task, closed: boolean): { way: NotesWay } | { refusal: string } {
  if (closed) return { refusal: "This task is closed, so its change takes no notes. Ask the chief for a new task." };
  if (allMerged(task)) return { refusal: "Its pull requests merged, so this change takes no notes. Ask the chief for a new task." };
  if (task.built?.status === "waiting") return { way: NotesWay.sendBack };
  return { way: hasLanded(task) ? NotesWay.reopen : NotesWay.steer };
}

/** What follows the press, for each way. */
export const NOTES_FOLLOW: Record<NotesWay, string> = {
  [NotesWay.sendBack]: "Then the task asks you again",
  [NotesWay.reopen]: "Then the task opens again",
  [NotesWay.steer]: "Claude reads them as it works",
};

/** The line a note is on, as the user and the session read it. */
export const lineSaid = ({ side, line }: Pick<ChangeNote, "side" | "line">): string => (side === LineSide.old ? `removed line ${line}` : `line ${line}`);

/** The notes in the user's words, each under its file and line, with the line itself, as its number moves once the file changes. */
export const notesSaid = (notes: readonly ChangeNote[]): string =>
  notes.map((note) => `- ${note.repo}/${note.path}, ${lineSaid(note)}${note.code.trim() ? ` (${JSON.stringify(note.code.trim())})` : ""}: ${note.text}`).join("\n");

/** The message that carries the notes to a session, where no report waits to be sent back. */
export const notesMessage = (notes: readonly ChangeNote[], way: Exclude<NotesWay, "send-back">): string[] => [
  way === NotesWay.reopen ? `Change this in what landed. I left ${count(notes.length, "note")} on its lines:` : `I left ${count(notes.length, "note")} on the lines of your change:`,
  notesSaid(notes),
];
