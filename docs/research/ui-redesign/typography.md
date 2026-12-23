# Typography, hierarchy, density and colour on a dark ground

Asked: sizes, line heights, weights, line lengths, levels of text, contrast, grouping and signal colours for a dense tool, read at a glance and in prose, on a laptop (a view 800 px wide, body 12/18 today) and a phone (390 px), in a dark theme (Tokyo Night).
Read on 22 and 23 December 2026. 36 sources carry a finding: 19 read whole or nearly, 8 in part, 9 by abstract, summary or slides only. Each finding says which.
Contrast and colour distance are our own calculation from the theme's files. "Ink" is the theme's brightest text colour. "Quiet" is the one dimmer ink proposed here.

## What it means for visor

1. **Two inks, not four.** Dark: ink `#c0caf5` (11.1:1 on the pane) and one quiet ink, `#8f97c0` (6.3:1 on the pane, 4.5:1 on a chosen row). Today's second ink is too close to the first to be told apart (1.34 times in luminance, where the standard's step is 2). The third, the most used of all, and the fourth fail 4.5:1 on every ground. Mixed in code, 75 % of the theme's foreground over its background (in oklab) gives `#9198b9`, which passes too. (rests on F1, F11; strong)
2. **What a person must judge is 14 px ink on the laptop, 16 px on the phone.** Small text (12 px, phone 13) is only for a time, a key, a count, a path. A reason, a fault, "not met" and "not checked" are never small and never quiet. Today the reason a line is not met is 11 px, the smallest text on its card. (F4, F5, F6, F20; strong)
3. **Four levels of text on a screen, each one strong step from the next**: the ask (by size), the title (by weight), the text, the small (by ink). Three sizes, two weights, two inks. No capitals, italics or letter spacing as a level. (F2, F11, F12; strong for the limit, medium for the exact sizes)
4. **Four signal colours at most on a screen, one meaning each, and the colour sits on the mark, not on the words.** Drop orange. Leave blue to bb. (F13, F14, F15; strong)
5. **Each state has its own shape, 16 px**: filled disc (your move), turning ring (Claude works), check (done), cross (broken), dashed ring (not checked), clock (waits on someone else). For a person with deuteranopia (red-green colour blindness, simulated), amber and green are one colour here, even at 16 px. (F14, F15; strong)
6. **One amber thing asks.** One solid amber press on a screen, alone in colour among greys. (F16, F17, F19; medium)
7. **Group by space, box only the ask.** 24 px between groups, at most 8 px inside one. The box needs a full edge (amber at 60 % is 4.0:1), as a box ground is invisible in this theme (1.00:1) and a hairline nearly (1.34:1). Never a box in a box. (F1, F21, F23; medium)
8. **Put the ask in the emptiest part of the view.** People search sparse groups first and find things there faster. (F22, F23; medium)
9. **Prose stops at 490 px on the laptop, about 70 characters.** In an 800 px view with 24 px margins, that leaves a 32 px gap and 230 px beside it for short facts. On the phone a line holds about 45 characters. (F10; medium)
10. **Rows are tight and plain**: 36 px for one line, 52 for two (phone 46 and 64). No stripes. In a long list, a gap after every fifth row or a hairline. (F23, F24; medium)
11. **The light theme needs new values before any design.** Today only ink 1 on the bare pane passes. These pass on every ground: ink `#0e308b`, quiet `#484f77`; words in amber `#6b4c1d`, violet `#7020c1`, green `#3e5a1e`, red `#a6003d`; marks alone (3:1) in amber `#876739`, violet `#8a44e1`, green `#587539`, red `#d70352`. (F1; strong)
12. **Hold it with a test**: each ink and signal on each ground in both themes, 4.5:1 for text, 3:1 for marks. Then look at each screen in grey: the ask must still be found. (F1, F14; strong)

**Where findings pull apart**
- *Boxes or space.* In the experiment, boxes carry structure best and alignment worst (F21). The standard asks for space and few lines (F23). Both hold when the strongest cue is spent once, on the ask.
- *Dense or large.* The lab favours 18 points and more for reading, while scanning gains from more on a screen (F6, F9). So text is 14 px, not 18, and room comes from fewer words, never from smaller ones.
- *Colours that pop, or grey until something is wrong.* Colour kept for alerts was faster (F17), but all grey was slower than quiet layers of colour (F18). A colour pops when what surrounds it is alike (F16): quiet grounds, four signals at full strength.

### The type scale

| Name | Laptop: size/line, weight | Phone | Ink | Used for | Why this step |
|---|---|---|---|---|---|
| **ask** | 20/28, 600 | 22/28, 600 | ink | One a screen: the question or the act that waits, else the task's title. At most 90 characters (2 lines, 3 on the phone) | 1.4 times the text. The one line on the laptop over the 16 minutes of arc the standard asks where legibility is important (17.8) |
| **title** | 14/20, 600 | 16/22, 600 | ink | Heading of a group, the words on a press, in a list the name of a row that waits on the person | Same size as text: weight alone is the step |
| **text** | 14/20, 400 | 16/22, 400 | ink | All that is judged: sentences, options, reasons, faults, other rows' names, fields, and a command or a diff (same size, mono) | First size past 0.15 degrees of x-height at 56 cm (0.156). On the phone 0.25, and the iPhone does not zoom into a field |
| **small** | 12/16, 400 | 13/18, 400 | quiet | Time, ticket key, count, path, who. Never a sentence | 10.7 minutes of arc, just over the floor of 10 for text that is not urgent. On the phone 16.3 |
| **figure** | 32/36, 600, tabular | 32/36, 600 | ink | The Overview only, one, in the place of the ask | 2.3 times the text |

From today's tokens: goal becomes ask. Ask and section become title. Lead, body and field become text. Label and code become small. Eight roles become four, plus the figure. Two weights only, 400 and 600. Numbers in columns are tabular.

