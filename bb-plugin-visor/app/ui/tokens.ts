// The design system's tokens: direction C, Pipeline, on bb's theme colours. A pane takes every colour, text size,
// radius, gap, padding and margin from here (or from a component built on these), never a raw value: the lint rule
// `design-system/no-raw` in .oxlintrc.json refuses one outside app/ui and components/ui.
//
// Colours are bb's own theme variables, so a pane follows bb's dark and light themes and any palette. C's roles map
// onto them: amber is the user's (attention), violet is Claude's (merged-PR purple), grey is someone else's, teal is done (success),
// red is a fault (destructive).
//
// Below 768 px wide (max-md, a phone) text grows a step and every control is 44 px tall: a finger, not a pointer.
// A field's text is the exception: it keys on the pointer (pointer-coarse), so a phone held sideways gets it too.
//
// No line down one edge of an item, at any width: a selected item takes surface.chosen, a quote surface.box, and two
// panes part with divide-x on their parent. The user banned the side line as "pure ai slop design", and the lint rule
// `design-system/no-side-accent` refuses a side border or a side inset shadow anywhere in app/. A step's mark has no
// line beside its text; only the stages share one track through their marks.

/**
 * The four inks, brightest first. A heading is always brighter than what it heads, and empty text is the dimmest:
 * use the next ink down for each level of a hierarchy, never the same one twice.
 */
export const ink = {
  1: "text-foreground",
  2: "text-muted-foreground",
  3: "text-subtle-foreground",
  4: "text-subtle-foreground/70",
} as const;
export type Ink = keyof typeof ink;

/** Whose a thing is, or how it ended: the text colour of each tone. */
export const tone = {
  you: "text-attention",
  // Claude's violet is bb's merged-PR purple, which every bb theme sets for dark and light.
  claude: "text-pr-merged",
  other: "text-subtle-foreground",
  ok: "text-success-foreground",
  warn: "text-warning",
  // bb's red as text: darker on a light ground and lighter on a dark one, where the theme's own reads under 4.5:1.
  bad: "text-[oklch(from_var(--destructive)_min(l,0.5)_c_h)] dark:text-[oklch(from_var(--destructive)_max(l,0.68)_c_h)]",
} as const;
export type Tone = keyof typeof tone;
/** The user's colour as a CSS value, for a style that reaches past the pane: the icon of a waiting pane's tab in bb's strip. */
export const youColor = "var(--attention)";

/** The same tones as a fill: a track's segment, a dot. `none` is a stage not reached. */
export const fill = {
  you: "bg-attention",
  claude: "bg-pr-merged",
  other: "bg-subtle-foreground",
  ok: "bg-success",
  warn: "bg-warning",
  bad: "bg-destructive",
  none: "bg-border",
  ink: "bg-foreground",
} as const;

/** A change's text colour in a diagram and its legend: bb's diff colours, a removal struck through. */
export const change = {
  added: "text-diff-added",
  changed: "text-warning-text",
  removed: "text-diff-removed line-through",
} as const;

/** The grounds and the hairline: the pane's ground, a box's ground, a raised control, a pressed or chosen row. */
export const surface = {
  pane: "bg-background",
  box: "bg-surface-recessed",
  /** A box's ground over the pane's, opaque: bb's box ground is see-through, and what scrolls under a stuck bar must not show. */
  boxSolid: "bg-background bg-[linear-gradient(var(--surface-recessed),var(--surface-recessed))]",
  raised: "bg-surface-raised",
  hover: "hover:bg-state-hover",
  chosen: "bg-state-active",
  /** What dims the app behind a dialog. */
  scrim: "bg-background/70",
} as const;
export const line = {
  all: "border border-border",
  top: "border-t border-border",
  bottom: "border-b border-border",
  bad: "border border-surface-destructive-border",
} as const;
/** An edge's colour alone, for a border whose width is set beside it. */
export const edge = {
  plain: "border-border",
  chosen: "border-primary/60",
  strong: "border-muted-foreground",
  /** The edge of what waits on the user: the next decision's card. */
  you: "border-attention/60",
  /** The edge of a part the work adds. */
  added: "border-success-foreground/60",
  /** The edge of a sheet that asks. */
  asks: "border-[color-mix(in_oklab,var(--attention)_55%,var(--background))]",
} as const;

