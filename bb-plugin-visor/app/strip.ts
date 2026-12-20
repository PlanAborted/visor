// bb's tab strip above the right panel, as the plugin's own styles reach it: bb gives a plugin's tab no colour or
// badge of its own, so a style keyed on bb's markup does.
import { youColor } from "./ui/tokens.js";

/** bb's strip of the right panel's tab buttons, on the desk and on the phone. */
export const TAB_STRIP = '[role="toolbar"][aria-label="Right panel views"]';

/** bb labels a fixed tab's button "Show <title> panel", and gives it no other stable mark: the task's list is titled Task. */
const LIST_TAB_LABEL = "Show task panel";

/** The rule that draws the icon of the list's tab in the user's colour while something waits on them: the icon is the button's first span. Empty when nothing waits. */
export function waitingTabCss(waits: boolean): string {
  if (!waits) return "";
  return `${TAB_STRIP} [data-tab-pill] > button[aria-label="${LIST_TAB_LABEL}"] > span:first-child {\n  color: ${youColor} !important;\n}`;
}
