// The text of a failure, for a pane: no React here, so the window's cache (app/cache.ts) reads it under node too.

export const reasonOf = (cause: unknown): string => (cause instanceof Error ? cause.message : String(cause));
