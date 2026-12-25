// A task's change in chapters: which files stand together on its page, under which title, and in which order. The
// report names them; in a swarm each part is one; and a change that has neither stands by its folders. Tests and small
// edits stand apart, by a fixed rule, never by what a session says of them.
import { count, type Chapter, type SplitPart } from "../model/index.js";
import { isAdded, isRemoved, sizeOf } from "../model/patch.js";

/** The most files a sheet holds: past them, the task's change has a page of its own, and its report names chapters. */
export const FILES_IN_VIEW = 5;
/** The most lines a small edit changes: such a file (an import, a renamed word) says little of what the change does. Our choice, not measured. */
export const SMALL_EDIT_LINES = 6;
/** The most files a folder's group holds before it splits by the folders in it: about two screens of a phone. Our choice, not measured. */
const FOLDER_FILES = 15;

/** A changed file, by its repo's name and its path there. */
export interface Changed {
  repo: string;
  path: string;
  patch: string;
}

/** Files that stand together in one repo. `aside`: they say little of what the change does. */
export interface FileGroup<File> {
  title: string;
  why: string | null;
  aside: boolean;
  files: File[];
}

const TEST = /(^|\/)(tests?|__tests__|specs?|e2e)\/|[._](test|spec)\.[^./]+$/;
const isTest = (file: Changed): boolean => TEST.test(file.path);
/** A file the change adds or removes is no edit, however short. */
const isSmall = ({ patch }: Changed): boolean => sizeOf(patch) <= SMALL_EDIT_LINES && !isAdded(patch) && !isRemoved(patch);
const isAside = (file: Changed): boolean => isTest(file) || isSmall(file);

/** A file as a report names it: a linked repo's starts with the repo's name, and the thread's own repo's does not. */
const saidOf = (file: Pick<Changed, "repo" | "path">, linked: readonly string[]): string => (linked.includes(file.repo) ? `${file.repo}/${file.path}` : file.path);
/** Whether a named file or folder is this file, or holds it. */
const holds = (named: string, said: string): boolean => said === named || said.startsWith(`${named.replace(/\/+$/, "")}/`);

/** The chapter each file is in, by its place, the closest name first: a file named beside its folder is in the chapter that names the file. */
function chapterAt(said: string, chapters: readonly Pick<Chapter, "files">[]): number | null {
  const named = chapters.flatMap((chapter, at) => chapter.files.filter((name) => holds(name, said)).map((name) => ({ at, length: name.length })));
  return named.sort((one, other) => other.length - one.length)[0]?.at ?? null;
}

/** A swarm's parts as chapters: each on the files its split gives it. */
export const partChapters = (split: readonly SplitPart[]): Chapter[] =>
  split.map(({ name, builds, repo, owns }) => ({ title: name, why: builds, files: owns.map((path) => (repo ? `${repo}/${path}` : path)) }));

/** Why a report's chapters do not tell its change, or null: too large with none, a name no changed file has, or one name in two chapters. */
export function chaptersRefusal(chapters: readonly Chapter[], files: readonly Changed[], linked: readonly string[]): string | null {
  const main = files.filter((file) => !isAside(file));
  if (chapters.length === 0) {
    return main.length > FILES_IN_VIEW
      ? `The change has ${count(main.length, "file")} beside its tests and small edits, so the user reads it in chapters: give chapters, each a title, why in one sentence, and its files or folders.`
      : null;
  }
  const said = files.map((file) => saidOf(file, linked));
  const named = chapters.flatMap((chapter) => chapter.files);
  const unknown = named.filter((name) => !said.some((file) => holds(name, file)));
  const twice = [...new Set(named.filter((name, at) => named.indexOf(name) !== at))];
  const lines = [
    unknown.length > 0 ? `chapters name what this change does not touch: ${unknown.join(", ")}. Name each file from its repo's root, a linked repo's with the repo's name first.` : null,
    twice.length > 0 ? `chapters name the same file twice: ${twice.join(", ")}. Each file stands in one chapter.` : null,
  ].filter((line) => line !== null);
  return lines.length > 0 ? lines.join("\n") : null;
}

const largestFirst = <File extends Changed>(files: readonly File[]): File[] => [...files].sort((one, other) => sizeOf(other.patch) - sizeOf(one.patch));
const group = <File extends Changed>(title: string, why: string | null, files: readonly File[], aside = false): FileGroup<File> => ({ title, why, aside, files: largestFirst(files) });

/** Files by their folder: one that holds too many splits by the folders in it, and a folder with one file stays with its parent. */
function byFolder<File extends Changed>(files: readonly File[], folder = ""): FileGroup<File>[] {
  const inside = new Map<string, File[]>();
  const here: File[] = [];
  for (const file of files) {
    const next = file.path.indexOf("/", folder.length);
    if (next === -1) here.push(file);
    else inside.set(file.path.slice(0, next + 1), [...(inside.get(file.path.slice(0, next + 1)) ?? []), file]);
  }
  const [only] = inside.keys();
  if (here.length === 0 && inside.size === 1) return byFolder(files, only);
  const whole = [group(folder.replace(/\/$/, "") || "The repo's root", null, files)];
  if (files.length <= FOLDER_FILES || inside.size === 0) return whole;
  const lone = [...inside.values()].filter((each) => each.length === 1).flat();
  const split = [...inside].filter(([, each]) => each.length > 1).flatMap(([name, each]) => byFolder(each, name));
  const rest = [...here, ...lone];
  return rest.length > 0 ? [...split, group(whole[0]!.title, null, rest)] : split;
}

/**
 * One repo's files in the groups its page draws, in their order: the chapters, or the folders when none names a file of it, each
 * with its largest file first; what no chapter names; then the tests and the small edits, which are less to read. A
 * chapter of tests and small edits alone keeps them.
 */
export function groupsOf<File extends Changed>(files: readonly File[], chapters: readonly Chapter[], linked: readonly string[]): FileGroup<File>[] {
  const placed = files.map((file) => ({ file, at: chapterAt(saidOf(file, linked), chapters) }));
  const kept = new Set<File>();
  const told = chapters.flatMap(({ title, why }, at) => {
    const all = placed.filter((each) => each.at === at).map((each) => each.file);
    const main = all.filter((file) => !isAside(file));
    const own = main.length > 0 ? main : all;
    for (const file of own) kept.add(file);
    return own.length > 0 ? [group(title, why, own)] : [];
  });
  const left = files.filter((file) => !kept.has(file));
  const main = left.filter((file) => !isAside(file));
  const tests = left.filter(isTest);
  const small = left.filter((file) => isSmall(file) && !isTest(file));
  const lines = (each: FileGroup<File>) => each.files.reduce((sum, file) => sum + sizeOf(file.patch), 0);
  const untold = told.length === 0 ? byFolder(main).sort((one, other) => lines(other) - lines(one)) : [group("The rest", "The files no chapter names.", main)];
  return [
    ...told,
    ...untold,
    group("Tests", "What proves the change.", tests, true),
    group("Small edits", `${SMALL_EDIT_LINES} lines or fewer in each file.`, small, true),
  ].filter((each) => each.files.length > 0);
}
