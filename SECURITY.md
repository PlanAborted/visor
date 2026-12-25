# Security policy

## Report a vulnerability

Report it privately through GitHub: open the repo's **Security** tab and press **Report a vulnerability**. If the
button is not there, open an issue that says only that you found a vulnerability, with no detail, and wait for a
private way to send it. Never put the detail in a public issue. The fix or the decision follows in the private report.

## What counts

visor runs on your own Mac, with your own accounts. A report is in scope when it shows one of these:

- The installer (`bin/install`, `bin/setup-bb`) writes outside the folders it names, or runs code it did not fetch
  from a source it names.
- The visor plugin sends data off the Mac that you did not ask it to send, or acts on a real system (a push, a deploy,
  a message) with no press of yours, no typed words of yours that ask for it, and no standing yes that
  [docs/safety.md](docs/safety.md) names.
- A guard hook in `claude/guards` lets through a command that its own header says it stops, from a session that
  writes the command honestly.

## What the guards are

The guards are guardrails against an agent's honest mistakes, not walls against an attacker. A hook reads the command
a session is about to run, and can miss a command written to evade it on purpose. The hard limits on what an agent
can reach are the ones your accounts enforce: the keys, tokens and permissions you give it. A way to word a command
past a guard is still worth a report, and it gets fixed as a bug, not as a breach.

## Supported versions

Only `main` gets fixes. visor has no releases.
