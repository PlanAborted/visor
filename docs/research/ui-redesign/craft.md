# Craft: what makes a developer tool feel fine

Asked: concrete rules, each with its reason, on restraint, one accent, alignment, speed, motion, empty states and defaults; the signs of a generic AI-made interface and what to put in their place; new components that earned their place; what a press does in its first 300 ms.
Read on 22 and 23 December 2026. The findings link 55 pages and papers. Makers' posts and guideline pages were read whole or nearly so, papers in part (abstract, results, discussion). 6 findings rest in part on a summary and say "Summary only".
Checked again on 23 December, against copies saved on 22 December and not the live pages: the numbers of F10, F11, F14, F24, F27, F31, F37 and F39. They hold, but the number of people in the first experiment of F27 could not be confirmed. The other findings were read once.

## What it means for visor

Most of this field is opinion: makers who explain their own choices. Measures back five points: the first 100 ms of a press, what the edge of the eye misses, the cost of half a second, things that change place, and how few people find a hidden feature. Numbers marked (ours) are proposals with no source.

1. **One colour means "yours", and it fills one press per view.** The accent fills the press this moment asks for, and marks the row that waits on the person. Red means "failed". No other hue has a meaning: working, done and waiting on others stay neutral, each with its word. When nothing waits, no accent is on the screen. That is how a colour pops: it stands alone. (rests on F6, F7, F5, F12; medium)
2. **Three inks, and the left list steps back.** First ink: the question, the task title, the row that waits. Second: the state and its reason. Third: times, tier, priority, navigation. When a view is open on the right, the list drops to the third ink, save the open row and the row that waits. Only the question of a decision is one size larger. The third ink must still read easily: medium-grey text on dark is itself a listed sign. (rests on F1, F11, F13; medium)
3. **A press answers in four steps, always in the same place.** (rests on F24, F25, F28, F29, F30; strong for the first line, medium for the others)

   | When | What the place of the press shows |
   | --- | --- |
   | 0 to 100 ms, aim for 50 (ours) | The pressed state, drawn by the screen before any call. The label stays. A second press does nothing. |
   | After 300 ms with no answer | A small turning mark inside the press, and the act in progress: "Merging…". Once shown, it stays at least 300 ms. |
   | After 5 s | The mark stops. The place becomes a line with its start time: "Landing since 14:02". The person can leave. |
   | The answer | The result and the way back, and they stay: "Merged 14:03". A failure says why and offers the next act. No message floats in. |

4. **Two kinds of press.** With a way back (agree, defer, hold, take back): the screen changes at once, and corrects itself if the server refuses. One-way (merge, send, run on a real system): never shown as done before the system says so. Its label names the act and the target ("Merge into main"), and its consequence stands right above it, because people press a prominent button without reading. (rests on F25, F6, F31; medium)
5. **One fixed bar per task page holds the presses.** At the bottom of the view, one height on every screen, solid. Left: what just happened, with its way back. Right: the filled press of the moment, and at most one quiet press beside it. After a decision, the next one is offered there by name ("Next: a question on the plan") and opens on a press. It never slides in under the finger. (rests on F15, F38, F36, F31; medium)
6. **Reading is instant.** A row, a step, a proof or a diff opens in under 100 ms, from data fetched before the press. Frame, title and names show first, and only the part that waits says so. No grey blocks that shimmer. Half a second of added delay made people look at less, and this user must look at proof. (rests on F32, F24, F34; strong that delay costs, medium for the number)
7. **Nothing moves by itself; a sign of life is a sentence with an age.** No pulse, shimmer or turning mark on a working row: it reads "wrote 3 files, 40 s ago", then "quiet for 12 min" (ours) once a step takes longer than usual. No motion on a change of row, a key, a count or the next decision. What may move: a pressed state (up to 160 ms), the phone's change of view (up to 250 ms, cut short by a new press), and a new ask that enters its own slot once. All of it goes when the system asks for less motion. (rests on F26, F27, F28, F33; strong against endless motion, medium for the rest)
8. **Nothing changes place under the eye.** One order, said in one sentence: what needs you first, then the longest wait. A row moves only when its state changes, and never while a finger or pointer is on the list. A new ask lands in a slot kept for it at the top and pushes no row. Three vertical edges on every screen: icon, label, time at the right. A sub-row shifts the first two by one fixed step. (rests on F37, F38, F4; strong for fixed places, medium for the edges)
9. **One box, space before lines, words before badges.** The only surface lighter than the ground holds the decision. No box in a box. The gap between groups is three times the gap inside one: 24 and 8 px (ours). A line only where two kinds of things meet. No side stripe, gradient, glow, glass, icon tile, uppercase label or big number tile. A badge only for an exception: Failed, Held, Not checked. Tier and priority are plain words. (rests on F2, F9, F11, F13; medium)
10. **What the chief decided has a name, not a lighter grey.** One small neutral mark, the words "Chief decided", the reason in one line, and "Take back", all readable with no hover. (rests on F16, F17, F23; medium)
11. **"Nothing needs you" shows its proof.** Two lines under 14 words each, no picture: "Nothing needs you." then what was looked at and when: "5 tasks work, checked 10 s ago." A part that could not load says so, and never looks empty. Decide what to draw in this order: loading, failed, empty, content. (rests on F35; medium)
12. **A new component takes the place of two old ones, and a default takes the place of a setting.** New shapes only for data no other tool has: what was proven, what was not, who decided. All the rest is a plain list, page or press. Nothing essential sits behind a hover. No setting for looks or layout. (rests on F14, F15, F19, F20, F39, F40; medium)

**Where the sources pull apart**
- When a wait shows: 150 to 300 ms (Vercel), 200 to 300 ms (Stripe), 1 s (GitHub). Taken: 300 ms.
- When a wait stops being a wait: 10 s for attention (F25, F30), 5 s for a mark that moves (F28). Taken: 5 s, so one limit serves both.
- Presses at the top (Stripe) or at the bottom (Raycast). Both say one fixed place, always visible. Taken: the bottom, where a decision has been read and a thumb reaches (our reason, no source).
- The next item at once (Superhuman, F36) or a pace that makes people hasty (F31). Taken: name the next one, open it on a press.
- Machine text made loud (iA, F16) or kept in the tool's own language (Linear, F17). iA's reader must rework the text, visor's user must not. Taken: Linear's way, with one named mark.

