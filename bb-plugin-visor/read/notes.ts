// The user's notes on the lines of a task's change: where one press sends them, and in which words.
import type { ChangeNote, Task } from "../model/index.js";
import { count, LineSide } from "../model/index.js";
import { allMerged, awaitsLanding, hasLanded } from "./move.js";

/**
 * Where the notes go: with the waiting report sent back, as an ask that opens the landed task again, to the session as it
 * works, or, once the task closed or its pull requests merged, to the chief, who starts a new task for them.
 */
export const NotesWay = { sendBack: "send-back", reopen: "reopen", steer: "steer", chief: "chief" } as const;
export type NotesWay = (typeof NotesWay)[keyof typeof NotesWay];

/** The accepted report is on its way to main, so a session that changed a file now would change what lands. A blocked landing is its session's to fix. */
const isLanding = (task: Task): boolean => task.land?.state === "landing" || (awaitsLanding(task) && task.land === null);

/** Where the task's notes go now, or why it takes none. */
export function notesWay(task: Task, closed: boolean): { way: NotesWay } | { refusal: string } {
  if (closed || allMerged(task)) return { way: NotesWay.chief };
  if (isLanding(task)) return { refusal: "This change is landing now, so it takes no notes. It takes them again once it landed." };
  if (task.built?.status === "waiting") return { way: NotesWay.sendBack };
  return { way: hasLanded(task) ? NotesWay.reopen : NotesWay.steer };
}

/** What follows the press, for each way. */
export const NOTES_FOLLOW: Record<NotesWay, string> = {
  [NotesWay.sendBack]: "Then the task asks you again",
  [NotesWay.reopen]: "Then the task opens again",
  [NotesWay.steer]: "Claude reads them as it works",
  [NotesWay.chief]: "Then the chief starts a task for them",
};

/** The line a note is on, as the user and the session read it. */
export const lineSaid = ({ side, line }: Pick<ChangeNote, "side" | "line">): string => (side === LineSide.old ? `removed line ${line}` : `line ${line}`);

/** The notes in the user's words, each under its file and line, with the line itself, as its number moves once the file changes. */
export const notesSaid = (notes: readonly ChangeNote[]): string =>
  notes.map((note) => `- ${note.repo}/${note.path}, ${lineSaid(note)}${note.code.trim() ? ` (${JSON.stringify(note.code.trim())})` : ""}: ${note.text}`).join("\n");

/** What opens the message that carries the notes, where no report waits to be sent back. `of`: the task whose change they are on. */
const OPENING: Record<Exclude<NotesWay, "send-back">, (notes: string, of: { threadId: string; title: string }) => string> = {
  [NotesWay.reopen]: (notes) => `Change this in what landed. I left ${notes} on its lines:`,
  [NotesWay.steer]: (notes) => `I left ${notes} on the lines of your change:`,
  [NotesWay.chief]: (notes, { threadId, title }) => `Start a task that changes this in what "${title}" (@thread:${threadId}) built. I left ${notes} on its lines:`,
};
export const notesMessage = (notes: readonly ChangeNote[], way: Exclude<NotesWay, "send-back">, of: { threadId: string; title: string }): string[] => [OPENING[way](count(notes.length, "note"), of), notesSaid(notes)];
