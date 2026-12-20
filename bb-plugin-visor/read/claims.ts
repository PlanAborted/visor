// What a chief reply says of a task by hand, where bb draws the task's status line (statusline.ts) from its record:
// a task named in prose, and a state stated in prose. The Stop hook gate-chief-status.sh logs each one it finds.
//
// A guardrail against an honest habit, not against evasion: the chief wrote a task's state from memory three times on
// 2026-12-19, and each was wrong when the user read it. It reads prose only: code blocks, inline code, > quotes,
// double-quoted words and ::directive lines are skipped, as words the reply quotes are not words it claims.

/** An open task as a reply can name it: its thread, its ticket keys and its title. */
export interface NamedTask {
  id: string;
  keys: readonly string[];
  title: string | null;
}

/** Each kind of state a task's record holds, which the status line draws and the chief never writes. */
export const StateKind = {
  waitsOnUser: "waits on the user",
  step: "a step",
  decision: "a decision",
  landing: "the landing",
  hold: "a hold",
} as const;
export type StateKind = keyof typeof StateKind;

/**
 * The phrasings that state each kind, from the chief's messages: "still waits for your Go", "the session is now on
 * step 16", "you had already answered this one", "it landed", "the task is paused".
 */
export const STATE_PHRASES: Record<StateKind, readonly RegExp[]> = {
  waitsOnUser: [/\bwaits? (?:for|on) (?:you|your)\b/i, /\bwaiting (?:for|on) (?:you|your)\b/i, /\bin your queue\b/i, /\bneeds? (?:you|your)\b/i, /\bis (?:yours|on you)\b/i],
  step: [/\bstep \d+\b/i, /\bin progress\b/i, /\bis (?:now )?on (?:its |the )?(?:next |last )?step\b/i],
  decision: [/\b(?:you|the user|the chief|I) (?:had |have )?(?:already )?(?:answered|decided|approved|accepted|chose|pressed)\b/i, /\b(?:answered|decided|approved|accepted|chosen) by\b/i, /\balready answered\b/i],
  landing: [/\blanded\b/i, /\blanding\b/i, /\bmerged\b/i, /\bon main\b/i],
  hold: [/\b(?:it|the task|this task|that task) (?:is|was|stays|remains|got) (?:now )?(?:held|paused|deferred|stopped)\b/i, /\bput (?:it )?off\b/i],
};

/** How prose named a task: by its thread id (an @thread mention too), or by its ticket key or exact title. */
export const NameKind = { thread: "thread", key: "key", title: "title" } as const;
export type NameKind = (typeof NameKind)[keyof typeof NameKind];

export interface Claims {
  /** Each task named in prose, by the words that named it and how. */
  named: { id: string; by: string; how: NameKind }[];
  /** Each state stated in prose, by its kind and the words that stated it. */
  stated: { kind: StateKind; words: string }[];
}

/** A line bb draws as a directive (::task{...}, ::on-you): no prose. */
const DIRECTIVE_LINE = /^[ \t]*::[a-z][a-z-]*(?:\{[^}\n]*\})?[ \t]*$/gm;
/** A Markdown link's target, and a bare URL: an address, not prose. */
const LINK_TARGET = /\]\([^)\s]*\)/g;
const URL = /\bhttps?:\/\/\S+/g;
const FENCE = /^[ \t]*(```|~~~).*?^[ \t]*\1[^\n]*$/gms;
const QUOTE_LINE = /^[ \t]*>.*$/gm;
const INLINE_CODE = /`[^`\n]*`/g;
/** Words in straight or curly double quotes on one line, such as a notice's title the reply quotes. */
const QUOTED = /"[^"\n]*"|“[^”\n]*”/g;

/** The reply without what is not prose: code blocks, quotes, directive lines, inline code, quoted words, link targets and URLs. */
export function proseOf(text: string): string {
  return text.replace(FENCE, "").replace(QUOTE_LINE, "").replace(DIRECTIVE_LINE, "").replace(INLINE_CODE, "X").replace(QUOTED, "X").replace(LINK_TARGET, "]").replace(URL, "X");
}

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Whether prose holds a name as a whole word or phrase. */
const holds = (prose: string, name: string) => new RegExp(`(?<![\\w-])${escaped(name)}(?![\\w-])`).test(prose);

const ALL_KINDS = Object.keys(STATE_PHRASES) as StateKind[];

/**
 * What the reply says of a task by hand: each open task it names in prose, and each state of the given kinds (every
 * kind by default) it states there.
 */
export function claimsIn(text: string, tasks: readonly NamedTask[], kinds: readonly StateKind[] = ALL_KINDS): Claims {
  const prose = proseOf(text);
  const named = tasks.flatMap((task) => {
    const names: [string, NameKind][] = [[task.id, NameKind.thread], ...task.keys.map((key): [string, NameKind] => [key, NameKind.key]), ...(task.title ? [[task.title, NameKind.title] as [string, NameKind]] : [])];
    const found = names.find(([name]) => holds(prose, name));
    return found ? [{ id: task.id, by: found[0], how: found[1] }] : [];
  });
  const stated = kinds.flatMap((kind) =>
    STATE_PHRASES[kind].flatMap((phrase) => {
      const found = phrase.exec(prose);
      return found ? [{ kind, words: found[0] }] : [];
    }),
  );
  return { named, stated };
}
