"""The helpers every seed builds its task records with. A record holds only the fields a seed sets: bb's work set
parses it with the plugin's taskSchema (bb-plugin-visor/model/task.ts), which fills every other field with its default."""
import time

NOW = int(time.time() * 1000)
H, M = 3600_000, 60_000


def given(**fields):
    """The fields that hold a value: the schema defaults a missing one to null."""
    return {k: v for k, v in fields.items() if v is not None}


def step(title, owner="claude", state="done", check=None, proof=None, note=None, onUser=None, repo=None, since=None, afterLanding=False, detail=None):
    return given(title=title, owner=owner, repo=repo, state=state, check=check, note=note,
                 proof=proof if state == "done" else None, detail=detail if state == "done" else None, onUser=onUser, since=since, afterLanding=afterLanding)


def thread(repo, number, id, where, author, waitsOn="user"):
    """An unresolved review conversation on a pull request, as the pull read keeps it."""
    return given(thread=id, where=where, url=f"https://github.com/demo/{repo}/pull/{number}#discussion_{id}", author=author, waitsOn=waitsOn)


def branch(id, title, question, why, take, state="open", answer=None, whose="user", dependsOn=(), at=None, plain=None, changes=None):
    at = at or NOW - 40 * M
    return given(id=id, title=title, plain=plain, question=question, why=why, changes=changes, take=take, dependsOn=list(dependsOn), whose=whose,
                 state=state, answer=answer, at=at, takeAt=at, settledAt=None if state == "open" else at + 5 * M)


def interview(ask, purpose, done, notWanted=(), touches=(), branches=(), agreed=True, asStated=False):
    t = NOW - 3 * H
    return given(ask=ask, asStated=asStated, branches=list(branches), changedAt=t,
                 understanding={"purpose": purpose, "done": list(done), "notWanted": list(notWanted), "touches": list(touches)},
                 statedAt=t + M, agreed={"quote": "Agreed in the Intent tab", "at": t + 2 * M} if agreed else None)


def base(**fields):
    return fields


def grounding(sources, consumers, facts, end, dismissed=()):
    """What a brief rests on, as its session records it with visor_ground: sources are (id, kind, ref, image, seen),
    consumers (id, who, via, source ids), facts (id, text, source ids), end (who, today, after, source ids),
    dismissed (key, why)."""
    return {"sources": [{"id": i, "kind": k, "ref": r, "image": img, "seen": s} for i, k, r, img, s in sources],
            "consumers": [{"id": i, "who": w, "via": v, "sources": list(s)} for i, w, v, s in consumers],
            "facts": [{"id": i, "text": t, "sources": list(s)} for i, t, s in facts],
            "end": {"who": end[0], "today": end[1], "after": end[2], "sources": list(end[3])},
            "dismissed": [{"key": k, "why": w} for k, w in dismissed], "at": NOW - 95 * M}


def go(name, id, read, changes, takes, wayBack=None, checks=()):
    """What a Go says of its command: where it runs, as the plugin read it 10 seconds ago, what it changes, and each check with its proof (None: not checked)."""
    return {"target": {"name": name, "id": id, "read": read, "at": NOW - 10_000}, "changes": changes, "takes": takes, "wayBack": wayBack,
            "checks": [{"claim": claim, "proof": proof} for claim, proof in checks]}


def brief(problem, build, epic=None, screen=None, figma=None, before=(), after=(), words=(), links=(), version=1, revision=None):
    """What a task is about, as its session writes it with visor_brief: words are (word, meaning), links (label, url),
    before and after (key, what)."""
    return {"problem": problem, "build": build,
            "where": {"epic": epic, "screen": {"name": screen, "figma": figma} if screen else None,
                      "before": [{"key": k, "what": w} for k, w in before], "after": [{"key": k, "what": w} for k, w in after]},
            "words": [{"word": w, "meaning": m} for w, m in words], "links": [{"label": l, "url": u} for l, u in links],
            "version": version, "revision": revision, "at": NOW - 90 * M}
