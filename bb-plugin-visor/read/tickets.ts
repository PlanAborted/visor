// What went wrong with a task's tickets, said once per cause: a setup gap (no tracker named) reaches every ticket
// alike, and the Build sheet says it in one line, naming the tickets only when the cause reaches some of them.
import { jiraSiteOf, jiraUrl, type CardText, type Ticket } from "../model/index.js";

/**
 * Each distinct problem of the tickets, in the order first met, with the keys of the tickets it reached: no keys
 * when it reached every ticket, as the line then speaks for all of them. The own card's description problem comes
 * last, and names its card itself.
 */
export function ticketProblems(tickets: readonly Ticket[], card: CardText | null): { text: string; keys: string[] }[] {
  const byText = new Map<string, string[]>();
  for (const ticket of tickets) {
    for (const text of [ticket.problem, ticket.notTaken]) {
      if (text) byText.set(text, [...(byText.get(text) ?? []), ticket.key]);
    }
  }
  const problems = [...byText].map(([text, keys]) => ({ text, keys: keys.length === tickets.length ? [] : keys }));
  return card?.problem ? [...problems, { text: card.problem, keys: [] }] : problems;
}

/**
 * Where a key opens: a task's own ticket at the url its tracker gave, none when no read gave one; another ticket (a
 * brief's neighbour, a grounding source) on the Jira site one of the task's tickets opens on, none on Trello.
 */
export function ticketUrlOf(tickets: readonly Ticket[], key: string): string | null {
  const own = tickets.find((ticket) => ticket.key === key);
  if (own) return own.url;
  for (const ticket of tickets) {
    const site = ticket.url ? jiraSiteOf(ticket.url, ticket.key) : null;
    if (site) return jiraUrl(site, key);
  }
  return null;
}

/** A task title's leading ticket keys, as visor_begin writes them (the keys, then the title, joined by spaces), and the rest. */
export function titleKeysOf(title: string, keys: readonly string[]): { keys: string[]; rest: string } {
  const words = title.split(" ");
  const firstWord = words.findIndex((word) => !keys.includes(word));
  const split = firstWord === -1 ? words.length : firstWord;
  return { keys: words.slice(0, split), rest: words.slice(split).join(" ") };
}
