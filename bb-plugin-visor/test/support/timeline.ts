// A finished turn as bb's timeline gives it: one row that folds what the turn did and each message an agent sent into
// it, and leaves them out unless the reader asks for nested rows.

type Page = { rows: unknown[] };

export const finishedTurn = (children: readonly object[], createdAt = 0) => ({ kind: "turn", createdAt, children });

const isTurn = (row: unknown): row is { kind: "turn" } => (row as { kind?: string }).kind === "turn";

/** bb's threads.timeline over a test's own: a turn's children come only when asked for. */
export const folding =
  <Args extends object, Given extends Page>(timeline: (args: Args) => Promise<Given>) =>
  async (args: Args & { includeNestedRows?: boolean }): Promise<Given> => {
    const page = await timeline(args);
    return args.includeNestedRows ? page : { ...page, rows: page.rows.map((row) => (isTurn(row) ? { ...row, children: null } : row)) };
  };
