// What the sheet says of a text that goes out in the user's name, the replies to a review and a message to a
// colleague: its question, where it goes, what follows its press, the press's words, and why it cannot go yet. The
// server's handlers hold the checks: who decides, a stale version, a text already gone.
import type { OutgoingArtifact, Pull, RepliesArtifact, SlackColleague, Task } from "../model/index.js";
import { count } from "../model/index.js";
import { reviewerLabel } from "./people.js";
import { NEW_DM, readable, YOU } from "./slack.js";

const LIST = new Intl.ListFormat("en", { type: "conjunction" });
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
export function postWords({ body, described }: RepliesArtifact, kept: readonly boolean[], opened: readonly Pick<Pull, "repo" | "number">[], people: readonly SlackColleague[]): PostWords {
  const number = opened.find((pull) => pull.repo === body.repo)?.number;
  const target = number === undefined ? body.repo : `${body.repo} #${number}`;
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
  const does = [
    "pushes the branch to GitHub",
    ...(corrects ? ["corrects the pull request's description"] : []),
    ...(going.length > 0 ? [`posts ${going.length === 1 ? "the reply" : replies} in your name`] : []),
    ...(closing > 0 ? [`resolves ${count(closing, "conversation")}`] : []),
  ];
  const changed = body.replies.filter((reply) => reply.change !== null).length;
  return {
    question: about.length === 0 ? alone.question : `Post ${replies}${reviewers.length > 0 ? ` to ${named(reviewers)}` : ` on ${target}`}?`,
    why:
      body.replies.length === 0
        ? corrects
          ? "The description says something the code no longer does."
          : "The description is corrected already."
        : `They reviewed ${target}. ${changed === 0 ? "No comment changed the code." : `${changed} of ${count(body.replies.length, "comment")} changed the code.`}`,
    target,
    follows: `The press ${LIST.format(does)}.${asking > 0 ? ` ${count(asking, "conversation")} ${asking === 1 ? "stays" : "stay"} open for an answer.` : ""}`,
    press: about.length === 0 ? alone.press : `Post ${replies}`,
    refusal: nothing ? "Every reply is left out. Put one back to post it, or ask for changes." : null,
  };
}

/** A person's name without what the plugin adds after it: their role, or their handle. */
const nameOnly = (label: string) => label.replace(/ \(.*$/, "");

/** Whom a message goes to, in a few words, from the plugin's own record of the conversation, never from a session's words. */
export function recipient({ slack }: Pick<Task, "slack">, { channel, thread, to }: OutgoingArtifact["body"]): string {
  // A new DM: its person stands only in the place the plugin wrote.
  if (channel === null) return nameOnly(to.replace(NEW_DM, ""));
  const note = slack.find((each) => (thread === null ? each.thread.startsWith(`${channel}:`) : each.thread === `${channel}:${thread}`));
  // A note names one thread's authors: outside a thread, a channel or a group DM reaches more people than it names.
  if (thread === null && note?.kind !== "im") return note?.kind === "mpim" ? "everyone in the group DM" : "everyone in the channel";
  const others = (note?.people ?? []).filter((each) => each !== YOU).map(nameOnly);
  return others.length > 0 ? named(others) : "this conversation";
}

/**
 * The last post of the thread a message answers, for its sheet to show beside the text; null when it answers none, or
 * the user wrote last. since: it came after the draft, which does not answer it.
 */
export function answeredPost({ slack }: Pick<Task, "slack">, { answers, seen }: Pick<OutgoingArtifact, "answers" | "seen">): { author: string; text: string; since: boolean } | null {
  const last = answers === null ? null : (slack.find((note) => note.thread === answers)?.last ?? null);
  return last?.text && !last.mine ? { author: last.author, text: readable(last.text, new Map()), since: seen !== null && Number(last.ts) > Number(seen) } : null;
}
