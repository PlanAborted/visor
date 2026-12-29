// The bell's state in this window: whether bb notifies the user at all, as the last look or press left it. Every place
// that draws the bell reads it here, so a press in one shows in all.

export interface Bell {
  /** Null until a look or a press said it. */
  get: () => boolean | null;
  subscribe: (listener: () => void) => () => void;
  /** Reads it, as bb's settings or another device may switch it too. One that a press overtook holds the state from before it. */
  look: (read: () => Promise<boolean>) => Promise<void>;
  /** Shows `on` at once, then what bb answers. A refused press shows what bb last said. A later press stands over how this one ends. */
  turn: (on: boolean, set: () => Promise<boolean>) => { ends: Promise<void>; takeBack: () => void };
}

export function createBell(): Bell {
  let on: boolean | null = null;
  /** What bb last said, or what stood before the first press. */
  let said: boolean | null = null;
  /** How many presses began or ended. */
  let turns = 0;
  const listeners = new Set<() => void>();
  const say = (next: boolean) => {
    on = next;
    for (const listener of listeners) listener();
  };
  const press = (next: boolean): number => {
    say(next);
    return (turns += 1);
  };
  return {
    get: () => on,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    async look(read) {
      const at = turns;
      const next = await read();
      if (at === turns) say((said = next));
    },
    turn(next, set) {
      const stood = (said ??= !next);
      const mine = press(next);
      const end = () => {
        if (mine === turns) press(said ?? stood);
      };
      const answered = (now: boolean) => {
        said = now;
        end();
      };
      return { ends: set().then(answered), takeBack: end };
    },
  };
}
