// The squash title a Built report gives for a project whose land command lands each branch as one titled commit,
// checked against the project's landTitle rule when the session reports, so a broken title never reaches the landing.
import type { LandTitleRule } from "../model/index.js";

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
  if (!title) return `This project lands each branch as one titled commit: give landTitle, the squash title ${shape}.`;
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
