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
