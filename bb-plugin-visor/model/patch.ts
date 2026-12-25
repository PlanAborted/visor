// What one file's patch says of the file: its two names, and whether the change adds or removes it.

const HUNK = "\n@@ ";
/** What git says over a patch's lines: the file's names and mode, or that it is binary. No line of the file is read as one of these. */
const headOf = (patch: string): string => patch.slice(0, Math.max(patch.indexOf(HUNK), 0) || patch.length);

/** A side's name in a patch's head; /dev/null stands for no file, and git ends a name with a space in it on a tab. */
const nameOf = (patch: string, line: RegExp): string | null => line.exec(headOf(patch))?.[1]?.replace(/\t$/, "") ?? null;
const WAS = /^--- a\/(.+)$/m;
const NOW = /^\+\+\+ b\/(.+)$/m;
const RENAMED = /^rename to (.+)$/m;
/** A patch with no line of text, a binary file's or a mode's, names the file in its first line alone, the same on both sides. */
const UNCHANGED_NAME = /^diff --git a\/(.+) b\/\1$/m;

export const isAdded = (patch: string): boolean => /^new file mode /m.test(headOf(patch));
export const isRemoved = (patch: string): boolean => /^deleted file mode /m.test(headOf(patch));

/** The file's path now, or, for a file the change removes, its path before. A patch that names none is not read as one. */
export function pathOf(patch: string): string {
  const path = nameOf(patch, NOW) ?? nameOf(patch, WAS) ?? nameOf(patch, RENAMED) ?? nameOf(patch, UNCHANGED_NAME);
  if (path === null) throw new Error(`No file name in this patch: ${headOf(patch)}`);
  return path;
}

/** The file's name before and after, where both sides hold it: only then do lines stand around a change. */
export function bothSides(patch: string): { was: string; now: string } | null {
  const was = nameOf(patch, WAS);
  const now = nameOf(patch, NOW);
  return was && now ? { was, now } : null;
}

/** Lines added and removed in one file's patch. */
export function countsOf(patch: string): { added: number; removed: number } {
  const lines = changedLines(patch);
  const added = lines.filter((line) => line.startsWith("+")).length;
  return { added, removed: lines.length - added };
}

/** The lines a patch adds and removes, each with its sign, without what stands over them. */
const changedLines = (patch: string): string[] => patch.slice(headOf(patch).length).split("\n").filter((line) => /^[+-]/.test(line));

/** How many lines a patch adds and removes. */
export const sizeOf = (patch: string): number => changedLines(patch).length;

// FNV-1a over 32 bits, by its published constants.
const FNV_START = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
const HEX = 16;
/**
 * What a patch changes, in a few letters: another one once a line of the change is another. The lines around it and
 * their numbers do not count, so a branch brought up to date with main keeps the marks of what was read. A patch with no
 * line of text, a binary file's, is marked by its head, which names what the file holds.
 */
export function patchMark(patch: string): string {
  const lines = changedLines(patch);
  let mark = FNV_START;
  for (const letter of lines.length > 0 ? lines.join("\n") : headOf(patch)) mark = Math.imul(mark ^ letter.codePointAt(0)!, FNV_PRIME);
  return (mark >>> 0).toString(HEX);
}
