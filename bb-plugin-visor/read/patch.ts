// What one file's patch says of the file: its two names, and whether the change adds or removes it.

/** A side's name in a patch; git quotes a name of unusual letters, and /dev/null stands for no file. */
const nameOf = (patch: string, header: RegExp): string | null => header.exec(patch)?.[1]?.replace(/\t$/, "") ?? null;
const WAS = /^--- a\/(.+)$/m;
const NOW = /^\+\+\+ b\/(.+)$/m;
const ADDED = /^--- \/dev\/null$/m;
const REMOVED = /^\+\+\+ \/dev\/null$/m;

export const isAdded = (patch: string): boolean => ADDED.test(patch);
export const isRemoved = (patch: string): boolean => REMOVED.test(patch);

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

/** The lines a patch adds and removes, each with its sign, without the file names over them. */
const changedLines = (patch: string): string[] => patch.split("\n").filter((line) => /^(\+(?!\+\+)|-(?!--))/.test(line));

/** How many lines a patch adds and removes. */
export const sizeOf = (patch: string): number => changedLines(patch).length;

// FNV-1a over 32 bits, by its published constants.
const FNV_START = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
const HEX = 16;
/**
 * What a patch changes, in a few letters: another one once a line of the change is another. The lines around it and
 * their numbers do not count, so a branch brought up to date with main keeps the marks of what was read.
 */
export function patchMark(patch: string): string {
  let mark = FNV_START;
  for (const letter of changedLines(patch).join("\n")) mark = Math.imul(mark ^ letter.codePointAt(0)!, FNV_PRIME);
  return (mark >>> 0).toString(HEX);
}
