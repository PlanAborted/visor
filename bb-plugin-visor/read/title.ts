// The titles a Built report gives for the one commit each repo's main gets, checked when the session reports, so a
// broken or missing title never reaches the landing. A project whose land command squashes by itself names its own
// landTitle rule; on every other project that lands on main, the plugin makes the commit.
import type { Built, LandTitleRule } from "../model/index.js";

/** A repo of a task as its titles are read, the task's own first: squashes is true where the plugin makes the one commit, and landTitle holds the rule of a project that makes it itself. */
type TitledRepo = { name: string; squashes: boolean; landTitle: object | null };
const takesTitle = (repo: TitledRepo | undefined) => Boolean(repo && (repo.squashes || repo.landTitle));

/** The title of a repo's one commit: landTitle for the task's own, which is the first, else the repo's entry in landTitles. */
export function squashTitleOf(repo: string, repos: readonly TitledRepo[], built: Pick<Built, "landTitle" | "landTitles">): string | null {
  return repo === repos[0]?.name ? built.landTitle : built.landTitles.find((each) => each.repo === repo)?.title ?? null;
}

/** The repos the plugin squashes that have no title: one with no commit past its base needs none, which the caller reads. */
export const untitledOf = (repos: readonly TitledRepo[], built: Pick<Built, "landTitle" | "landTitles">): string[] =>
  repos.filter((repo) => repo.squashes && squashTitleOf(repo.name, repos, built) === null).map((repo) => repo.name);

/** Why the plugin cannot land a repo's work without a title, and which field gives it. */
export function untitledWords(untitled: readonly string[], repos: readonly TitledRepo[]): string {
  const fields = untitled.map((name) => (name === repos[0]?.name ? `landTitle for ${name}` : `an entry in landTitles for ${name}`));
  return `Main gets one commit from this task in each repo: give ${fields.join(" and ")}, its title in the style of that repo's own git log.`;
}

/** Why the titles of a report do not fit its repos, or null: one no repo takes, two for one repo, or more than one line. */
export function titlesBreak(repos: readonly TitledRepo[], built: Pick<Built, "landTitle" | "landTitles">): string | null {
  const linked = repos.slice(1).filter(takesTitle).map((repo) => repo.name);
  if (built.landTitle && !takesTitle(repos[0])) return `Nothing of ${repos[0]?.name ?? "this task's own repo"} lands on main as one commit: leave landTitle out.`;
  const stray = built.landTitles.find((each) => !linked.includes(each.repo));
  if (stray) return `landTitles names ${stray.repo}, which is no linked repo of this task that lands on main as one commit${linked.length > 0 ? `: ${linked.join(", ")}` : ""}.`;
  const twice = built.landTitles.find((each, at) => built.landTitles.findIndex((other) => other.repo === each.repo) !== at);
  if (twice) return `landTitles gives ${twice.repo} two titles: main gets one commit.`;
  const long = [built.landTitle, ...built.landTitles.map((each) => each.title)].find((title) => title?.includes("\n"));
  return long ? `The title "${long.split("\n")[0]}" goes on past its first line: main's commit has a title alone.` : null;
}

/** The title's shape: the card key in brackets, a type, a lowercase scope, and a description. */
const TITLE_SHAPE = /^\[([A-Z][A-Z0-9]+-\d+)\] ([a-z]+)\(([a-z0-9-]+)\): (.+)$/;

/** The key a task with no card of the tracker's prefix gives its title. */
export const noCardKey = (prefix: string) => `${prefix}-0`;

/**
 * Why a squash title breaks a project's rule, or null when it holds: its shape, its key (one of the task's keys
 * with the tracker's prefix, or <prefix>-0 when it has none), its type, its description's first letter, its length.
 */
export function landTitleBreaks(title: string | null, rule: LandTitleRule, keys: readonly string[], prefix: string): string | null {
  const shape = `"[<key>] <type>(<scope>): <description>"`;
  if (!title) return `This project lands each branch as one titled commit: give landTitle, the squash title ${shape}, or for a linked repo its entry in landTitles.`;
  const parts = TITLE_SHAPE.exec(title);
  if (!parts) return `The landTitle "${title}" does not read ${shape}, with a lowercase scope of letters, digits and dashes.`;
  const [, key = "", type = "", , description = ""] = parts;
  const ownKeys = keys.filter((each) => each.startsWith(`${prefix}-`));
  const allowed = ownKeys.length > 0 ? ownKeys : [noCardKey(prefix)];
  if (!allowed.includes(key)) return `The landTitle's key ${key} is not this task's card: use ${allowed.join(" or ")}.`;
  if (!rule.types.includes(type)) return `The landTitle's type ${type} is not one this project takes: ${rule.types.join(", ")}.`;
  if (description[0] !== description[0]?.toLowerCase()) return `The landTitle's description starts in uppercase: start it in lowercase.`;
  if (title.length > rule.maxLength) return `The landTitle is ${title.length} characters, over this project's ${rule.maxLength}: shorten it.`;
  return null;
}
