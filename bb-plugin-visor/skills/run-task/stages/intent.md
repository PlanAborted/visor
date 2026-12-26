## 1b. Find the intent

The user's intent is the task's spine: the task's page opens on it, and what you build answers it.
`visor_intent` keeps it in the task's record, so an interview survives a context reset: after
one, `visor_show` gives the interview and what comes next.

- **Ground the task and write the brief first**, by `stages/ground.md`.
- **A ticket's criteria quote the ticket.** With an `ask` on a ticket, `criteria` restate each acceptance criterion over the ticket's own words; a line from grooming, Figma or another ticket is a question of the user's, never a criterion.
- **A clear ask is taken as stated.** When two careful readers of the ask would build the same
  thing: `visor_intent` with the `ask`, word for word, and `asStated: true`. Then size the task.
- **An ask to see what is possible is a brainstorm**: `stages/brainstorm.md`. **Any other ask is grilled.** Invoke the `grilling` skill with the Skill tool and follow it.
  The skill is Matt Pocock's, unchanged. Its rounds are not written in the thread: the Intent
  sheet shows the frontier to the user one question after the other, and this file binds the
  rest to the record.
- **Map early, in order.** Record the first two or three questions at once, so the user can
  start, then the rest of the tree as you see it: each `branches` entry with a `title`, `why`
  you ask, your `take` (a yes accepts it) and what it `dependsOn`, in the order the user should
  meet them. A question of the user's also gives `plain`, the question in plain words with the
  brief's words, and `changes`, one row per answer, `{ answer, effect, rests, isTake }`: the answer, and what it
  changes for the product's users or the teams building on it (two to four rows), and `rests`, the ids of the grounding's parts the user needs to answer it; the
  plugin refuses one without them. Mark the row your take gives `isTake: true`: the sheet offers each row as a press, the take marked.
  When the answers are looks, save each mock as an image file (png, jpg, gif or webp), record it with `visor_ground` as a `file`
  source by its absolute path, and name it in the question's `rests` and its row's `rests`: the sheet draws it beside its answer, and your reply shows them side by side (SKILL.md, Anything visual).
  The first call with a question of the user's comes back with the closest earlier decisions of other tasks and records nothing: call again with `precedent` on each, the id of the one the user must know of to answer, or "none".
  A question the grounding answers is no question. The tree always covers how they judge it done, what they do not want, and who and what else it touches.
- **A fact is yours.** Map it with `whose: "session"`, send a sub-agent with a fresh context to
  find it, and record it in `settled`, with where you read it. Never ask anyone (the user, a colleague, the PO, a partner) a fact you could look up: a question that asks a person carries `tried` and `whyNot`.
  A decision is theirs for good: when the code shows what it does today, say so in your take.
- **The user answers on the sheet while you work.** Each answer reaches you as a notice, in your
  running turn. Keep the tree right behind them: after an answer in their own words, or a fact,
  rewrite each take it changes (map the branch again) or `keep` it; map what it opens, and
  `drop` what it ends, with why. A yes to your take changes no take downstream.
  An answer they type in the thread instead goes in `answers`, with their words as `quote`.
- **Write the intent back after the last answer**, in `understanding`: its purpose, how they
  judge it done, what they do not want, who else it touches. One written before stands for
  nothing. The sheet shows it for their yes. A correction comes as their message.
- **Never a card, and never a question in the thread.** A branch is never a `visor_ask`; its
  presets are its `changes` rows. End each turn with one short line. When you showed something and wait for how they react to it, with no question open, say so with `visor_rest`.
- **A question of meaning that opens later**, while you plan or build, runs the same way, and
  so does a steer that asks for what the agreed intent does not cover. A changed tree ends the
  agreement: the intent is written back and agreed again, and the plugin withdraws every later ask still waiting (a plan, its questions): write each again once it is agreed. Do not guess what the user meant.