/** The marks of a choice: a radio's ring and its dot, and a kept item's box, on and off. */
export const mark = {
  ring: "border-primary",
  ringOff: "border-subtle-foreground",
  dot: "bg-primary",
  kept: "border-primary bg-primary text-primary-foreground",
  keptOff: "border-border",
  /**
   * The item a row of the list selected, in its stage's view: set on the view, it tints the one element that holds
   * data-selected as the list tints its chosen row (StepList: surface.chosen, radius.box). The tint reaches 6 px past
   * the item on each side (a negative margin the padding pays back), so the text keeps air and does not move; a view
   * keeps at least that padding. An item that has the whole sheet to itself (data-alone) takes no tint.
   */
  item: "[&_[data-selected]:not([data-alone])]:-mx-1.5 [&_[data-selected]:not([data-alone])]:px-1.5 [&_[data-selected]:not([data-alone])]:rounded [&_[data-selected]:not([data-alone])]:bg-state-active",
} as const;

/**
 * C's type scale: the goal, a numbered ask, a section's heading, the body, a label. A heading is at least as large,
 * as bold and as bright as the body text it heads; a label over a title (the goal's) stays smaller than the title.
 * Numbers and code are mono with even digits.
 */
export const type = {
  goal: "text-[17px] leading-6 font-semibold max-md:text-[20px] max-md:leading-[26px]",
  ask: "text-sm leading-5 font-semibold max-md:text-[17px] max-md:leading-[22px]",
  /** A Section's label: one step over the body, in its ink, so the eye finds the parts of a pane. */
  section: "text-[13px] leading-[18px] font-semibold max-md:text-[15px] max-md:leading-5",
  body: "text-xs leading-[18px] max-md:text-sm max-md:leading-5",
  /**
   * A field's text: the body under a mouse, 16 px under a finger at any width (a phone held either way), the size
   * under which the iPhone zooms in on focus.
   */
  field: "text-xs leading-[18px] max-md:text-sm max-md:leading-5 pointer-coarse:text-[16px] pointer-coarse:leading-6",
  label: "text-[11px] leading-4 font-medium max-md:text-xs max-md:leading-4",
  code: "font-mono text-[11px] leading-4 max-md:text-xs",
  mono: "font-mono tabular-nums",
  /** A page's one sentence of state, over its tiles: a step over the body, so it reads first. */
  lead: "text-[15px] leading-[22px] max-md:text-[17px] max-md:leading-6",
  /** A tile's figure: the one number it is about, read at a glance. */
  figure: "font-mono text-[32px] leading-8 font-semibold tabular-nums",
} as const;

/**
 * The scale of the redesigned screens (the task list, the task page and every sheet), read from the mockup the user
 * approved: the quiet line, the question, a part's heading, the body, what stands beside it, and the small line of a row.
 */
export const sheetType = {
  quiet: "text-[12px] leading-[16px] max-md:text-[13px] max-md:leading-[18px]",
  question: "text-[20px] leading-[28px] font-semibold tracking-[-0.012em] max-md:text-[22px]",
  part: "text-[14px] leading-[20px] font-semibold max-md:text-[16px] max-md:leading-[22px]",
  body: "text-[14px] leading-[20px] max-md:text-[16px] max-md:leading-[22px]",
  why: "text-[14px] leading-[20px] max-md:text-[15px] max-md:leading-[21px]",
  /** A quiet line that is a press: a fold, a link among them, one of several views. */
  fold: "text-[13px] leading-[18px] max-md:text-[15px] max-md:leading-[21px]",
  aside: "text-[13px] leading-[18px] max-md:text-[14px] max-md:leading-[20px]",
  small: "text-[12px] leading-[16px] max-md:text-[14px] max-md:leading-[19px]",
} as const;

