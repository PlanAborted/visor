// Where bb opens: on the Overview at a fresh start, once per window. A thread's or a project's link, any page of bb
// (settings, a plugin's panel), and Home pressed later keep bb's own place.

export interface StartPlace {
  /** The address's path: bb's start screen is the root alone. */
  path: string;
  threadId: string | null;
  projectId: string | null;
  /** A plugin's panel the route shows, any plugin's. */
  panel: boolean;
  /** This window already sent the user to the Overview once: Home pressed later shows bb's start screen. */
  went: boolean;
}

export function opensOverview(place: StartPlace): boolean {
  return !place.went && place.path === "/" && place.threadId === null && place.projectId === null && !place.panel;
}
