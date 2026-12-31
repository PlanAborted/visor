# visor

**Run many Claude Code tasks at once, and spend your attention only on the decisions that are yours.**

visor is a plugin and a setup for [bb](https://getbb.app), an agentic IDE, and [Claude Code](https://claude.com/claude-code).
It gives each task a bb thread of its own and a fixed path: find the intent, plan, build with proof, review, land.
A **chief** thread keeps every task moving and brings you only your decisions, as cards you press.

**Read next: [How visor works](docs/how-it-works.md)**: the philosophy behind visor, how it got here, and the whole
workflow with diagrams and the why of each part.

> **Status: experimental.** One person uses it every day, on macOS. It changes often, and it changes your Mac:
> read [what it changes](docs/install.md#what-it-changes-on-your-mac) and the install script before you run it.
> visor is not made by Anthropic.

![Eleven tasks need the user, in a list on the left. The open one is finished: it shows what came out of the work, each thing beside what it was before, with a picture of both, and two answers to press](docs/img/built-report.png)

*Every task in one list, and the open one asks for one decision: accept the work, or send it back. The shop is made up.*

<p>
  <img src="docs/img/overview-phone.png" width="380" alt="The Overview on a phone: the first decision at the top, the others under it, and a button to read the plan">
  <img src="docs/img/go-card-phone.png" width="380" alt="A command on a phone: what it does, where it runs, ticked, and the button that runs it on the staging database">
</p>

*On your phone: what needs you, the most pressing first, and the exact command that waits for your press.*

## The life of a task

```mermaid
stateDiagram-v2
  [*] --> Intent: you ask
  Intent --> Plan: you agree the intent, or the ask is clear
  Plan --> Build: at once, or after your yes when it is heavy or holds a choice of yours
  Plan --> Plan: you ask for changes
  Build --> Evaluate: every step done, with proof
  Evaluate --> Build: you send it back with a note
  Evaluate --> Land: you accept the Built report, when it waits for you
  Land --> [*]: on main, or pull requests merged
```

## Who decides what

```mermaid
flowchart LR
  subgraph You
    Y1[Ask]
    Y2[Answer questions of meaning]
    Y3[Approve a heavy plan]
    Y4[Accept a Built report]
    Y5[Press Go on a real-system command]
    Y6[Open, post, merge]
  end
  subgraph Chief
    C1[Start and steer tasks]
    C2[Bring you only your decisions]
    C3[With Automatic on: decide in your place]
  end
  subgraph Session
    S1[Find the intent]
    S2[Plan and build with proof]
    S3[Run reviews and report]
  end
  subgraph Plugin
    P1[Set the tier]
    P2[Run the check]
    P3[Land on main]
  end
  You --> Chief --> Session --> Plugin
```

## Install

```bash
git clone https://github.com/PlanAborted/visor.git
cd visor
bin/install --dry-run   # says what it would do, changes nothing
bin/install
```

It needs macOS, bb and Claude Code, and installs what is missing. [docs/install.md](docs/install.md) lists what it
changes on your Mac, how to undo it, and how to keep your own projects and rules in a layer of yours.

## Safety

- A command the guards know, on a real system or posted in your name, waits for your Go press, your typed words or a
  standing yes. Some yeses are built in: the plugin pushes a session's later commits to a pull request you opened,
  and with Automatic on the chief can accept a report and land it, which can push `main`.
- bb's sandbox is off: sessions run in Full Access, so the guards are the brake, and a determined agent or a prompt
  injection can get past them. `git push` to any branch, `main` included, passes them, and so do some tools.
- The install adds hooks to every Claude Code session on the Mac, in bb or not. One of them runs `npm ci`, with the install
  scripts npm allows, in each new bb worktree.

[docs/safety.md](docs/safety.md) says what the guards hold and what they let through. Found a hole? See
[SECURITY.md](SECURITY.md).

## More

- [CONTRIBUTING.md](CONTRIBUTING.md): what is in this repo, and how to work on it.
- [WORKFLOW.md](WORKFLOW.md): the reference for agents, each claim citing the code that holds it.
- Licence: [MIT](LICENSE). Some files copy or adapt others' work: [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