### The colour use table

| Colour (dark) | Means, and only this | Where it may be | How much of it |
|---|---|---|---|
| Amber `#e0af68` | Your move | The disc of a row that waits on the person. The press that commits: solid amber, dark words on it (9.0:1). The full edge of the one box that asks | One solid press a screen: about 1 % of the laptop view (200 by 36 px), 5 % of the phone. Never a sentence, a count or a second box |
| Violet `#bb9af7` | Claude works on it now | The ring that turns, the only thing that moves | One 16 px ring for each live task. No words, no fill. Still and grey as soon as Claude stops |
| Green `#9ece6a` | Done and proven | The check | The check only. Its words stay ink. Never on work closed, refused or not checked |
| Red `#f7768e` | Broken | The cross, and the first word or two ("Failed", "Not met") | A mark and at most three words. The reason follows in ink at text size |
| Ink and quiet | Everything else | Not checked: a dashed ring in **ink**, as easy to see as a check. Waits on someone else: a clock in quiet | The rest of the screen |
| Orange `#ff9e64` | Nothing: drop it | What it marks today becomes red (broken) or the dashed ring (not checked) | 0 |
| Blue `#7aa2f7` | Nothing of visor's | bb's focus ring and chosen row. A link is ink with an underline | bb's |

A one-way act is not a colour: it is told by its words, a lock and a second press, as red means broken. The tool looks alive when nothing waits, as rings turn and checks stand on a quiet ground, and amber is simply absent. The areas are our proposal: no study was found that gives a number.

## Findings

### Contrast in this theme

#### F1. In the dark theme two of the four inks fail on every ground. In the light theme nearly everything does