/**
 * The three inks of the redesigned screens, from bb's foreground: full, quiet and faint. The first two are held far
 * enough from the ground to read at 4.5:1 in every theme, as some themes' muted ink is not; a theme whose ink holds no colour keeps none (min). The faint one is for marks only.
 */
export const sheetInk = {
  1: "text-[oklch(from_var(--foreground)_0.34_min(c,0.11)_h)] dark:text-foreground",
  2: "text-[oklch(from_var(--foreground)_0.43_min(c,0.05)_h)] dark:text-[oklch(from_var(--foreground)_0.685_min(c,0.052)_h)]",
  3: "text-[oklch(from_var(--foreground)_0.62_min(c,0.04)_h)] dark:text-[oklch(from_var(--foreground)_0.5_min(c,0.045)_h)]",
} as const;

/** A line drawn in the ground's own colour, over a filled mark. */
export const fillInk = { ground: "stroke-background" } as const;

/** The grounds and edges of the redesigned screens: the sheet, raised off the page, a row under the pointer, the row chosen. */
export const frame = {
  sheet: "bg-[oklch(from_var(--background)_0.962_0.006_h)] dark:bg-background md:dark:bg-[linear-gradient(var(--surface-raised),var(--surface-raised))] max-md:bg-background",
  /** The ground of a menu over a phone's page: raised off it, and opaque. */
  menu: "border-t border-border bg-background bg-[linear-gradient(var(--surface-raised),var(--surface-raised))]",
  /** The sheet's ground on a phone, for what stands around it there. */
  phone: "max-md:bg-background",
  /**
   * A pane that scrolls around a sheet: the sheet is never taller than the pane, so its presses stand in view and its
   * own body scrolls (2rem is space.pane, above and below). On a phone it is the screen: from edge to edge, with none of
   * the pane's padding, and an ask's fills the pane, so its presses stand at the foot. A sheet inside a fold stays as tall as its text.
   */
  around: "[container-type:size] [&_[data-sheet]]:max-h-[calc(100cqh-2rem)] max-md:bg-background max-md:[&_[data-sheet]]:-mx-3 max-md:[&_[data-sheet]]:max-h-[100cqh] max-md:has-[[data-sheet]]:py-0 max-md:[&_[data-sheet=asks]:not([data-fold-body]_*)]:h-[100cqh]",
  /**
   * The box of an open fold, by how deep it stands: set off the sheet's ground, then off its own parent's. Each is
   * opaque, as an open fold's title stays over the content that scrolls under it.
   */
  open: [
    "bg-[oklch(from_var(--background)_0.962_0.006_h)] md:bg-background dark:bg-background max-md:dark:bg-[linear-gradient(var(--surface-raised),var(--surface-raised))]",
    "bg-background md:bg-[oklch(from_var(--background)_0.962_0.006_h)] md:dark:bg-background md:dark:bg-[linear-gradient(var(--surface-raised),var(--surface-raised))] max-md:dark:bg-background",
  ],
  hover: "hover:bg-[color-mix(in_oklab,var(--foreground)_7%,transparent)] dark:hover:bg-[color-mix(in_oklab,var(--foreground)_5%,transparent)]",
  chosen: "bg-[color-mix(in_oklab,var(--foreground)_13%,transparent)] dark:bg-[color-mix(in_oklab,var(--foreground)_9%,transparent)]",
  /** How the redesigned screens draw their letters: thin, as the mockup does. */
  letters: "antialiased",
  /** The hairline under bb's bar on a phone. */
  phoneTop: "max-md:border-t max-md:border-border",
  /** The edge of a field, a press at rest and a box, a step over the hairline between rows. */
  edge: "border-border dark:border-input",
  link: "cursor-pointer underline decoration-border underline-offset-[3px] hover:text-foreground dark:decoration-input",
} as const;

