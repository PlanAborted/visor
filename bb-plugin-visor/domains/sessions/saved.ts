// A task saved for later: bb holds its ask as a message with a send date, so its session has run no turn and bb has
// made no worktree. The task stands deferred until the user's word takes it up.

const DAY_MS = 24 * 60 * 60_000;
/**
 * How far ahead bb is told to send a saved task's ask. bb 0.52 arms one timer for that date, and a timer past 2^31 - 1 ms
 * (24.8 days) fires at once and is armed again for ever, so the date stays nearer than that and moves ahead.
 */
const SAVE_AHEAD_DAYS = 21;
export const SAVE_AHEAD_MS = SAVE_AHEAD_DAYS * DAY_MS;