Own calculation, 2026-12-22, from the Tokyo Night theme file over bb's base variables. Text contrast by
[WCAG 2.2](https://www.w3.org/TR/WCAG22/) (2023), then in brackets the lightness contrast of
[APCA](https://github.com/Myndex/apca-w3) (0.1.9, 2022, a draft method and not a standard, see F7). Checked: my code gives
APCA's published test values to four decimals, and 4.54 for `#767676` on white. **Bold fails 4.5:1**, the WCAG AA minimum for text
under 24 px (or 18.66 px bold). No size in visor's scale is "large" except the Overview's 32 px figure, so 4.5:1 holds for all of
it. bb draws the see-through state colours over the ground, so the chosen and hover rows are computed as drawn.

**Dark, Night** (grounds: pane `#16161e`, box `#15161e`, raised `#1a1b26`, sidebar `#16161e`, hover on sidebar `#202434`, chosen on sidebar `#342e45`, chosen on pane `#342e45`)

| Colour | pane | box | raised | sidebar | hover on sidebar | chosen on sidebar | chosen on pane |
|---|---|---|---|---|---|---|---|
| ink 1 `#c0caf5` | 11.14 (74) | 11.16 (74) | 10.59 (74) | 11.14 (74) | 9.54 (73) | 8.04 (70) | 8.04 (70) |
| ink 2 `#a9b1d6` | 8.52 (60) | 8.54 (60) | 8.10 (59) | 8.52 (60) | 7.30 (58) | 6.15 (55) | 6.15 (55) |
| ink 3 `#737aa2` | **4.31** (32) | **4.32** (32) | **4.10** (31) | **4.31** (32) | **3.69** (30) | **3.11** (28) | **3.11** (28) |
| ink 4 `#575c7a` | **2.76** (19) | **2.76** (19) | **2.68** (19) | **2.76** (19) | **2.52** (18) | **2.25** (17) | **2.25** (17) |
| you (attention) `#e0af68` | 8.99 (63) | 9.01 (63) | 8.55 (62) | 8.99 (63) | 7.71 (61) | 6.49 (58) | 6.49 (58) |
| claude (pr-merged) `#bb9af7` | 7.77 (56) | 7.79 (56) | 7.39 (55) | 7.77 (56) | 6.66 (54) | 5.61 (51) | 5.61 (51) |
| done (success) `#9ece6a` | 9.84 (68) | 9.86 (68) | 9.35 (67) | 9.84 (68) | 8.43 (66) | 7.10 (63) | 7.10 (63) |
| warn (warning) `#ff9e64` | 8.84 (62) | 8.86 (62) | 8.40 (62) | 8.84 (62) | 7.58 (60) | 6.38 (58) | 6.38 (58) |
| bad (destructive) `#f7768e` | 6.80 (50) | 6.81 (50) | 6.46 (49) | 6.80 (50) | 5.82 (48) | 4.91 (45) | 4.91 (45) |
| link (primary) `#7aa2f7` | 7.14 (52) | 7.16 (52) | 6.79 (51) | 7.14 (52) | 6.12 (50) | 5.16 (47) | 5.16 (47) |

**Light, Day** (grounds: pane `#e1e2e7`, box `#c4c8da`, raised `#d0d5e3`, sidebar `#d0d5e3`, hover on sidebar `#c0cce4`, chosen on sidebar `#c7c0e5`, chosen on pane `#d5cbe9`)

| Colour | pane | box | raised | sidebar | hover on sidebar | chosen on sidebar | chosen on pane |
|---|---|---|---|---|---|---|---|
| ink 1 `#3760bf` | 4.52 (62) | **3.52** (47) | **3.99** (54) | **3.99** (54) | **3.63** (49) | **3.38** (45) | **3.78** (51) |
| ink 2 `#6172b0` | **3.57** (55) | **2.78** (41) | **3.15** (48) | **3.15** (48) | **2.86** (42) | **2.67** (38) | **2.99** (45) |
| ink 3 `#68709a` | **3.71** (56) | **2.89** (42) | **3.27** (49) | **3.27** (49) | **2.97** (43) | **2.78** (40) | **3.11** (46) |
| ink 4 `#8c92b1` | **2.36** (40) | **2.02** (30) | **2.19** (35) | **2.19** (35) | **2.06** (31) | **1.97** (28) | **2.12** (33) |
| you (attention) `#8c6c3e` | **3.75** (57) | **2.92** (42) | **3.30** (49) | **3.30** (49) | **3.00** (44) | **2.80** (40) | **3.14** (46) |
| claude (pr-merged) `#9854f1` | **3.33** (52) | **2.59** (38) | **2.94** (45) | **2.94** (45) | **2.67** (39) | **2.49** (36) | **2.79** (42) |
| done (success) `#587539` | **4.04** (59) | **3.14** (44) | **3.56** (51) | **3.56** (51) | **3.24** (46) | **3.02** (42) | **3.38** (48) |
| warn (warning) `#b15c00` | **3.69** (56) | **2.87** (41) | **3.25** (48) | **3.25** (48) | **2.96** (43) | **2.76** (39) | **3.09** (45) |
| bad (destructive) `#f52a65` | **3.01** (47) | **2.34** (33) | **2.65** (40) | **2.65** (40) | **2.41** (35) | **2.25** (31) | **2.51** (37) |
| link (primary) `#2e7de9` | **3.11** (50) | **2.41** (35) | **2.74** (42) | **2.74** (42) | **2.49** (37) | **2.32** (33) | **2.60** (40) |

What this says:

- **Dark: ink 3 and ink 4 fail on every ground.** Ink 3 is the most used ink of the plugin (109 uses in `app/`, against 103 and
  102 for ink 1 and ink 2; my count, `grep`), and it is drawn at 11 px and 12 px: times, ticket keys, counts, legends, "what this
  waits on". On the chosen row it drops to 3.11. Ink 4 (empty text, the ring of a step not reached, carets) fails even the 3:1
  that WCAG 1.4.11 asks of a mark: 2.76.
- **Dark: all five signal colours pass on every ground.** The lowest is red on a chosen row, 4.91.
- **Dark: a box is invisible as a box.** The box ground against the pane is 1.00:1, the raised ground 1.05:1. The hairline that
  carries it is 1.34:1. A mockup that relies on a box ground to group shows nothing here.
- **Light: only ink 1 on the bare pane passes, at 4.52.** Every signal colour fails everywhere, and so does ink 1 in the sidebar
  (3.99), on a box (3.52) and on a chosen row (3.38). The worst text pair a person meets is red on a chosen sidebar row, 2.25.
- **Light: the ink order breaks.** Ink 3 (3.71) is darker than ink 2 (3.57), so "the next ink down" reads as one step up.
- **Marks, at the 3:1 of WCAG 1.4.11.** Dark: ink 4 fails (2.76), and the hairline and the "not reached" segment of the stage
  bar are 1.34. Light: on the sidebar, red (2.65), Claude's violet (2.94) and the link blue (2.74) fail; on a chosen sidebar
  row, amber (2.80), orange (2.76), violet (2.49) and red (2.25) fail.

#### F2. Today's scale has steps no reader can use

From `app/ui/tokens.ts#type` with bb's own values of the size variables (bb's stylesheet: `--text-sm:.8125rem`,
`--text-xs:.75rem`; on a touch screen under 768 px, `.9375rem` and `.875rem`). bb changed Tailwind's defaults, so `text-sm` is
**13 px**, not 14.

| Role | Laptop | Phone | Drawn in |
|---|---|---|---|
| goal | 17/24, 600 | 20/26, 600 | ink 1 |
| lead (one page's state) | 15/22, 400 | 17/24, 400 | ink 2, amber |
| ask | **13/20, 600** | 17/22, 600 | ink 1, buttons |
| section | **13/18, 600** | **15/20, 600** | ink 1 |
| body | 12/18, 400 | **15/20, 400** | ink 1, 2, 3, 4 and the signals |
| label | 11/16, 500 | 14/16, 500 | ink 2, 3 and the signals |
| code | 11/16, 400 mono | 14/16, 400 mono | ink 2, 3 |
| figure | 32/32, 600 mono | 32/32, 600 mono | amber, red, green |

Two faults follow. On the laptop **ask and section are the same letter size and weight**, one pixel over the body. On the phone
**section and body are the same size**, told apart by weight alone. The scale has six sizes between 11 and 17 px whose steps are
1.09, 1.08, 1.15 and 1.13: F11 says a reader cannot use steps that small as a code.

#### F3. By APCA, a second opinion, no ink is strong enough for small text

APCA asks more of small light text than WCAG 2 does. Its
[guide](https://git.apcacontrast.com/documentation/APCA_in_a_Nutshell.html) (2022, read 2026-12-22) puts Lc 90 as preferred for body text at 14 px and
for other text at 12 px, Lc 75 as the least for columns of body text (18 px regular, 16 px medium), Lc 60 as the least for "text
you want people to read" (24 px regular, 16 px bold) and Lc 30 as "the absolute minimum for any text". In Tokyo Night dark, ink 1 has Lc 74, ink 2 Lc 60,
ink 3 Lc 32 and ink 4 Lc 19: **by this draft no ink reaches the level it wants for 12 px or 14 px text**, and ink 4 is under its
minimum for any text. This is an unproven method's opinion (F7), but it points the same way as F4: small light text on dark needs
more contrast than the WCAG minimum, and more size.

### Sizes, contrast, weights, line heights and line lengths

#### F4. Light text on dark costs legibility at a glance, and the cost grows as the letters shrink

- **Evidence: experiments.** [Dobres, Chahine, Reimer and others, Ergonomics, 2016](https://pmc.ncbi.nlm.nih.gov/articles/PMC5213401/).
  Read 2026-12-22, full text. People saw one word for a moment and said if it was a real word; the time they needed was
  measured. Black on white needed 85.3 ms, white on black **119.4 ms** (F(1, 46) = 55.3, p < .001, 48 people). In a second study, all
  white on black, going from capitals of 4 mm (20 arc minutes) to 3 mm (15 arc minutes) raised the time by **26.4 %** with an open,
  "humanist" typeface and by **62.1 %** with a square one (32 people).
- **Evidence: experiment.** [Piepenbrock, Mayr and Buchner, Human Factors, 2013 (print 2014)](https://doi.org/10.1177/0018720813515509).
  Abstract only, 2026-12-22. Proofreading at 0.22, 0.25, 0.31 and 0.34 degrees: "the positive polarity advantage linearly
  increased with decreasing character size", and "especially with small font sizes, negative polarity displays should be avoided".
- **Evidence: experiments.** [Palmén, Gilbert and Crossland, "How bold can we be?", CHI 2023](https://doi.org/10.1145/3544548.3581552).
  Abstract only (OpenAlex), 2026-12-22; the full text refused my download. 459 people, glance and paragraph reading: "dark text on
  a light background (Light Mode) is read reliably faster than its polar opposite (Dark Mode)", yet readers "are not choosing, or preferring" light.
- **Evidence that limits it.** [Dobres, Chahine and Reimer, Applied Ergonomics, 2017](https://pubmed.ncbi.nlm.nih.gov/28166901/) (abstract
  only): dark ground was worst "under dark ambient illumination"; in bright light all settings did as well. [While and Sarvghad, IEEE VIS 2024](https://arxiv.org/abs/2409.10841)
  (read, 134 people, reading charts): the better mode differed from person to person and was not always the one they liked.
  [Gazit and others, Ergonomics, 2025](https://doi.org/10.1080/00140139.2025.2483451) (read, 173 people online, cognitive tests, not text): scores were higher in light mode.
- **Limits.** Mean age 46 in the 2016 study, one word at a time, pure white on pure black, a driving context.
- **For this UI.** The dark theme stays the main one. It pays with size and contrast, not with thin
  elegance: what is small today (11 px and 12 px in ink 3) is the worst case in every one of these studies. Any mockup must be
  judged in the dark theme first, at true size. **Link: strong** for "no small dim text on dark", moderate for how many ms.

#### F5. Below a critical letter size reading slows sharply, and visor's laptop text sits below it

- **Evidence: review of experiments.** [Legge and Bigelow, Journal of Vision, 2011](https://doi.org/10.1167/11.5.8). Read 2026-12-22, full text.
  "There is a smallest print size below which reading speed begins to decline sharply", "typically ... from about 0.15 to 0.3
  [degrees] depending on the individual"; "a consensus value ... is 0.2 [degrees of] x-height". Tinker's classic test, converted, shows "a significant decline at 0.15".
- **Viewing distance.** [Ramteke and Satgunam, Eye, 2023/2024](https://doi.org/10.1038/s41433-023-02781-9) measured 114 office workers: computers
  at 56 cm (people with eye strain) and 62 cm (without), phones at 30 cm and 35 cm (method read at the source, the four means from a search summary, 2026-12-22).
  [Bababekova and others, 2011](https://doi.org/10.1097/OPX.0b013e3182198792) (abstract): phones at 36 cm for messages, 32 cm for web pages.
- **My calculation** for Inter (x-height 0.546 of the size), an assumed 14 inch laptop at its default scale and an assumed 6.1 inch phone:

| x-height in degrees | 11 px | 12 px | 13 px | 14 px | 15 px | 16 px | 17 px | 20 px |
|---|---|---|---|---|---|---|---|---|
| laptop, 56 cm | 0.12 | **0.13** | 0.15 | **0.16** | 0.17 | 0.18 | 0.19 | 0.22 |
| a large desktop screen, 62 cm | 0.13 | 0.14 | 0.15 | 0.17 | 0.18 | 0.19 | 0.20 | 0.24 |
| phone, 33 cm | 0.17 | 0.19 | **0.20** | 0.22 | 0.24 | **0.25** | 0.27 | 0.31 |

- **Limits.** The curve is about reading running text at full speed, not about a one-word glance. The user's real screen, scale,
  distance and eyes are not known. The numbers move by 10 % with 6 cm of distance.
- **For this UI.** 14 px is the first size that clears the bottom of the critical range (0.15) on a laptop at 56 cm: it is the
  body size. 12 px and 11 px do not clear it: no sentence is set there, only a time, a key or a count. On the phone 13 px already
  reaches 0.2, so the phone may keep a small size that the laptop may not. **Link: strong** for the direction, moderate for the exact pixel.

#### F6. The standards and the platforms say the same: about 13 to 14 px at least on a laptop, 16 to 17 on a phone

- **Standard.** [FAA Human Factors Design Standard HF-STD-001B, 2016](https://hf.tc.faa.gov/publications/2016-12-human-factors-design-standard/full_text.pdf), read 2026-12-22.
  5.6.2.5.6.6: "The minimum character height for tasks in which legibility is important shall be 16 minutes of arc"; 5.6.2.5.6.5: 20
  to 22 for the best legibility; 5.6.2.5.6.7: 10 at least when time is not critical. Capitals of 14 px Inter on the laptop at 56 cm
  are 12.5 minutes, 12 px 10.7, 11 px **9.8**. On the phone 16 px is 20, 13 px 16.
- **Documented platforms.** [Apple's Human Interface Guidelines, Typography](https://developer.apple.com/design/human-interface-guidelines/typography) (last changed December 2025, read 2026-12-22):
  default 13 pt and minimum 10 pt on macOS; default **17 pt** and minimum 11 pt on iOS. Its text styles: macOS body 13/16, iOS body 17/22,
  subhead 15/20, footnote 13/18. "In general, avoid light font weights."
- **Field practice with its reasons.** [Wikimedia's readability report](https://www.mediawiki.org/wiki/Reading/Web/Accessibility_for_reading/Repository/Readability_research_report) (2023) and [its outcome](https://www.mediawiki.org/wiki/Reading/Web/Accessibility_for_reading)
  (read 2026-12-22): the default went from 14 px to 16 px in June 2024. They did not go to the 24 px the lab studies favour, because "the
  bigger the text, the less information on a page, and scanning reading behaviours benefit from greater information density".
- **Measured, today's pictures.** bb's own chat text is 13 px on the laptop. visor's body beside it is 12 px, and the line that
  says **why a done-when line is not met is drawn at 11 px in red**, the smallest size on the card for the most important fact.
- **For this UI.** 14 px on the laptop is one step over the host's chat and over the macOS default. 16 px on the phone is iOS's
  callout size, and it is also the size under which the iPhone zooms into a field, so one special case leaves the tokens. **Link: strong.**

#### F7. Contrast: meet WCAG 2.2 as the floor, aim at 6:1 to 11:1 for text on dark, treat APCA as advice

- **Standard.** [WCAG 2.2](https://www.w3.org/TR/WCAG22/) (W3C, 2023): text 4.5:1 (3:1 from 24 px, or 18.66 px bold), marks and controls 3:1. 1.4.11 (marks) and 1.4.12 (spacing) read at the source on 2026-12-22. 1.4.3 (text) not re-read: its numbers are long settled.
- **Standard.** HF-STD-001B, 5.6.2.5.6.12 (read): "For optimum legibility, character contrast should be between 6:1 and 10:1 ... Legibility
  may diminish with contrasts below 3:1, whereas contrasts above 15:1 may cause visual discomfort". 5.6.6.2.6.4 asks 7:1 between text and ground.
- **The future method is open.** [WCAG 3 draft, 10 September 2026](https://www.w3.org/TR/wcag-3.0/) (read 2026-12-22): "The contrast algorithm used in WCAG 3 is yet to be
  determined." APCA was in the 2021 draft and was pulled in July 2023 ([Roselli, April 2026](https://adrianroselli.com/2026/04/wcag3-contrast-as-of-april-2026.html), read). Its author writes there: "APCA is draft guidance we are actively testing".
- **Opinion that points the same way.** APCA's guide says WCAG 2 "overstates contrast for dark colors". No independent study of it was found (two searches), so it is a second look, never the reason.
- **Evidence.** [Legge, Rubin and Luebker, Vision Research, 1987](https://pubmed.ncbi.nlm.nih.gov/3660667/) (abstract): reading is "very tolerant to contrast reduction" for letters of
  0.25 to 2 degrees, and falls "more rapidly for very small" ones. So contrast matters most exactly where visor's text is smallest.
- **For this UI.** Every text ink holds 4.5:1 on the pane **and** on the chosen row, which is the lighter ground. Body text sits between 6:1 and 11:1. A brighter ink for the asking line is not worth a colour: at 15:1 it has only about 1.4 times the luminance of ink 1, under the 2:1 step of F11. **Link: strong.**

#### F8. Weight: never thin on dark, 600 for a heading, and boldness will not buy speed

- **Evidence: experiment.** [Beier and Oderkerk, Acta Psychologica, 2019](https://doi.org/10.1016/j.actpsy.2019.102904). Abstract only (search result), 2026-12-22. Single letters: "fonts of thinner letter
  strokes and of extreme boldness decreased recognition for all tested font sizes", with "a positive effect of boldness at small visual angles which did not occur at large visual angles".
- **Evidence against going further.** Palmén 2023 (above): stroke thickness changed reading speed in light mode only, not in dark mode. Designers may vary it "without worrying about reducing reading fluency".
- **Evidence that bold inside words does nothing.** [Beelders, Journal of Eye Movement Research, 2025](https://doi.org/10.3390/jemr18050049) (read): "Bionic font does not significantly change eye movements when reading".
- **For this UI.** Two weights: 400 and 600. The advice to thin text in dark mode (for example 350 in place of 400) has no evidence behind it and
  goes against the first study. **Link: moderate** (letters, not words; two studies disagree on whether it speeds reading).

#### F9. Line height: anything from 1.2 to 1.7 works, the extremes do not

- **Evidence: eye tracking.** [Rello, Pielot and Marcos, "Make It Big!", CHI 2016](https://doi.org/10.1145/2858036.2858204). Summary only ([BYU's digest with quotes, 2023](https://editingresearch.byu.edu/2023/04/07/best-font-size-and-line-spacing/) read
  2026-12-22, and the authors' slides through a search). 104 people, Wikipedia on a screen, 10 to 26 points, spacing 0.8 to 1.8 of the normal 120 %.
  "Up to a font size of 18 points, subjective and objective readability as well as comprehension improved continuously." Spacing had no effect on fixation time
  (F(3, 89) = 0.064, p = .978); the two extremes (0.96 and 2.16 times the size) went with worse comprehension.
- **Standard.** WCAG 2.2, 1.4.12: nothing may be cut off when a reader sets line height to 1.5, paragraphs to 2, letters to 0.12 and words to 0.16 of the size.
- **For this UI.** Line height is not where to save or spend: 1.4 to 1.45 for all text. No row has a fixed height that cuts a second line. **Link: moderate** (summary only).

#### F10. Line length: 55 to 75 characters for prose, at least 13 anywhere

- **Evidence: review.** [Dyson, Behaviour and Information Technology, 2004](https://doi.org/10.1080/01449290410001715714) (read 2026-12-22 as [a copy](https://gwern.net/doc/design/typography/2004-dyson.pdf)). 25 to 132 characters tested across studies: 100 was read
  a little faster than 25, but "documents at 55 characters per line [produced] better comprehension scores than the longest line length (100 characters per line)", and 55 "was rated as easiest to read". Speed and liking did not go together.
- **Evidence: experiment.** [Atilgan, Xiong and Legge, PNAS, 2020](https://doi.org/10.1073/pnas.2007514117) (read 2026-12-22). 30 people, laptop, tablet, phone: "a minimum number of characters per line is required to achieve a criterion of 80% of maximum reading speed: **13 characters**".
- **Limits.** Old screens, long passages. Nothing later than 2020 was found that tests 55 against 100 again.
- **Measured today.** On the task page a sentence can run the whole right side: about 780 px of 12 px text, near **130 characters**. On the phone a full line holds about 45 to 50.
- **For this UI.** A decision is a text to understand, so comprehension wins over speed: prose stops at about **70 characters (35 em: 490 px at 14 px)**, whatever the pane's width. What is left of the width is for the evidence beside
  it, not for longer lines. A list cell that must be read keeps 13 characters or drops out. **Link: moderate.**

### Levels of text

#### F11. Two brightness levels of text, three at most, each 2:1 from the next, and at most three sizes

- **Evidence: standard.** [FAA HF-STD-001B, 2016](https://hf.tc.faa.gov/publications/2016-12-human-factors-design-standard/full_text.pdf). Clauses read 2026-12-22, again word for word 2026-12-23. 5.6.6.3.2: brightness levels used as codes "shall not exceed three", and "two levels ... may be optimal". 5.6.6.3.3: "separated from an adjacent level by a 2:1 ratio". 5.6.6.2.5.10: "a maximum of two luminance levels" on colour displays. 5.6.6.7.2 and 5.6.6.7.4: at most three sizes, each "1.5 times the height of the next smaller". 5.6.2.6.3.2: at most three levels of bold.
- **Own calculation.** In luminance ink 1 is 1.34 times ink 2, ink 2 is 2.22 times ink 3, ink 3 is 1.82 times ink 4: one real step in three.
- **Limits.** The rules come from handbooks of 1989 to 1999, for older screens.
- **For this UI.** Ink and quiet stand 1.89 apart, the widest gap that keeps 4.5:1 on a chosen row. **Link: strong.**

#### F12. Size, a border and a coloured ground stand out most, letter spacing and italics least

- **Evidence: experiments, second hand.** [Strobelt, Oelke, Kwon, Schreck and Pfister, IEEE TVCG, 2016](https://kops.uni-konstanz.de/handle/123456789/32657), read on 2026-12-22 as [slides of a course that presents it](https://www.cs.ubc.ca/~tmm/courses/547-15/slides/jordon-texthilight.pdf), not the paper. For one thing to stand out: "Font size, Borders, Yellow background". Weak: letter spacing and italics. Two techniques on one word (24 people): "Only underlined + spacing showed improvement over both individually".
- **Limits.** Finding marked words in a page of dark text on white.
- **For this UI.** One strong step for each level, never two weak ones added up. **Link: medium.**

### Signal colours

#### F13. At most four colours on one text screen, with the meanings people already know

- **Evidence: standard.** FAA HF-STD-001B (as F11, read again 2026-12-23). 5.6.6.2.7.3: "should not exceed four for a single alphanumeric screen and seven for a set of related screens". 5.6.6.2.7.5: no more than six when the meanings must be recalled. 5.6.6.2.4.3: red for failure, yellow for caution or delay, green for satisfactory, blue "only as an advisory color". 5.6.6.2.2.12: orange "shall be readily differentiated from red, yellow, and white".
- **Limits.** Guidance of 1989 to 1996, for control rooms.
- **For this UI.** Amber, violet, green, red: exactly four. Orange fails its own clause here (F15). **Link: strong.**

#### F14. Colour goes on a mark beside the text, is never the only sign, and comes last

- **Evidence: standard.** FAA HF-STD-001B (as F11, read again 2026-12-23). 5.6.6.2.10.1: "a box or other shape adjacent to the text shall change color, instead of the text itself". 5.6.6.2.1.5: colour is "redundant to some other means of coding". 5.6.6.2.1.9: "Users shall not have to discriminate among colors in small areas". 5.6.6.2.1.8: colour "only ... after the effectiveness of a screen has been maximized in an achromatic format".
- **Limits.** 5.6.6.2.1.10 goes further and wants small areas coded without colour at all.
- **For this UI.** Shape says the state, colour repeats it. Every screen is designed in grey first. **Link: strong.**

#### F15. Small marks need far larger colour differences, and here amber, green and orange fall together

- **Evidence: experiment.** [Szafir, IEEE TVCG, 2018](https://doi.org/10.1109/TVCG.2017.2744359). Read in part 2026-12-22, not again on the 23rd. 81 people judged dots of 0.25 to 2 degrees. The difference half of them saw grows as dots shrink: 5.1 + 0.8/s in lightness, 5.1 + 2.7/s and 6.8 + 3.2/s on the two colour axes (s in degrees).
- **Own calculation for this theme**, in units of that difference (under 1, most people see one colour), laptop at 56 cm. Colour blindness is simulated (deuteranopia, full strength).

| Pair | 8 px dot | 16 px mark | 8 px, colour blind | 16 px, colour blind |
|---|---|---|---|---|
| amber and orange | **1.0** | 1.6 | **0.2** | **0.3** |
| amber and green | 2.0 | 3.2 | **0.1** | **0.2** |
| amber and red | 2.5 | 3.9 | 1.3 | 1.9 |
| green and red | 4.3 | 6.8 | 1.3 | 1.9 |
| amber and violet | 3.4 | 5.4 | 3.3 | 5.2 |
| violet and red | 2.3 | 3.6 | 2.2 | 3.5 |
| violet and blue | **1.0** | 1.7 | **0.5** | **0.7** |

- **Limits.** 8 px is 0.16 degrees, under the smallest dot tested, so that column is an extension of the formula. A 12 px mark (0.25) gives the same verdicts.
- **For this UI.** No 8 px dots. Shape separates your move, done and broken. Violet and blue never both mean something. **Link: strong.**

#### F16. A thing stands out by being different while everything around it is alike

- **Evidence: review of experiments.** [Wolfe and Horowitz, Nature Human Behaviour, 2017](https://doi.org/10.1038/s41562-017-0058). Read in part 2026-12-22. Salience "increases with difference from the distractors ... and with the homogeneity of the distractors".
- **Limits.** Its authors say salience alone predicts only modestly where people with a goal look.
- **For this UI.** Colours pop on this theme by taking colour away from the rest, not by adding more. **Link: strong** for the rule, medium for a person who came with a goal.

#### F17. Colour and motion kept for alerts, on a black ground, were answered faster, also by control room staff

- **Evidence: experiment.** [Baudains, Meso, Todeschini and Borgo, EuroVis 2026](https://kclpure.kcl.ac.uk/ws/files/367867010/egPublStyle_EuroVis2026_ControlRoomVisualization_ACCEPTED.pdf). Read whole 2026-12-22, method and results again 2026-12-23. 58 people, 22 of them from a power grid's control room. "We reserve the use of color and motion to alerts only, keeping the remainder of the visualization in grayscale." Both new drawings beat today's coloured one (p < 0.001 each), and the one that also gave alerts their own shape beat the other (p < 0.05).
- **Against it.** With the shapes, people placed the alert less well (p < 0.01): its label sat outside the shape. Experts gained less than newcomers.
- **Limits.** A map with one flashing alert, no times in ms in the text.
- **For this UI.** Grey but for what counts, and the name right beside its mark. **Link: medium to strong.**

#### F18. Quiet layers of colour beat both all grey and all strong colours

- **Evidence: experiment.** [Van Laar and Deshe, Human Factors, 2007](https://doi.org/10.1518/001872007X200111). Abstract only, 2026-12-22. 24 people, search and compare tasks on control room displays: the layered coding gave "significantly faster reaction times than did the maximally discriminable and the monochrome methods", with less workload and no difference in errors.
- **For this UI.** The grounds may keep the theme's blue tint. Strong colour belongs to the top layer, the signals. **Link: medium.**

#### F19. One coloured word in a sentence gets looked at. That three cancel out is not proven

- **Evidence: eye tracking.** [Fitzsimmons, Weal and Drieghe, PLOS ONE, 2019](https://doi.org/10.1371/journal.pone.0210900). Read whole 2026-12-22, numbers again 2026-12-23. 30 people: a black word was skipped 27 % of the time, a lone blue one 14 %, green 11 %, red 8 %. 36 people: one coloured word was skipped less than none (z = -1.97), three were not (z = -1.30).
- **Corrected on 23 December.** Our draft said "three are not noticed", as the authors do. Their direct test of one against three is not significant (z = 0.67).
- **Limits.** Students, black on white, words coloured at random.
- **For this UI.** At most one coloured run of words in a line, and it must mean something. **Link: medium.**

#### F20. Dim words cost time as soon as they are read

- **Evidence: eye tracking.** Same study, 2019, read again 2026-12-23. A light grey word (1.8:1 on white, our calculation) held the eye 279 ms against 242, and 354 against 284 in all, a quarter more, "because it was more difficult to visually process".
- **Limits.** One word, dimmer than any ink here.
- **For this UI.** Quiet ink is for what may be skipped, never for what must be read. **Link: medium.**

### Grouping and density

#### F21. Boxes carry structure best, alignment worst, and cues that agree beat one cue

- **Evidence: experiment (card sorting).** [Bae and Watson, IEEE TVCG, 2014](https://doi.org/10.1109/TVCG.2014.2346998). Read 2026-12-22, abstract again 2026-12-23. "Communicating complex structure is best done with multiple reinforcing grouping cues", "common region (use of containers such as boxes) is particularly effective", "alignment is a weak structural communicator".
- **Limits.** Layouts of text and pictures from real pages, not a tool used every day.
- **For this UI.** Aligning things under each other does not group them: add space and a title. The box is the strongest cue, so it is spent on the ask alone. **Link: medium.**

#### F22. People search the sparse group first and find things there faster

- **Evidence: experiment with eye tracking.** [Halverson, University of Oregon, 2004](https://www.cs.uoregon.edu/Activities/Poster_Contest/2004/Halverson04visual.pdf). Read 2026-12-22, abstract again 2026-12-23. "Participants found targets in sparse groups faster, and searched sparse groups before dense groups." It advises "to place important information in sparse groups".
- **Limits.** Lists of single words. A student paper.
- **For this UI.** The ask gets the empty part of the page, the facts the dense part. **Link: medium.**

#### F23. The standard groups by space first and uses lines sparingly

- **Evidence: standard.** FAA HF-STD-001B (as F11, read again 2026-12-23). 5.6.6.9.4: "White space should be used with group-related items". 5.6.6.4.9: "Line coding should be used sparingly". 5.6.2.5.6.4: "Paragraphs shall be separated by a blank line". 5.6.2.10.7: "a blank line after every fifth row". 5.6.1.3.12: critical information is set apart by blank space. 5.6.1.1.3: at most 60 % of the character spaces filled.
- **Own calculation, dark theme, against the pane.** Box ground 1.00:1, raised 1.05, amber tint 1.24, hairline 1.34, chosen row 1.39, amber edge at 60 % 4.00.
- **For this UI.** One blank line is 20 px, so 24 between groups. The 8 px inside a group is our choice. **Link: medium.**

#### F24. On a phone tighter rows are faster. Stripes and row lines please, and do not speed up

- **Evidence: experiments.** [Tensmeyer and others, WWW 2023](https://doi.org/10.1145/3543507.3583506). Read 2026-12-22, abstract again 2026-12-23. 590 people, over 14,000 trials, 28 tables: "smaller cell padding and frozen headers lead to faster task completion, and ... while zebra striping and row borders do not speed up tasks, they are still subjectively preferred".
- **Limits.** Looking up a value in a table. Touch targets were not the question.
- **For this UI.** Tight rows down to the target size, and the header of a list stays in place. **Link: medium.**

#### F25. Dimming detail helps when the bright words still read as a sentence

- **Evidence: experiment.** [Gu and others, CHI 2024](https://arxiv.org/abs/2401.10873). Read 2026-12-22, one result again 2026-12-23. 18 people answered exam questions on texts whose detail was set in lighter grey, chosen so that the dark words stay grammatical. They were faster than with plain text (p = 0.029) and liked it better than dimming word by word.
- **Limits.** Small, black on white, several greys where this theme has room for one.
- **For this UI.** In a row the ink words alone make the sentence. The quiet words only add. **Link: medium.**

#### F26. Removing clutter looks professional. Pointing at one thing is what makes it clear

- **Evidence: experiment.** [Ajani and others, IEEE TVCG, 2021](https://par.nsf.gov/servlets/purl/10350268). Read 2026-12-22, abstract again 2026-12-23. "Decluttering designs led to higher ratings on professionalism, and adding focus to the design led to higher ratings on aesthetics and clarity", with better memory for what was highlighted.
- **Limits.** Students and charts, from memory.
- **For this UI.** A lean screen is half the work. The other half is one headline and one coloured thing. **Link: medium.**

## Popular beliefs the evidence does not support

- **"Dark mode is easier to read."** For small text it is slower, and more so as letters shrink (F4). Some people do better with it, and liking it does not tell who (While and Sarvghad, in F4).
- **"Thin the text in dark mode."** Thin strokes lowered recognition at every size, and weight did not change speed in dark mode (F8).
- **"APCA is the new WCAG."** WCAG 3 has not chosen its method (F7).
- **"WCAG asks for 16 px."** The Wikimedia page of F6 says so. The clauses read here set contrast and spacing and name no size.
- **"More line height reads better."** Between the extremes it changed nothing measurable (F9).
- **"Bold beginnings speed reading."** Eye movements did not change (F8).
- **"More colour, more life."** Colour kept for what counts was faster (F17). The FAA notes that people often prefer colour "even when it does not improve their performance" (5.6.6.2).
- **"Stripes help."** They please and do not speed up (F24).

## Ideas for this UI

1. **A quiet ink that computes itself.** Mixed from the theme's own two colours until it holds 4.5:1 on the chosen row, so any theme the user installs gets a readable one. (F1, F11)
2. **Six shapes, no legend.** Disc, ring, check, cross, dashed ring, clock: the same six in the sidebar, the task page, the phone and a notification. The dashed ring makes "not checked" as visible as a check. (F14, F15)
3. **The grey test.** Each mockup is looked at without colour first. If the ask is not found, the layout is wrong, not the colour. (F14)
4. **A colour budget, counted by a tool.** At most one solid amber area, four signal colours, no coloured run over three words. (F13, F19)
5. **Lines that read twice.** The ink words alone say it ("Refund twice for one order, waits on your answer"), the quiet words add key and time. (F25)
6. **The empty spot.** The ask keeps at least 48 px of free space around it, more than anything else on the page. The number is ours. (F22)

## Found and not used

- **APCA's size tables as a rule**: a draft with no independent study found. Kept as a second opinion (F3, F7).
- **18 points for body text** (Rello 2016): for long reading. 18 points is 24 px: about four rows in ten would go, and Wikimedia turned it down for that reason.
- **A brighter ink for the ask**: in our own draft, dropped, as its step is under 2:1 (F7, F11).
- **Fonts fitted to each reader** (Wallace and others, 2022, summary only): visor uses bb's font.
- **Google's Material 3 Expressive research** (design.google, not re-checked): a maker's own study of its own style, with no paper.
- **Plant screens "40 % faster"** (Chemical Processing, 2006, read in part): 10 operators against 11 from another unit, where everything on the screen changed at once. The part of colour cannot be told.
- **Grey ground white papers** (Honeywell, ISA) and a 2025 trade article: advice without data for our question.
- **Android's type guide for glasses**: another device. **The colour-blind work on the Bloomberg terminal**: search summary only.
- **Write-ups by Linear, Vercel and Matt Strom-Awn on density**: practice and opinion, for the craft field. Not re-checked.
- **Zebra striping studies of 2007 and 2008** (Enders): small and mixed, covered by F24.
- **An eye tracking follow-up to F25** and **While 2024, Gazit 2025, Dobres 2017**: used only as limits of F4.
- **Not reached**: NUREG-0700, Piepenbrock's thesis, the full papers of Palmen 2023 and Rello 2016, and a thesis on headings (its site is closed until 5 January 2027).
- **The same colour figures for two other themes** (bb's default and Catppuccin): computed. With deuteranopia, amber and green stay apart in bb's default (1.9 units at 8 px) and fall together in Catppuccin (0.8).

## What stays open

- The person's screen, scale, distance, eyes and colour vision are not known. Sizes assume a 14 inch laptop at its default scale at 56 cm, and a phone at 33 cm.
- No study was found that tests 12, 13 and 14 px interface text on a dark ground with developers, nor one that says how much area a signal colour may take.
- 14 px beside bb's own 13 px text may look foreign, above all in bb's sidebar. To judge in the mockup, at true size.
- Characters for each line are estimates (0.5 of the size for each character, a little more at 600).
- **Checked again at the source on 23 December**: the FAA clauses of F11, F13, F14 and F23, the results of F17, the numbers of F19 (corrected) and F20, the abstracts of F21, F22, F24 and F26, one result of F25.
- **Not opened again on 23 December**: F4 to F10 (the main numbers of F4 and F5 were re-read at the source on the 22nd), F12, F15, F16, F18. F1 to F3 are calculations, and the values of consequences 1 and 11 were computed on the 23rd. F2, F3 and F4 to F10 keep the longer text of the first writing.
