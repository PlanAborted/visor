// The people list read for a GitHub author: the colleague whose GitHub login it is.
import type { Reviewer, SlackColleague } from "../model/index.js";

/** The colleague on the list with this GitHub login, or null. GitHub logins ignore case. */
export function colleagueOf(people: readonly SlackColleague[], login: string): SlackColleague | null {
  const wanted = login.toLowerCase();
  return people.find((person) => person.github?.toLowerCase() === wanted) ?? null;
}

/** A person as a sentence names them: by the people list when their GitHub login is on it, else by that login. */
export const nameOf = (people: readonly SlackColleague[], login: string): string => colleagueOf(people, login)?.name ?? login;

/** How a reply card names a reviewer: from the people list when their login is on it, else by GitHub. */
export interface ReviewerLabel {
  name: string;
  /** Their role on the list, or null when they are not on it. */
  role: string | null;
  /** Their GitHub login, shown beside a GitHub name; null when the name already is the login or comes from the list. */
  login: string | null;
}

export function reviewerLabel(people: readonly SlackColleague[], reviewer: Reviewer): ReviewerLabel {
  const person = colleagueOf(people, reviewer.login);
  if (person) return { name: person.name, role: person.role, login: null };
  return { name: reviewer.name ?? reviewer.login, role: null, login: reviewer.name ? reviewer.login : null };
}
