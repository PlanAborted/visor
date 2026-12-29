# What bb's plugin kit lets visor draw and do

Read on 23 December 2026: the plugin kit's own references and types (`@get-bb/plugin-sdk` 0.6.245, bb 0.52.0) and visor's code.
Read again on 29 December 2026 in the source of bb 0.52.1 (`@get-bb/plugin-sdk` 0.6.343): every name below is still there, and the new parts that visor could use are named. Fact unless the line says ours.

## What it means for visor

1. **The redesign needs nothing new from bb.** Each part is a plugin page, the sidebar's list, or the plugin's own server: visor uses all three today.
2. **A notification can open the ask itself with no change in bb.** It opens a thread, and visor already sends a task's thread on to its page. Which view that page opens on is
   visor's own choice.
3. **Two wishes need bb**: an answer inside a notification, and a notification that names one ask among several of the same task. We asked for neither: research says no yes inside a
   notification (`phone.md`).
4. **Most of what visor stands on is named experimental.** The sidebar's list, the rail, the title bar's content, the tabs and the overlays can change in any release. So the
   redesign moves work out of these parts and into the page, which is stable. No idea below adds a new experimental part.
5. **The colours must stay bb's theme variables.** The build refuses fixed colours, and the person's theme sets them. A design that needs a colour of its own is not buildable.

## What a plugin can draw

| Part of bb | The kit's name | What visor may do there | visor uses it |
|---|---|---|---|
| A whole page | `navPanel` | All of the page's body, its address (`subPath`), its search, its history | Overview, Reviews, Messages, Decisions, Task |
| The title bar of a page | `headerContent`, `experimental_headerTitle`, `experimental_usePageTitle` | Controls at the right, and the title itself as a component | The three switches, and the title as text |
| The rail's mark on a page | `experimental_useBadge` | One count, or a dot, in three tones that bb colours | Reviews, Messages |
| The sidebar's list | `experimental_threadList` | Every row and group. Not the navigation nor the footer | Yes |
| The sidebar on one page only | `experimental_sidebar` | A list of the page's own in place of the threads | No |
| The rail | `experimental_sidebarNavigation` | Its rows | Yes, to leave out New thread |
| The side panel | `experimental_tab`, `experimental_useAppPanel` | Tabs of its own, opened and shut from the page. Since bb 0.52.1 an open tab can change its title, status and icon (`usePresentation`), act when it is closed (`onClose`), and stand in every side panel bb shows (`context: { kind: "panel" }`) | Yes, none of the three new parts |
| A line in the chat | `messageDirective` | A component in place of a line the agent writes | The task's line, the chief's line |
| A tool call's row in the chat | `experimental_timelineRenderer` with `ownsTool` (bb 0.52.1) | What a press on the row unfolds, for visor's own tools only and whichever agent runs the thread (`callId` names the call). The line above it stays bb's, and so does the whole row in bb's phone app | No |
| The chat itself | `ThreadChat` | bb's whole chat inside the page: full, compact, or the text alone | Yes, in the task page |
| The box to write | `composer.customize`, `experimental_registerCommand` | A press and a command in bb's box | Show, /show |
| Over the app | `experimental_appOverlay` | A dialog, or work with no view | The date to defer to, the start on the Overview |
| A menu or a press on a thread | `experimental_threadAction` | A row in its menu, a press in its header | Defer, Hold, the three priorities, the switches |
| Tools that differ per thread | `experimental_registerToolSource` (bb 0.52.1) | A list of tools worked out for each thread as its session starts, beside `registerTool`, which gives the same tools to all | No |
| A notification | `notifications.send` | Title (80 letters), body (180), the thread it opens | Yes |

A page is drawn at any width and told when it is on a phone. Dialogs become a sheet from the bottom there by themselves. Live reads refresh when the server says a record
changed, and a write can show its result before the server answers, then take it back if it fails.

## What a plugin can not do

- Put a press inside a notification, or have it open anything but a thread.
- Draw in bb's own bars beyond the places above: the rail's width, the side panel's frame, the strip of tabs, the phone's sheet for the sidebar.
- Name its tools in the chat of a Claude thread. A tool's `presentation` gives a label, and bb's Claude provider drops it on the way
  (`plugins/provider-claude-code/src/session-params.ts#buildInternalSessionParams`, the same in 0.52.0 and 0.52.1), so the row's header says the tool's raw name.
- Close an open menu on Back: bb's menus add no step to the page's history.
- Set a colour or a font of its own.
- Know that a person looked away. It knows which page is open, and when a thread was last read (`lastReadAt`).
- Run while bb is shut: notifications come from bb's server on the laptop.

## The ideas of the redesign, one by one

| Idea | What it stands on | New in the plugin's server | Verdict |
|---|---|---|---|
| A task's page opens on what waits | The page picks its view (`app/TaskPage.tsx`, kept view in the browser's storage) | Nothing: the asks are read already (`read/asks.ts`) | Ready |
| One sheet for every ask, on every page | The page's body | One reading that gives any ask in the sheet's nine slots (`asks-and-cards.md`) | Ready |
| The bar at the foot, with what follows the press | The page's body. The kit's optimistic write shows the result at once | One sentence per kind of ask, made by the plugin from the plan and the target | Ready |
| The next ask named in the bar | The page's history (`toPluginPanel`) | One order of asks for every surface | Ready |
| Take back after a press | The page's body | Some acts have one today (a decision of the chief, a question). An approval and an acceptance need one, until the next step has begun | To build |
| The rows of the sidebar | `experimental_threadList` | The words of each state, and since when | Ready |
| "Since you left" on the Overview | The moment of the last visit, kept in the browser or in the plugin's store | What ended, stopped or was decided since a time | To build, small |
| "Usually under 2 h" on a wait | The plugin's record of ended waits | A count per kind, from 10 ended waits up | To build, small |
| "Let the chief take these?" after an answer | The plugin's record of decisions | A choice per kind, read by the chief's rules (`read/asks.ts#automaticTakes`) | To build, middle |
| What the session expected, after the answer | Stored with the decision today | Nothing | Ready |
| "GitHub, Slack and 14 tasks read 10 s ago" | The plugin's own reads | The time of the last good read of each | To build, small |
| "Go on" pressed by the plugin, not by the person | The server | A rule for a session that rests with work left, and a stop after two rests on one step | To build, middle: it changes the state machine |
| A card of bb's own on the one sheet (a question, an access that a session asks for) | `threads.interactions.get`, `list` and `resolve`: the question, its options and their words are readable, and the answer can be given (read in the kit's types, 23 December 2026) | The card as one more kind of ask in `read/asks.ts`. Today visor only knows that a card waits (`domains/tasks/notify.ts`) | To build, small |
| The question as a notification's title | `notifications.send`, 80 letters | The question cut at a word | Ready |
| The switches in the title bar | `headerContent` | Nothing | As today |
| Reviews, Messages and Decisions in the same frame | Three pages of the plugin | Nothing | Ready |

## Not checked

- Nothing was built to prove a line of the last table. "Ready" means that the kit's reference names what it needs and visor already uses that part.
- How a phone's own notification sheet cuts a title. The kit says 80 letters, a lock screen shows about 40.
- Whether bb will rename its experimental parts, and when.