### The checklist: hold each screen against these 12 lines

1. **Accent.** At most one filled press. If nothing waits on the person, no accent at all.
2. **Squint.** Blur the screen: what waits shows first. When nothing waits, what Claude does now shows first.
3. **Colour.** Two meanings only, "yours" and "failed", and each is also said in a word.
4. **Ink.** Three inks. The list is quieter than the view beside it.
5. **Edges.** Icons, labels and times stand on the same three vertical lines as on every other screen.
6. **Boxes.** One lighter surface at most, around the decision. No box in a box, stripe, gradient, glow or glass.
7. **Gaps.** Space separates groups, three times the gap inside one. A line only where two kinds of things meet.
8. **Badges.** None on a normal day. Only Failed, Held or Not checked.
9. **Press.** Answers in 100 ms, keeps its label, shows a wait after 300 ms, then holds the result and the way back in the same place.
10. **Motion.** Nothing loops, and nothing moves on a change of row. A working row says its last act and its age.
11. **States.** The empty, the failed, the late and the longest text are drawn. Empty says what was checked and when.
12. **Reason.** Each element takes a decision off the person, makes one faster or proves something. Nothing essential hides behind a hover, and no choice is asked that a default can take.

## Findings

### 1. Restraint, weight, one accent, alignment

**F1. An element that only orients the person must be dimmer than the element they work in.**
- Source: [A calmer interface for a product in motion](https://linear.app/now/behind-the-latest-design-refresh), Linear, 2026-03-12.
- Exact words: "In a product as information-dense as Linear, not every element of the interface should carry equal visual
  weight. While the parts central to the user's task should stay in focus, ones that support orientation and navigation
  should recede." And: "The navigation sidebar used to appear bright enough that it remained visually prominent even after a
  user had reached their destination. In the updated interface, it's a few notches dimmer."
- Read 2026-12-22. Opinion of the makers, with the reason. No measure is given.
- Limits: a tool for human teams, a sidebar of navigation. The post does not claim faster work.
- For this UI: the task page's left list dims once a view is open on the right; only the row that waits on the person keeps
  full ink. Link: strong (same shape: a list on the left, one view on the right).

**F2. Lines multiply on their own, one good reason at a time; a yearly prune removes them.**
- Source: the same post, 2026-03-12.
- Exact words: "While these dividing lines are intended to help users orient themselves, they had quietly proliferated across
  the platform, sometimes appearing without clear reason. By rounding out their edges and softening the contrast, the polished
  interface gives users structure on the page without cluttering their view." The principle's title: "Structure should be felt
  not seen".
- Also: "The refresh reduces icon usage, scales their sizes down, and removes unnecessary visual treatments like colored team
  icon backgrounds."
- Read 2026-12-22. Opinion of the makers.
- For this UI: group by space first; a line only between two things of a different kind; no coloured tile behind an icon.

**F3. Software gets crowded one useful feature at a time.**
- Source: the same post, 2026-03-12.
- Exact words: "More often, it contorts out of shape one useful feature at a time: a new control here, another state there, an
  exception for one workflow followed by yet another. Even when each decision makes sense in isolation, over time, the product
  begins to feel crowded, inconsistent, and hard to use."
- Read 2026-12-22. Opinion, from the makers' own history (a redesign in 2024, again in 2026).
- For this UI: the "today" screens got there the same way. The test for an element is what it takes off the whole screen, not
  whether it is useful alone.

**F4. Alignment is felt after minutes, not seen.**
- Source: [How we redesigned the Linear UI (part II)](https://linear.app/now/how-we-redesigned-the-linear-ui), Linear, 2024-03-28.
- Exact words: "I also spent time aligning labels, icons, and buttons, both vertically and horizontally in the sidebar and
  tabs. [...] This part of the redesign isn't something you'll immediately see but rather something that you'll feel after a
  few minutes of using the app."
- Read 2026-12-22. Opinion of the designer who did it.
- For this UI: one left edge for every icon, one for every label, one right edge for every time, on every screen and at every
  indent level.

**F5. A theme comes from three numbers (base, accent, contrast), not from a hand-picked set.**
- Source: the same post, 2024-03-28.
- Exact words: "So, instead of having to define 98 specific variables for each theme, we defined three: base color, accent
  color, and contrast." And on neutrality: "limiting how much chrome (blue in our case) was used in the calculations applied
  to our color system. The contrast of the content has also been improved by making our text and neutral icons darker in light
  mode and lighter in dark mode."
- Read 2026-12-22. Practice documented by its makers.
- Limits: visor draws inside bb's theme, so the base is bb's. What carries over is ONE accent and neutral chrome.

**F6. One or two prominent presses per view, and one meaning per colour.**
- Sources: [Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons) and [Color](https://developer.apple.com/design/human-interface-guidelines/color), Apple Human Interface Guidelines, living pages, copyright 2026.
- Exact words: "Keep the number of prominent buttons to one or two per view. Presenting too many prominent buttons increases cognitive load". "Because of its visual prominence, people sometimes choose a primary button without reading it first." "Avoid using the same color to mean different things." "Refrain from adding color to the background of multiple controls."
- Read 2026-12-23 in part (saved copies). Platform standard, no study cited.
- Limits: written for every kind of app.
- For this UI: rules 1 and 4.

**F7. The more colours and contrasts a screen holds, the harder it is for a new item to be noticed.**
- Sources: [Feature Congestion](https://people.csail.mit.edu/yzli/clutter.htm), Rosenholtz, Li, Mansfield, Jin, CHI 2005; [Measuring visual clutter](https://pubmed.ncbi.nlm.nih.gov/18217832/), Rosenholtz and others, Journal of Vision, 2007.
- Rests on: the 2005 measure uses "two features: color and luminance contrast" and agreed with how people ranked maps by clutter. The 2007 abstract: "the more cluttered a display or scene is, the more difficult it would be to add a new item that would reliably draw attention".
- 2005: abstract read 2026-12-22. 2007: Summary only (the page refused to open). Evidence: rankings of maps.
- Limits: maps, not lists of text.
- For this UI: the reason behind one accent. Each extra hue hides the next ask a little.

**F8. Who builds a screen does not see its small faults.**
- Source: [Quality Wednesdays](https://linear.app/now/quality-wednesdays), Tuomas Artman, Linear, 2025-08-13.
- Exact words: "It's hard to perceive subtle problems with a UI you yourself have built." The team did not see that one of three buttons "darkened instantly when the mouse moved away, rather than fading out over 150 milliseconds". "Over the last two years we've completed more than 1,000 small acts of polish".
- Read whole 2026-12-23 (saved copy). Opinion, with the maker's own count.
- For this UI: a reader who did not draw the mockups holds them against the checklist. One kind of press reacts the same way everywhere.

**F9. In a dense work tool, an effect that lowers legibility goes, even when it is in fashion.**
- Source: [A Linear spin on Liquid Glass](https://linear.app/now/linear-liquid-glass), Robb Böhnke, Linear, 2025-10-21.
- Exact words: "refraction can make dense professional interfaces harder to read". Their model is Apple's older style for work tools, "where clarity and control are more important than visual flourish".
- Read whole 2026-12-23 (saved copy). Opinion of the maker.
- For this UI: a solid bar, and no blur over text.

**F10. Good looks help people work a little better, on average.**
- Sources: [Visual Aesthetics and Performance: A First Meta-Analysis](https://dl.gi.de/items/62d21781-de5f-4159-95f4-5410f80438df/full), Thielsch, Scharfen, Masoudi, Reuter, 2019; [release](https://www.uni-wuppertal.de/en/news/detail/aesthetik-als-leistungsbooster-neue-metaanalyse-zeigt-schoenes-design-kann-mehr-als-nur-gut-aussehen/) on Schlamann, Nestler, Thielsch, 2026.
- Numbers: 2019: 25 studies, 3,025 people, g = 0.12 (95% interval 0.03 to 0.21). 2026: 31 studies, 18,794 people, "a small to medium positive effect", and "no evidence that attractive design fundamentally impairs performance".
- 2019: results read 2026-12-23. 2026: Summary only. Meta-analyses.
- Limits: studies differ a lot, and the 2019 authors suspect some publication bias.
- For this UI: taste is worth the work. It does not repair a wrong order or unclear words.

### 2. The signs of a generic AI-made interface, and what to put in their place

**F11. Most of the "AI look" can be listed and counted, and the coloured left edge is on the list.**
- Source: [Scoring Show HN submissions for AI design patterns](https://www.adriankrebs.ch/blog/design-slop/), Adrian Krebs, 2026-04-20.
- Result: 1,590 landing pages from Show HN were opened in a headless browser and checked by fixed CSS and DOM rules for 16
  patterns. "High (4+ patterns): 22% (347 sites)", "Medium (2-3 patterns): 32% (508 sites)", "Low (0-1 patterns): 46% (735
  sites)".
- The list, in the author's words, came from designers he asked: "colored left borders are almost as reliable a sign of
  AI-generated design as em-dashes for text"; "Colored borders on cards, on the top or left edge"; "Perma dark mode with
  medium-grey body text and all-caps section labels"; "Barely passing body-text contrast in dark themes"; "Gradient
  everything"; "Large colored glows and colored box-shadows"; "Identical feature cards, each with an icon on top"; "Numbered
  '1, 2, 3' step sequences"; "Stat banner rows"; "All-caps headings and section labels"; "Glassmorphism"; "shadcn/ui".
- Read 2026-12-22. Evidence, weak: a count with public rules, "false positives [...] maybe 5-10%" by the author's own check.
  The list itself is the opinion of a few designers.
- Limits: landing pages, not tools. No page was proven to be AI-made: it counts a look, not its origin.
- For this UI: a check list for the mockups. Two items bite a DARK tool: medium-grey body text that barely passes contrast,
  and all-caps section labels.

**F12. The cause is defaults, not bad taste: a model picks the most common safe choice when nobody chose.**
- Source: [Improving frontend design through Skills](https://claude.com/blog/improving-frontend-design-through-skills), Anthropic, 2025-11-12.
- Exact words: "Safe design choices [...] those that work universally and offend no one [...] dominate web training data.
  Without direction, Claude samples from this high-probability center." The makers name the result: "Inter fonts, purple
  gradients on white backgrounds, and minimal animations".
- Their remedy: "Dominant colors with sharp accents outperform timid, evenly-distributed palettes"
  ([cookbook](https://platform.claude.com/cookbook/coding-prompting-for-frontend-aesthetics), Anthropic, 2025-10-21 by the search result, no date
  on the page read).
- Read 2026-12-22. The maker's explanation of its own model: documentation, no measure given.
- Limits: written for landing pages. Its advice "creative, distinctive frontends that surprise and delight" is the WRONG advice
  for a tool opened 50 times a day (see F14 and F26): it cures one default with another.
- For this UI: each visible choice needs a reason that comes from visor's own data. A choice with no reason is a default.

**F13. What designers name most often, and what they put in its place.**
- Sources: [Spot the Slop](https://world.hey.com/kostac/spot-the-slop-a-ui-designer-s-guide-to-fixing-ai-defaults-4c448c9c), Kosta Canatselis, 2026-07-23;
  [60+ signs of AI slop in UI design](https://supercharge.design/blog/60-signs-of-ai-slop-in-ui-design), Andrija Prelec, 2026-12-18;
  [Slop](https://impeccable.style/slop), the rule list of the Impeccable checker, undated (page read says "69 AI design tells").
- Read 2026-12-22. Opinion of practitioners. The three lists agree with each other and with F11, but they read each other:
  agreement here is not independent proof.

| The sign | The reason given | In its place |
| --- | --- | --- |
| Coloured stripe on one side of a card | "That damn left-edge coloured line + curve on a panel" ; "Side-tab accent border" ; a colour that marks nothing | Say the state in a word and a mark at the row's start; or nothing |
| Equal weight on everything | "the page goes flat. Nothing leads your eye because everything is shouting at the same volume" | "Make the primary thing bigger, closer, heavier. Let the secondary things recede." |
| Everything visible at all times | "AI slop will have a data entry table nested next to a panel to enter data, next to a panel that exports the data" | Start from the journey: show at each step only what that step needs |
| Cards in cards | "creates unnecessary visual separation and makes the content feel more disconnected" | "Use spacing and typography to group related information"; a card only where it does a job |
| Pills, chips, small coloured dots | "small colored indicators that don't communicate an actual status" | A badge only for a real exception; plain text for the normal state |
| Pulsing status dot | On two lists ("Blinking green dots", "Pulsing status dot") | A sign of life that carries data: the last act and its age (see F28) |
| Small uppercase label over a heading | "Label above a heading" (eyebrow) | The heading alone, in words that say it |
| Glow, glass, gradient on dark | "Neon on dark. Cyberpunk-by-default slop." | One flat ground, depth by one step of lightness |
| Big number tiles | "Hero metric layout" | The number inside the sentence it serves |
| The missing states | "The model doesn't build that screen because it optimises for the demo, and the demo always has data" | Draw the empty, the failed, the very long and the late state first |

### 3. New components: which earned their place, and which did not

**F14. A tool full of loved new ideas lost, because each one cost learning and few people used them.**
- Source: [Letter to Arc members 2025](https://browsercompany.substack.com/p/letter-to-arc-members-2025), Josh Miller, The Browser Company, 2025-05-26.
- Exact words: "for most people, Arc was simply too different, with too many new things to learn, for too little reward." "Only
  5.52% of DAUs use more than one Space regularly. Only 4.17% use Live Folders (including GitHub Live Folders). It's 0.4% for
  one of our favorite features, Calendar Preview on Hover." The lesson they took: "simplicity over novelty [...] hide
  complexity behind familiar interfaces."
- Read 2026-12-22. Evidence: the maker's own usage counts, told by the maker. No method given.
- Limits: a mass-market browser. A tool with ONE user who asked for it has a lower cost of learning, so novelty is allowed;
  the test stays: is it used on a normal day?
- For this UI: a new component must replace something, not add to it. Anything found only by hovering is lost (0.4%).

**F15. A new component earned its place when it brought a hidden key act into view: Raycast's action bar.**
- Source: [A fresh look and feel](https://www.raycast.com/blog/a-fresh-look-and-feel), Raycast, 2022-07-19.
- Exact words: "Pressing Cmd K in Raycast lets you find and take any action in the app. [...] But despite being one of the
  essential features, it's been hidden behind a small button and is easy for new users to miss. To fix this problem, we've
  simplified the user interface and consolidated actions, toasts, and navigation titles in an all-new action bar at the bottom
  of the window." Left: where you are, and what just happened. Right: "actions available in the current context, along with
  their keyboard shortcut".
- Read 2026-12-22. Opinion of the makers; the bar is still there in 2026.
- For this UI: ONE fixed bar per task page: at its left what just happened (with the way back), at its right the press that
  this moment allows. It takes the place of buttons spread over sections and of floating messages.

**F16. Dimming what the machine wrote was too quiet: after two years the makers dropped it.**
- Source: [See What AI Wrote](https://ia.net/topics/see-what-ai-wrote), iA, 2025-11-06.
- Exact words: "We've had AI tracking for two years, but the dimmed grey tone was too quiet. It didn't show what it was or what
  it was for. And it didn't signal the urgency to think for yourself. It could be easily overlooked." Now AI text shows in a
  rainbow of colour, and only plain references "stay dimmed". And: "Use Syntax Highlight when editing. Use Authorship when
  reviewing."
- Read 2026-12-22. Opinion of the makers after two years in the field. No measure.
- Limits: prose writing, where the person must rework the text. visor's user must NOT rework each decision of the chief.
- For this UI: what the chief decided cannot be only "greyer". Grey means "less important", not "somebody else chose this". It
  needs one mark of its own, always the same, with a name. It can stay small, and it is loud only in the view made for
  reviewing (see Ideas, 3).

**F17. Suggestions of a machine use the tool's own language, and one clear line keeps them apart from what people set.**
- Source: [How we built Triage Intelligence](https://linear.app/now/how-we-built-triage-intelligence), Linear, 2025-09-03.
- Exact words: "We wanted it to be visible enough to be useful, without adding extra noise to an already dense screen. The
  suggestions it makes [...] use the same visual language as the rest of Linear [...]. And we're careful not to blur the line
  between issue metadata set by humans or rules and suggestions from Triage Intelligence." "Hovering over a suggestion reveals
  the model's reasoning in plain language along with alternative suggestions when applicable."
- Read 2026-12-22. Opinion of the makers.
- Limits: hover does not exist on a phone, and see F14 for how few people find a hover.
- For this UI: the reason is one line under the decision, readable with no hover, and the full trace is one press away.

**F18. A chat is a weak form for a decision; a structured surface is better.**
- Source: [Design for the AI age](https://linear.app/now/design-for-the-ai-age), Karri Saarinen, Linear, 2025-04-07.
- Exact words: "A chat interface is a very weak and generic form. It's a simple container for conversations back and forth,
  which is a start, but it isn't precise". "By managing inputs and outputs along structured forms, you minimize the cognitive
  load required to successfully engage with the product, and minimize the variance in outcomes from that usage."
- Read 2026-12-22. Opinion, with the reason.
- For this UI: supports idea 2 of the ten (asks come from one closed list, each one shape).

**F19. A new idea that pleased at first sight was taken back because it slowed the people who use the tool all day.**
- Source: [Our approach to designing UI3](https://www.figma.com/blog/our-approach-to-designing-ui3/), Figma, 2024-10-01.
- Exact words: "though the floating panels were exciting for some, they hindered people who spend many hours a day in Figma. We
  heard that they cramped the canvas, especially on smaller screens, and that designs seemed to peek out from behind them in a
  way that was distracting." "The nail in the coffin was learning that they slowed people down." The panels are fixed again.
- Two more returns in the same post. A setting hidden behind an icon "slowed down workflows because it forced users to wait for
  a tooltip above the icon to know what blend mode was set": it shows in line again once it is not the default. A checkbox
  turned into a menu "caused an extra click that slowed down workflows": it is a checkbox again.
- Read 2026-12-22. The makers' account of their own measures ("feature adoption, performance metrics, and user feedback"); the
  numbers are not given.
- Limits: a design canvas, where area is work. For visor the area is reading.
- For this UI: docked, not floating. A value that differs from the normal one is written out in line, never behind an icon.

**F20. People find a design beautiful when it is simple and still looks like its kind.**
- Sources: [Users love simple and familiar designs](https://research.google/blog/users-love-simple-and-familiar-designs-why-websites-need-to-make-a-great-first-impression/), Javier Bargas-Avila, Google, 2012-08-29; [Most advanced, yet acceptable](https://www.jimdavies.org/summaries/HekkertSneldersVanwieringen2003.html), Hekkert, Snelders, van Wieringen, British Journal of Psychology, 2003, in a reader's summary.
- Exact words (Google): "users strongly prefer website designs that look both simple (low complexity) and familiar (high prototypicality)", judged within "17 and 50 milliseconds". Hekkert: novelty and typicality both please, and each weakens the other.
- Google's post read whole 2026-12-23. Hekkert: Summary only. Evidence: ratings of screenshots and product photos.
- Limits: first impressions, not daily use.
- For this UI: rule 12.

**F21. What pleases in the first week is not what keeps people.**
- Source: [User experience over time](https://ktisis.cut.ac.cy/handle/20.500.14279/13341), Karapanos, Zimmerman, Forlizzi, Martens, CHI 2009.
- Exact words: "We found prolonged use to be motivated by different qualities than the ones that provided positive initial experiences."
- Abstract read 2026-12-22. Field study: six people, five weeks, a new iPhone.
- Limits: very small, a consumer device.
- For this UI: judge each mockup as the tenth look of the day, not the first.

**F22. Two developer tools built the page around the work itself, with no tabs in the way.**
- Sources: [Introducing Parallel Agents in Zed](https://zed.dev/blog/parallel-agents), Zed, 2026-04-22; [Reimagining the PR page](https://graphite.com/blog/pr-page-redesign), Graphite, 2025-11-24.
- Exact words (Zed): "Threads now dock on the left by default, next to the Agent Panel", "keeping agent threads front and center as you move between them". Graphite says it built the page "around the code rather than keeping all of the important information behind tabs".
- Zed read whole 2026-12-22. Graphite: Summary only (the page answers 404). Opinion of the makers, no measure.
- For this UI: supports the ruling: a list on the left, one view on the right, no tabs.

**F23. An agent answers at once, and shows which of four states it is in.**
- Source: [Agent Interaction Guidelines](https://linear.app/developers/aig), Linear, living page, undated.
- Exact words: "Silence leads to uncertainty." "Agents should clearly indicate whether they're thinking, waiting for input, executing, or finished working." "An agent should always disclose that it's an agent".
- Read in part 2026-12-22. Opinion of the maker.
- For this UI: a message typed to a session gets a line at once ("Received, read at its next step"). Four plain states cover a session.

### 4. The first 300 ms of a press, speed, and when motion hurts

**F24. The answer to a press must be seen within about 85 ms; at 300 ms the press feels broken.**
- Sources: [Latency guidelines for touchscreen virtual button feedback](https://theses.gla.ac.uk/7075/), Kaaresoja, PhD thesis, University of
  Glasgow, 2016; [How the Core Web Vitals thresholds were defined](https://web.dev/articles/defining-core-web-vitals-thresholds), Google, 2020-05-21, updated
  2025-05-07, which reports the journal paper of the same work ("Towards the Temporally Perfect Virtual Button").
- Results: "visual feedback latency should be between 30 and 85 ms" (thesis). "When the delay between button press and visual
  feedback was 85ms or less, participants reported the visual feedback appeared simultaneously with the button press 75% of the
  time. Additionally, for delays of 100 ms or less, participants reported a consistently high perceived quality of the button
  press, with perceived quality falling off for delays of 100 ms to 150 ms, and reaching very low levels for delays of 300 ms."
- On cause and effect (Michotte 1962, as the same page reports it): up to about 100 ms people see one event cause the other;
  from 100 to 200 ms it is mixed; over 200 ms the second event is "no longer seen as having been caused by" the first.
- Read 2026-12-22 (thesis: the abstract page; the web.dev page in full). Evidence: experiments, on touchscreen buttons.
- Limits: simple buttons on a phone in a lab. It measures the feel of the press, not the quality of a decision.
- For this UI: the pressed state is drawn by the screen itself, before any call to the server. Link: strong.

**F25. After the first 100 ms: what to show, and for how long.**
- Sources: [Web Interface Guidelines](https://vercel.com/design/guidelines), Vercel, living page (repository's last change 2026-10-05);
  [Response Times: The 3 Important Limits](https://www.nngroup.com/articles/response-times-3-important-limits/), Nielsen, 1993, note added 2014.
- Exact words (Vercel): "Show a loading indicator & keep the original label." "If you show a spinner/skeleton, add a short
  show-delay (~150-300 ms) & a minimum visible time (~300-500 ms) to avoid flicker on fast responses." "Update the UI
  immediately when success is likely; reconcile on server response. On failure, show an error & roll back or provide Undo."
  "Keep submit enabled until submission starts; then disable during the in-flight request, show a spinner, & include an
  idempotency key." "POST/PATCH/DELETE complete in <500ms."
- Exact words (Nielsen): "1.0 second is about the limit for the user's flow of thought to stay uninterrupted". "For delays of
  more than 1 second, indicate to the user that the computer is working on the problem".
- Read 2026-12-22. Vercel: practice of a named team, no measure. Nielsen: expert synthesis of older studies.
- For this UI: the table in rule 3 above.

**F26. The more often a thing happens, the less it may move.**
- Sources: [Motion](https://developer.apple.com/design/human-interface-guidelines/motion), Apple Human Interface Guidelines, last change 2025-09-09;
  [You Don't Need Animations](https://emilkowal.ski/ui/you-dont-need-animations), Emil Kowalski, undated;
  [Animation standards](https://github.com/emilkowalski/skills/blob/main/skills/review-animations/STANDARDS.md), the same author, last change 2026-11-13;
  [Invisible Details of Interaction Design](https://rauno.me/craft/interaction-design), Rauno Freiberg, 2023-07.
- Exact words (Apple): "In apps, generally avoid adding motion to UI interactions that occur frequently. [...] you generally
  want to avoid making people spend extra time paying attention to unnecessary motion every time they interact with it." "Let
  people cancel motion." "Make motion optional."
- Exact words (Freiberg, on his own tool): "After a couple of days they began to feel sluggish. Despite making the motion even
  snappier, my perceived performance was making me feel like I have to wait too much [...]. I removed motion from core
  interactions and suddenly felt like I was moving much faster".
- The author's table (Kowalski): 100 or more times a day: "No animation. Ever."; tens of times a day: "Remove or drastically
  reduce"; occasional (dialog, drawer, message): standard; rare: may delight. Durations: press feedback 100 to 160 ms, small
  popover 125 to 200 ms, menu 150 to 250 ms, drawer 200 to 500 ms; "UI animations should generally stay under 300ms".
  "Never animate keyboard-initiated actions."
- Read 2026-12-22. A platform standard plus opinion of two practitioners. No experiment behind the numbers.
- For this UI: moving through the list of tasks and opening the next decision: no motion at all. The drawer on a phone: up to
  250 ms, and a new press cuts it short.

**F27. Motion is the strongest call for attention there is, so it must not say "all is well".**
- Source: [Moticons: detection, distraction and task](https://www.interruptions.net/literature/Bartram-IJHCS03.pdf), Bartram, Ware, Calvert, International
  Journal of Human-Computer Studies, 2003.
- Results: people did an editing task and pressed a key when a small mark at the edge of the screen changed (about a dozen people). "All of
  the detection times for motion were around 1 second but the detection times for colour averaged 2.3 second in the near
  condition and 4.6 seconds in the far condition." "The average error rate for colour was 5.5% in the near condition and 24% in
  the far condition", while motion was caught nearly always, near and far. In the third experiment (14 people), "Blinking is
  rated as the least distracting, followed by linear, zooming and finally traveling trajectories", and marks distract more
  while people read a text than while they play a game.
- Read 2026-12-22. Evidence: three small lab experiments, students, one 21 inch screen. 23 years old, but it is about the eye.
- Limits: people were told to watch for the marks.
- For this UI: a pulsing dot on each working session spends the strongest signal on the least important news, on every row at
  once. A change of colour at the far edge of the screen is missed one time in four: a new ask also needs a place and a word.

**F28. A mark that moves for more than five seconds beside other content breaks the lowest level of the accessibility standard.**
- Source: [Understanding SC 2.2.2: Pause, Stop, Hide (Level A)](https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide), W3C, page updated 2026-11-16.
- Rule: moving or blinking information that "(1) starts automatically, (2) lasts more than five seconds" and is shown beside other
  content needs a way to pause, stop or hide it, unless the movement is essential. The one named exception is a preload phase
  where nobody can act yet. Reason given: "Moving content can also be a severe distraction for some people."
- Also: [SC 2.3.3](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions) (Level AAA, updated 2025-09-16): motion started by a press can be
  turned off unless it is essential, because "it can trigger vestibular disorders".
- Read 2026-12-22 through a reading tool that shortens quotes. Standard.
- For this UI: an endless pulse or spinner on a working row fails. Use a still sign of life with data: "wrote 3 files, 40 s ago".

**F29. A message that floats in and goes away is a poor receipt; the screen itself must show the result.**
- Source: [Accessible notifications and messages](https://primer.style/accessibility/toasts/), GitHub Primer, undated (living page).
- Exact words: "Toasts pose significant accessibility concerns and are not recommended for use." "Toasts that automatically dismiss
  themselves risk being unread if a user is distracted or is actively switching between tabs and applications." "Toasts could be
  placed in such a way that they go unnoticed, in that they sit outside of a user's immediate field of view." For a simple act:
  "There does not need to be a secondary form of reinforcement to communicate success, as it should be self-evident [...]
  including a toast to communicate this success may ironically lessen a sense of trust." For a complex act: a banner or a page
  of its own, and "both approaches persist feedback information and do not auto-dismiss it".
- Read 2026-12-22. Documentation of a large product's design system, with reasons. No measure given.
- Limits: written for GitHub's public. The author of this page has a duty to every user, visor has one.
- For this UI: after a press, the row or the card itself becomes the receipt, in place, and stays. The way back sits in it.

**F30. What a wait shows depends on its length, and serious teams do not agree on the first second.**
- Sources: [Loading](https://primer.style/product/ui-patterns/loading/), GitHub Primer, undated: "Less than 1 second: Don't show a loading state. Seeing a
  loading indicator flash on the screen could be distracting and make the product feel slower than it is." "3-10 seconds: Use a
  determinate loading state if possible". "More than 10 seconds: [...] avoid blocking other interactions by treating the
  process as a background task".
  [Loading for Stripe Apps](https://docs.stripe.com/stripe-apps/patterns/loading), Stripe, undated: spinner delay "200-300ms for most data
  fetches", "0ms for known-slow operations", "100ms for view transitions". "If you show a spinner instead of the tab bar, users
  lose their navigation context and might think the app is broken instead of loading." The `pending` state of a button
  "disables it, which helps prevent double submission".
- Read 2026-12-22. Documentation. The numbers differ (300 ms, 1 s) and none cites a study.
- For this UI: take the common part. Frame and names stay on screen always; a wait shows after about 300 ms, only inside the
  press or the part that waits; a wait over 10 s (a landing, a check) is not a wait at all but a state with a start time.

**F31. Speed makes people work faster AND decide more hastily.**
- Source: [Response time and display rate in human performance with computers](https://www.cs.umd.edu/users/ben/papers/Shneiderman1984Response.pdf), Shneiderman, ACM
  Computing Surveys, 1984. A review of older experiments and field data.
- Exact words: "frequent users prefer response times of less than a second for most tasks, and [...] productivity does increase
  as response time decreases. However, error rates increase with too short or too long a response time. Users pick up the pace
  of the system". In one field study of a complex task (Barber and Lucas), errors were "49 [...] out of 287 transactions" at 4
  s, "16 of 222" at 12 s, "70 of 151" at 24 s: "With shorter response times the workers made hasty decisions". But "the number
  of productive transactions (total minus errors) increased almost linearly with reductions in response time", and people
  liked the fast system better.
- Read 2026-12-22 (the review; not the field study itself). Evidence, old, from terminals with waits of seconds.
- Limits: 40 years old; waits of 4 to 24 s are not the 0.1 s of today. It says nothing on 100 ms against 500 ms.
- For this UI: be instant for moving, reading and undoing. Do not rush the one-way acts: they keep one deliberate step, and the
  next decision must not slide in under the finger (see F37).

**F32. Half a second of added delay makes people look at less.**
- Source: [The Effects of Interactive Latency on Exploratory Visual Analysis](https://mail.zcliu.cs.umd.edu/latency/latency-InfoVis.pdf), Liu and Heer, IEEE Transactions on Visualization and Computer Graphics, 2014.
- Exact words: "an additional delay of 500ms incurs significant costs, decreasing user activity and data set coverage." "increased latency reduces the rate at which users make observations, draw generalizations and generate hypotheses."
- Abstract and part of the results read 2026-12-22. Controlled experiment, 16 people.
- Limits: people who explore large data sets, not people who check finished work.
- For this UI: proofs that open slowly get opened less. Rule 6.

**F33. A moving wait sign tells people to keep watching.**
- Source: [Feedback](https://developer.apple.com/design/human-interface-guidelines/feedback), Apple Human Interface Guidelines, living page, copyright 2026.
- Exact words: "An animated indicator can make people think they need to continue paying attention to the display, which isn't a good user experience. To provide a better experience, reassure people that they'll receive a notification when the process completes." Also: "When status feedback is available near the items it describes, people get important information without having to take action or leave their current context."
- Read whole 2026-12-23 (saved copy). Platform standard, no study cited.
- Limits: the first sentence is written for the watch.
- For this UI: a watch is the closest case to a supervisor's glance. A working row stays still.

**F34. Grey skeleton blocks did not make a wait feel shorter in the one public test found.**
- Source: [A Bone to Pick with Skeleton Screens](https://www.viget.com/articles/a-bone-to-pick-with-skeleton-screens/), Viget, 2017.
- Numbers: 136 people, the same wait. "Loaded quickly": 59% with a skeleton, 74% with a spinner. Felt wait: 2.82 s against 2.41 s, and 2.29 s for a blank screen.
- Summary only (the page refused to open on 2026-12-22). Experiment by an agency.
- Limits: one test, not reviewed by peers.
- For this UI: show the known names and words at once, and wait only inside the part that waits.

### 5. Place, defaults, empty states

**F35. An empty place says what is missing and when it fills, and never looks like a failure.**
- Sources: [Empty state for Stripe Apps](https://docs.stripe.com/stripe-apps/patterns/empty-state), Stripe, undated; [Web Interface Guidelines](https://vercel.com/design/guidelines), Vercel, last change 2026-10-05.
- Exact words (Stripe): "State what's missing. Use a short phrase with a period. Don't promote or explain in the title." "Keep sentences under 14 words." "loading first, then error if the fetch failed, then empty if the result set is empty, then content." (Vercel): "All states designed. Empty, sparse, dense, & error states." "No dead ends. Every screen offers a next step or recovery path."
- Read whole 2026-12-23 (saved copies). Documentation, no measure.
- For this UI: rule 11.

**F36. After an act, the next one must be obvious.**
- Source: [Game Design, Not Gamification](https://a16z.com/game-design-not-gamification-for-great-products/), Rahul Vohra, Superhuman, talk of 2019, published 2020-01-13.
- Exact words: "In Gmail, when I archive this email, I end up back on the inbox. I now have to decide what to do next, and I have to do this every single time. This destroys flow. In Superhuman, when I archive the same email, I immediately see the next one."
- Read 2026-12-23 (saved transcript). Opinion of the maker.
- Limits: emails are many, small and easy to undo. This user's decisions are few, and some are one-way.
- For this UI: rule 5: name the next decision, open it on a press.

**F37. Things that keep their place are found faster than things the tool moves.**
- Sources: [A Comparison of Static, Adaptive, and Adaptable Menus](https://www.cs.ubc.ca/labs/edapt/papers/findlater2004.pdf), Findlater and McGrenere, CHI 2004; [Ephemeral Adaptation](https://www.cs.ubc.ca/labs/edapt/papers/findlater2009.pdf), Findlater, Moffatt, McGrenere, Dawson, CHI 2009.
- Results: 2004, 27 people: the fixed menu was faster than the one that moved items (p = .002 or lower in each order), yet only 15% wanted it; 55% preferred the menu they arranged themselves. 2009, 48 people: likely items show at once while the others fade in, and nothing moves: faster than a fixed menu when the guess is right 79% of the time, no slower at 50%.
- Read in part 2026-12-22 and 23. Controlled experiments.
- Limits: short menus, one session in a lab.
- For this UI: mark a row where it stands, do not move it.

**F38. Presses live in one consistent place.**
- Sources: [Action buttons for Stripe Apps](https://docs.stripe.com/stripe-apps/patterns/action-buttons), Stripe, undated; [Linear's 2026 refresh](https://linear.app/now/behind-the-latest-design-refresh), 2026-03-12.
- Exact words (Stripe): "Keep action buttons in a consistent place." In the header, so they are "visible to users, even when content flows off-screen". At most three, "with the primary action first". Linear redesigned partly because "actions like sharing a page, copying a link, and opening a PR no longer appeared in predictable places".
- Read whole 2026-12-23 (saved copy) and 2026-12-22. Documentation and opinion.
- For this UI: rule 5.

**F39. Most people never change a setting, but programmers do.**
- Source: [Do users change their settings?](https://archive.uie.com/brainsparks/2011/09/14/do-users-change-their-settings/), Jared Spool, 2011-09-14.
- Exact words: "Less than 5% of the users we surveyed had changed any settings at all." The exception was "programmers and designers. They often had changed more than 40%". People left autosave off because "Microsoft must know what they are doing"; in fact a programmer had filled the file with zeroes.
- Read whole 2026-12-23 (saved copy). Evidence, weak: several hundred mailed files, no paper.
- For this UI: a default is taken as advice, so each needs a reason. The absence of settings here is a choice, not proven by this count.

**F40. Makers of loved tools choose one good way, and refuse the option.**
- Sources: [The Linear method](https://www.figma.com/blog/the-linear-method-opinionated-software/), Figma, 2024-05-29; [interview with Oliver Reichenstein](https://www.creativebloq.com/design/oliver-reichenstein-design-10126029) of iA, Creative Bloq, 2012-10-15.
- Exact words: "We design it so that there's one really good way of doing things" (Jori Lallo). "Writer's deliberate absence of settings is a fundamental part of the app." A better writing app would be "an app with less features, not more".
- Read 2026-12-23 (saved copies; the interview in part). Opinion of the makers.
- Limits: iA added some settings later as its audience grew (Summary only).
- For this UI: rule 12.

**F41. Ask only when there is something to decide, and name what each answer does.**
- Source: [Repeating To-Dos, Refined](https://culturedcode.com/things/blog/2026/08/repeating-to-dos-refined/), Cultured Code (Things), 2026-08-19.
- Exact words: moving a to-do that is on a fixed schedule "breaks the pattern. So you'll need to make a choice: Make Exception. This moves just this one copy to the new date [...]. Update Rule. This changes the repeating rule itself". If it repeats after completion, "there's nothing to decide".
- Read whole 2026-12-23 (saved copy). The maker's account of its own design, no measure.
- For this UI: each choice on a decision card is a verb with its effect beside it. See Ideas, 4.

## Popular beliefs the evidence does not support

- **"100 ms is instant."** It is the floor of old guidelines. At 85 ms, 75% of answers called touch and picture simultaneous (F24). A 2017 review says shorter delays can be noticed and cost performance ([Attig, Rauh, Franke, Krems](https://research.uni-luebeck.de/en/publications/system-latency-guidelines-then-and-now-is-zero-latency-really-con/), Summary only).
- **"Under 400 ms people stay in flow."** One search for the origin of this "Doherty threshold" found no source to read. Not used here, and not disproved.
- **"Skeleton screens make a wait feel shorter."** The one public test found says the opposite (F34).
- **"Faster is always better."** In one old field study people finished more and decided more hastily (F31).
- **"Nobody changes settings."** The same count that says so found the reverse for programmers (F39).
- **"Motion makes a tool feel alive and fast."** A maker who used his own tool every day took it out of the frequent acts (F26), and motion is the strongest pull on the eye (F27).
- **"Grey marks what the machine wrote."** iA dropped it after two years as too quiet (F16).
- **"Put it behind a hover and the screen stays clean."** 0.4% used Arc's hover preview (F14), and Figma put values back in line (F19).

## Ideas for this UI

1. **The bar that holds the receipt.** One bar per task page. After a press, its left side becomes the receipt with the way back, and its right side names the next decision. It takes the place of buttons in sections, floating messages and a "next" list. (rests on F15, F29, F36)
2. **The sentence of life.** Each working row ends with its last act and an age that counts. Past the usual time for that step, the same words turn into "quiet for 12 min" and take the first ink. No dot, no colour. (rests on F27, F28, F33)
3. **Quiet in the task, loud in its own view.** In a task, what the chief decided is one small named mark. On the Decisions page the same mark leads each row in first ink, with the reason and "Take back". One mark, two volumes, as iA separates editing from reviewing. (rests on F16, F17)
4. **"Only this time" or "From now on".** When the person takes back a decision of the chief, two presses end it, each with its effect in words. The first repairs the task, the second also teaches the setup. It shows that the setup learns, with no settings page. (rests on F41, F40)
5. **A still screen makes one movement count.** Since nothing else moves, a new ask enters its slot once, within 200 ms (ours), then stays still. The strongest signal goes to the most important news. A single entry was not tested in the study, whose marks kept moving, so place, colour and word must carry the ask alone. (rests on F27, F28, F37)

## Found and not used

- [Animated Transitions in Statistical Data Graphics](https://homes.cs.washington.edu/~jheer/files/2007-AnimatedTrans-InfoVis.pdf), Heer and Robertson, 2007: motion of about 1 s helps people follow values in a chart that changes. visor has no such chart, and 1 s is four times the limit of rule 7.
- [A study of pacing in animated transitions](https://cs.au.dk/~elm/pdf/timedistort.pdf) (authors and year not noted): the best speed curve for following dots. Same reason.
- Superhuman's pictures at an empty inbox ([talk](https://a16z.com/game-design-not-gamification-for-great-products/), 2019): a reward for a rare moment. "Nothing needs you" comes many times a day and must be believed, not celebrated.
- [Superhuman's 100 ms rule](https://blog.superhuman.com/superhuman-is-built-for-speed/) and Nielsen's [time scales](https://www.nngroup.com/articles/powers-of-10-time-scales-in-ux/): they repeat the threshold of F24 and F25 with no new measure.
- [Zed's UI checklist](https://zed.dev/docs/development/ui-checklist): "Frames must take no more than 8ms (120fps)". A budget for the build, not for a mockup.
- [A design reset](https://linear.app/now/a-design-reset), Linear, 2024-03-27: redesign in one sweep, because "If you update just one module or view at a time, the overall experience becomes more disjointed." It is about how to ship, and pulls against visor's own rule to migrate step by step. To weigh when the proposal is built.
- [Karri Saarinen's 10 rules](https://www.figma.com/blog/karri-saarinens-10-rules-for-crafting-products-that-stand-out/), 2025-03-18: mostly how to run a team. "The simplest way to increase quality is to reduce scope" repeats F3.
- Vercel's dashboard posts ([2019](https://vercel.com/blog/dashboard-redesign), [2026](https://vercel.com/changelog/dashboard-navigation-redesign-rollout)): lists of features with no reasons. One detail to keep: the browser tab's icon shows the state of a deployment.
- [Raycast 2.0](https://www.raycast.com/blog/the-new-raycast), 2026-05: a rewrite for two systems, not read closely.
- [How to design for human-agent interaction](https://every.to/thesis/how-to-design-for-human-agent-interaction), Every (date not noted): belongs to the trust field, not read closely.
- Things' other posts (widgets, text size, speed): features with no design reason given. No post was found that says why its Magic Plus button exists.
- [7 Practical Tips for Cheating at Design](https://medium.com/refactoring-ui/7-practical-tips-for-cheating-at-design-40c736799886), Wathan and Schoger, 2018-02-20: the page refused to open. That its tip on accent borders started the side stripe is not verified.
- The advice to "surprise and delight" in F12, and the font and hero items in the lists of F11 and F13: they are for landing pages.

## What stays open

- No study was found on the case itself: one person who supervises many agents, with one accent against several, or a still screen against a live one. Rules 1 and 7 rest on neighbours of that case.
- Not read in full: the 2026 meta-analysis, Rosenholtz 2007, Hekkert 2003, Viget's test, Attig 2017, and Graphite's post, which is gone.
- Searched and not read: expert reviews of Liquid Glass, and why Zed keeps its edit predictions quiet.
- The numbers marked (ours): 50 ms, 200 ms, 8 and 24 px, "quiet for 12 min". The last must come from visor's own record of how long each step takes.
- Whether the bar belongs at the bottom on a wide laptop screen. Compare both in the mockups.