/** The corners of the redesigned screens: a row, a press or a field, the sheet. */
export const corner = { row: "rounded-lg", press: "rounded-[10px] max-md:rounded-xl", sheet: "rounded-xl max-md:rounded-none" } as const;

/** Radius 4 for every box and control; full for a dot; 16 for a chat message's bubble, as chat apps round it. */
export const radius = { box: "rounded", dot: "rounded-full", bubble: "rounded-2xl" } as const;

/**
 * A chat message's bubble: the user's own on the foreground, as a primary press; a colleague's raised off the pane; a
 * quiet one, context around the messages that matter, on a box's ground in the dim ink.
 */
export const bubble = { mine: "bg-foreground text-background", theirs: `${surface.raised} ${ink[1]}`, quiet: `${surface.box} ${ink[3]}` } as const;

/**
 * The 4 px grid: more space between groups than inside one (a group's items gap[1] or gap[2], its groups gap[4]).
 * The roles name a ground or a bar a pane repeats; every other gap, padding and margin takes a grid step, keyed by
 * its Tailwind step (1 is 4 px). A step a pane needs
 * and the scale lacks is added here, on the grid. Tailwind reads class names from the source text, so each is
 * written out whole.
 */
export const space = {
  pane: "px-4 py-4 max-md:px-3",
  /** A page's ground (Reviews, Decisions): wider at a desk, the pane's 12 px under a finger. */
  page: "px-6 py-6 max-md:px-3",
  /** A bar across the pane, or a list under one: the pane's sides, a short height. */
  bar: "px-4 py-2 max-md:px-3",
  row: "px-3 py-2",
  gap: { 1: "gap-1", 2: "gap-2", 3: "gap-3", 4: "gap-4", 5: "gap-5", 6: "gap-6", 8: "gap-8" },
  gapX: { 2: "gap-x-2", 5: "gap-x-5" },
  gapY: { 1: "gap-y-1" },
  px: { 1: "px-1", 2: "px-2", 3: "px-3", 4: "px-4" },
  py: { 1: "py-1", 2: "py-2", 3: "py-3", 4: "py-4", 6: "py-6" },
  pt: { 2: "pt-2", 3: "pt-3" },
  pb: { 3: "pb-3", "4": "pb-4" },
  pl: { 3: "pl-3", 4: "pl-4", 5: "pl-5", 6: "pl-6", "7": "pl-7", "11": "pl-11" },
  m: { 2: "m-2", 4: "m-4", 6: "m-6" },
  mt: { 1: "mt-1" },
  /** A top margin under a finger only, where a row's 44 px control lowers the line a mark beside it sits on. */
  mtFinger: { 4: "max-md:mt-4", 5: "max-md:mt-5" },
  mb: { 1: "mb-1", "2": "mb-2", 4: "mb-4" },
  ml: { 2: "ml-2", 4: "ml-4", "8": "ml-8" },
  mr: { 2: "mr-2" },
} as const;

/** A control's height: 26 px at a desk, 44 px under a finger. */
export const control = {
  height: "h-[26px] max-md:h-11",
  minHeight: "min-h-[26px] max-md:min-h-11",
  /** A press's padding above and below its label: with a 1 px line, one line of the ask's text is a control's height, 26 px at a desk and 44 px under a finger; a label that wraps grows the press. */
  pad: "py-[2px] max-md:py-[10px]",
  focus: "outline-none focus-visible:ring-1 focus-visible:ring-ring",
  /** The padding that makes a line of text 44 px tall under a finger, as a link is: its padding grows, not its text. */
  fingerPad: "max-md:py-[14px]",
  /** An icon button set in a line of 16 px glyphs pulls back by its own padding, so its glyph sits in the line: (26 - 16) / 2 at a desk, (44 - 16) / 2 under a finger. */
  iconPull: "-m-[5px] max-md:-m-[14px]",
  /** A link set in a line of text pulls back by its finger padding, so it keeps its 44 px hit and the line keeps its own height. */
  fingerPull: "max-md:-my-[14px]",
} as const;
