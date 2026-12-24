// What the sheet says of a text that goes out in the user's name, the replies to a review and a message to a
// colleague: its question, where it goes, what follows its press, the press's words, and why it cannot go yet. The
// server's handlers hold the checks: who decides, a stale version, a text already gone.
import type { OutgoingArtifact, Pull, RepliesArtifact, SlackColleague, Task } from "../model/index.js";
import { count } from "../model/index.js";
import { reviewerLabel } from "./people.js";
import { NEW_DM, readable, YOU } from "./slack.js";

const LIST = new Intl.ListFormat("en-GB", { type: "conjunction" });
/** The most people a question names before it counts the rest: more would not fit its two lines on a phone. */
const NAMED_MAX = 3;

/** People as one phrase, each named once: "Marie, Julia and 3 others". */
function named(people: readonly string[]): string {
  const once = [...new Set(people)];
  if (once.length <= NAMED_MAX) return LIST.format(once);
  const shown = once.slice(0, NAMED_MAX - 1);
  return LIST.format([...shown, count(once.length - shown.length, "other")]);
}

const repliesOf = (n: number) => (n === 1 ? "1 reply" : `${n} replies`);

const WORDS = ["None", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];
const inWords = (n: number): string => WORDS[n] ?? String(n);

/** What became of the remarks: "Two remarks are fixed in the code, one asks back." */
function reviewSaid(changed: number, asks: number): string {
  const fixed = changed === 0 ? "No remark changed the code" : `${inWords(changed)} ${changed === 1 ? "remark is" : "remarks are"} fixed in the code`;
  return `${fixed}${asks > 0 ? `, ${inWords(asks).toLowerCase()} ${asks === 1 ? "asks" : "ask"} back` : ""}.`;
}

/** Where a comment stands, as a sentence names it: src/hours.ts:18 is "hours.ts line 18". */
export function placeSaid(where: string): string {
  const [, file, at] = /^(.*?)(?::(\d+))?$/.exec(where)!;
  const name = file!.slice(file!.lastIndexOf("/") + 1);
  return at ? `${name} line ${at}` : name;
}

/** What the replies' sheet says while the user keeps some of them. */
export interface PostWords {
  question: string;
  why: string;
  /** The pull request, as the row the user ticks names it. */
  target: string;
  /** Everything the press does, as sentences. */
  follows: string;
  press: string;
  /** Why nothing can be posted, or null. */
  refusal: string | null;
}

/** The words of a post: kept says, by index, which replies go out. A correction already on GitHub is not written again. */
export function postWords({ body, described }: RepliesArtifact, kept: readonly boolean[], opened: readonly Pick<Pull, "repo" | "number">[], people: readonly SlackColleague[], work: string | null = null): PostWords {
  const number = opened.find((pull) => pull.repo === body.repo)?.number;
  const target = number == null ? body.repo : `${body.repo} #${number}`;
  const going = body.replies.filter((_, index) => kept[index] !== false);
  const corrects = body.description.length > 0 && !described;
  const nothing = going.length === 0 && body.description.length === 0;
  const asking = going.filter((reply) => reply.asks).length;
  const closing = going.length - asking;
  // With every reply left out and nothing else to post, the question keeps naming the replies it is about.
  const about = nothing ? body.replies : going;
  const reviewers = about.flatMap(({ reviewer }) => (reviewer ? [reviewerLabel(people, reviewer).name] : []));
  const replies = repliesOf(about.length);
  const alone = corrects ? { question: `Correct the description of ${target}?`, press: "Correct the description" } : { question: `Push the branch of ${target}?`, press: "Push the branch" };
  const does = ["The branch is pushed", ...(corrects ? ["the description is corrected"] : []), ...(closing > 0 ? [`${count(closing, "conversation")} ${closing === 1 ? "closes" : "close"}`] : [])];
  const changed = body.replies.filter((reply) => reply.change !== null).length;
  return {
    question: about.length === 0 ? alone.question : `Post ${replies}${reviewers.length > 0 ? ` to ${named(reviewers)}` : ` on ${target}`}?`,
    why:
      body.replies.length === 0
        ? corrects
          ? "The description says something the code no longer does."
          : "The description is corrected already."
        : `They reviewed ${work ?? target}. ${reviewSaid(changed, body.replies.filter((reply) => reply.asks).length)}`,
    target,
    follows: `${LIST.format(does)}.${asking > 0 ? ` ${count(asking, "conversation")} ${asking === 1 ? "stays" : "stay"} open for an answer.` : ""}`,
    press: about.length === 0 ? alone.press : `Post ${replies}`,
    refusal: nothing ? "Every reply is left out. Put one back to post it, or ask for changes." : null,
  };
}

/** A person's name with their role after a comma, where the plugin adds it in brackets: "Marie, product owner". */
const roleAfter = (label: string) => label.replace(/ \((.*)\)$/, ", $1");
/** Whom a message goes to, as the row the user ticks names them: with their role when it is one person. */
export function recipientInFull(task: Pick<Task, "slack">, body: OutgoingArtifact["body"]): string {
  const short = recipient(task, body);
  const person = task.slack.flatMap((note) => note.people).find((each) => each !== YOU && nameOnly(each) === short);
  return person ? roleAfter(person) : short;
}

/** A person's name without what the plugin adds after it: their role, or their handle. */
const nameOnly = (label: string) => label.replace(/ \(.*$/, "");

/** Whom a message goes to when bb knows no name there. */
export const UNNAMED = "the conversation";

/** Whom a message goes to, in a few words, from the plugin's own record of the conversation, never from a session's words. */
export function recipient({ slack }: Pick<Task, "slack">, { channel, thread, to }: OutgoingArtifact["body"]): string {
  // A new DM: its person stands only in the place the plugin wrote.
  if (channel === null) return nameOnly(to.replace(NEW_DM, ""));
  const note = slack.find((each) => (thread === null ? each.thread.startsWith(`${channel}:`) : each.thread === `${channel}:${thread}`));
  // A note names one thread's authors: outside a thread, a channel or a group DM reaches more people than it names.
  if (thread === null && note?.kind !== "im") return note?.kind === "mpim" ? "everyone in the group DM" : "everyone in the channel";
  const others = (note?.people ?? []).filter((each) => each !== YOU).map(nameOnly);
  return others.length > 0 ? named(others) : UNNAMED;
}

/**
 * The last post of the thread a message answers, for its sheet to show beside the text; null when it answers none, or
 * the user wrote last. since: it came after the draft, which does not answer it.
 */
export function answeredPost({ slack }: Pick<Task, "slack">, { answers, seen }: Pick<OutgoingArtifact, "answers" | "seen">): { author: string; text: string; since: boolean } | null {
  const last = answers === null ? null : (slack.find((note) => note.thread === answers)?.last ?? null);
  return last?.text && !last.mine ? { author: nameOnly(last.author), text: readable(last.text, new Map()), since: seen !== null && Number(last.ts) > Number(seen) } : null;
}
