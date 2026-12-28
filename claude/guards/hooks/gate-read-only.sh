#!/usr/bin/env bash
# PreToolUse gate for the threads of the visor plugin that change no repo: an answer task (research,
# a question, a draft, a discussion), a mechanic task, a review of a colleague's pull request, and a change task
# until its intent is found and its steps are in force, or while it runs in a project's git checkout
# rather than a worktree of its own. They read repos and edit none: their notes
# and drafts go in the thread storage or the temp folder.
# A change task whose steps are in force writes in worktrees alone: a write that lands in a repo's main checkout is
# named to the plugin with that checkout, and the plugin refuses it and names the worktree or the link to make.
#
#   Edit, Write, NotebookEdit   a file outside $BB_THREAD_STORAGE and the temp folder
#   Bash                        a git command that writes (commit, push, checkout, reset, clone ...)
#                               in a repo outside them, at command position, behind -C or a cd;
#                               a file a shell command writes outside them: a redirect, cp, rsync,
#                               mv, ditto, ln, install, mkdir, touch, rm, tee, sed -i, perl -i,
#                               curl -o or -O, tar -x, unzip; a target it cannot resolve fails closed
#
# Every session may append to ~/.claude/papercuts.md (>> or tee -a), as rules/papercuts.md tells it to.
# Files that xargs or find -delete / -exec feed to a writer cannot be resolved, so they fail closed.
# In a main checkout, what git ignores passes, and so does a command that moves no main branch and changes no
# file of it (branch, worktree, tag, push), one that puts back what its head holds (git restore, git checkout -- <path>,
# --abort) and git pull --ff-only. A write or a commit whose folder the hook cannot resolve (a loop's variable, the
# output of a command) passes there.
# This gate guards against honest mistakes, never against evasion: a file a script or an
# interpreter writes (python -c, node -e) passes. Whether the thread may edit, and why not, comes
# from the visor plugin (`bb visor edits`), asked only once a call would write outside those folders.
# Silent (exit 0) whenever nothing matches, and outside bb.
set -uo pipefail

[[ -n "${BB_THREAD_ID:-}" ]] || exit 0
input=$(cat)
tool=$(jq -r '.tool_name // ""' <<<"$input")

decide() {
    jq -n --arg d "$1" --arg r "$2" '{hookSpecificOutput: {hookEventName: "PreToolUse", permissionDecision: $d, permissionDecisionReason: $r}}'
    exit 0
}

# The folders an answer task writes in, one per line, for the classifier and the edit check.
roots=$(printf '%s\n' "${BB_THREAD_STORAGE:-}" /tmp /private/tmp "${TMPDIR:-}" | sed 's:/*$::' | grep -v '^$')
inside() { # inside <absolute path>: in one of the roots, with no .. to leave it
    [[ "$1" == /* && "$1" != *"/../"* && "$1" != */.. ]] || return 1
    local root
    while IFS= read -r root; do
        [[ "$1" == "$root" || "$1" == "$root"/* ]] && return 0
    done <<<"$roots"
    return 1
}

case "$tool" in
Edit | Write | NotebookEdit)
    path=$(jq -r '.tool_input.file_path // .tool_input.notebook_path // ""' <<<"$input")
    inside "$path" && exit 0
    export EDITED="$path"
    text=""
    ;;
Bash)
    cmd=$(jq -r '.tool_input.command // ""' <<<"$input")
    # Only a command that names a writer or a redirect is read further.
    [[ "$cmd" =~ (^|[^[:alnum:]_-])(git|cp|rsync|mv|ditto|ln|install|mkdir|touch|rm|tee|sed|perl|curl|tar|unzip|find)([^[:alnum:]_-]|$)|\> ]] || exit 0
    unset EDITED
    # Heredoc bodies are text, not commands.
    text=$(perl -0pe 's/<<-?[ \t]*([\x27"]?)(\w+)\1([^\n]*)\n.*?\n[ \t]*\2[ \t]*(\n|$)/$3\n/gs' <<<"$cmd")
    ;;
*) exit 0 ;;
esac

# The first line says what the call writes; each line after it is a main checkout it writes in.
found=$(ROOTS="$roots" CWD="$(jq -r '.cwd // ""' <<<"$input")" python3 -I -c '
import os, re, shlex, subprocess, sys

ROOTS = [root for root in os.environ["ROOTS"].split("\n") if root]
# The file the rules tell every session to append to, wherever it runs (rules/papercuts.md).
APPEND_ONLY = os.path.expanduser("~/.claude/papercuts.md")
# Where a redirect sends output away, writing no file.
SINKS = {"/dev/null", "/dev/stdout", "/dev/stderr", "/dev/tty"}
WRAPPERS = {"sudo", "env", "time", "nohup", "exec", "command", "nice"}
# Shell words that open a command list: the command follows them.
KEYWORDS = {"do", "then", "else", "elif", "if", "while", "until", "!", "{"}
# Each git command that changes a repo: its files, its history or its refs.
WRITES = {"add", "am", "apply", "checkout", "cherry-pick", "clean", "commit", "gc", "init", "merge", "mv",
          "pull", "push", "rebase", "reset", "restore", "revert", "rm", "switch", "update-ref", "submodule"}
# These write in a repo and leave its main branch and its files as they are: the rule on main checkouts passes them.
BESIDE_MAIN = {"branch", "worktree", "tag", "push", "clone", "init", "gc"}
# These change a repo only with more than a listing option.
LISTS = {"branch": {"-a", "-r", "-v", "-vv", "--list", "--all", "--remotes", "--show-current", "--contains", "--merged"},
         "tag": {"-l", "--list", "-n", "--contains"}, "stash": {"list", "show"}, "worktree": {"list"}}
# The shell commands that write a file: to their last argument, or to each argument.
TO_LAST = {"cp", "rsync", "mv", "ditto", "ln", "install"}
TO_EACH = {"mkdir", "touch", "rm", "tee"}
WRITERS = TO_LAST | TO_EACH | {"sed", "perl"}
# The options of TO_LAST commands that take the next word as their value.
VALUED = ("-e", "--rsh", "-f", "--filter", "--exclude", "--include", "--exclude-from", "--include-from", "--files-from", "--chmod", "-m", "-o", "-g", "-t", "--target-directory")
PUNCT = set(";&|()<>\n")
SPLITS = set(";&|\n")

# What the command itself assigned, by name: None once a value cannot be read. Filled only when the variables are followed.
ASSIGNED = {}
ASSIGNMENT = re.compile(r"^([A-Za-z_]\w*)=(.*)$", re.S)

def expand(path):
    def value(match):
        name = match.group(1) or match.group(2)
        held = ASSIGNED[name] if name in ASSIGNED else os.environ.get(name)
        return match.group(0) if held is None else held
    return re.sub(r"\$(?:(\w+)|\{(\w+)\})", value, os.path.expanduser(path))

def assign(words):
    for word in words:
        name, given = ASSIGNMENT.match(word).groups()
        given = expand(given)
        ASSIGNED[name] = None if "$" in given or "`" in given else given

def inside(path):
    path = os.path.normpath(path)
    return any(path == root or path.startswith(root + "/") for root in ROOTS)

# Quoted text and escapes, which keep their #, or a comment, which starts a word.
COMMENT = re.compile(r"(\x27[^\x27]*\x27|\"(?:\\.|[^\"\\])*\"|\\.)|(?:^|(?<=[\s;&|()]))#[^\n]*", re.S)

def events(text):
    """The commands in order: ("run", words, redirects), and ("open",) / ("close",) around a subshell."""
    # Arithmetic and tests compare with > and <: they redirect nothing.
    text = re.sub(r"\(\((.*?)\)\)|\[\[(.*?)\]\]", " true ", text, flags=re.S)
    # A file descriptor before a redirect (2>, 1>>) is part of it, not a word.
    text = re.sub(r"(?<![\w/.$-])\d+(?=>)", "", text)
    lex = shlex.shlex(text, posix=True, punctuation_chars="".join(PUNCT))
    lex.whitespace, lex.whitespace_split, lex.commenters = " \t\r", True, ""
    out, words, redirects, pending = [], [], [], None

    def flush():
        nonlocal words, redirects
        if words or redirects:
            out.append(("run", words, redirects))
        words, redirects = [], []

    for token in lex:
        if pending is not None:
            if pending:
                redirects.append((pending, token))
            pending = None
            continue
        if not token or not set(token) <= PUNCT:
            words.append(token)
            continue
        for part in re.findall(r"[()]|[^()]+", token):
            if part in "()":
                flush()
                out.append(("open",) if part == "(" else ("close",))
            elif set(part) & {"<", ">"}:
                # > file, >> file, &> file write it; >&2 dups; <, << and <<< read.
                pending = part if ">" in part and not part.endswith("&") else ""
            else:
                flush()
    flush()
    return out

def within(cwd, path):
    """A path as the shell reads it from cwd; None when it hangs on a folder that cannot be resolved."""
    path = expand(path)
    if "$" in path or "`" in path or (cwd is None and not path.startswith("/")):
        return None
    return os.path.join(cwd or "/", path)

def target(path, cwd):
    """A file a command writes, as an absolute path; None for a sink; a str starting with $ when it cannot be resolved."""
    full = within(cwd, path)
    if full is None:
        return "$"
    return None if full in SINKS or full.startswith("/dev/fd/") else os.path.normpath(full)

def outside(paths, cwd, what, appends=False, reaches=True):
    """Each write outside the roots: its words, and its path when it can be resolved and reaches a repo."""
    found = []
    for path in paths:
        full = target(path, cwd)
        if full is None or (appends and full == APPEND_ONLY):
            continue
        if full == "$":
            found.append((f"{what} to {path}, which this hook cannot resolve", None))
        elif not inside(full):
            found.append((f"{what} to {full}", full if reaches else None))
    return found

def operands(args, valued=()):
    """The arguments that are not options, after the options named in valued take their value."""
    found, rest = [], list(args)
    while rest:
        arg = rest.pop(0)
        if arg == "--":
            found.extend(rest)
            break
        if arg in valued and rest:
            rest.pop(0)
        elif not arg.startswith("-") or arg == "-":
            found.append(arg)
    return found

def short_flags(args):
    return [arg for arg in args if arg.startswith("-") and not arg.startswith("--") and arg != "-"]

def spares_main(sub, rest):
    """Whether a git write leaves a main checkout as its head or its remote has it."""
    if sub in BESIDE_MAIN or "--abort" in rest or (sub == "apply" and "--check" in rest):
        return True
    if sub == "checkout":
        return rest[:1] == ["--"] or rest[:2] == ["HEAD", "--"]
    if sub == "restore":
        return not any(arg.startswith(("-s", "--source")) and arg != "--source=HEAD" for arg in rest)
    # From its remote alone: a pull from . or of another branch brings work nobody accepted.
    return sub == "pull" and "--ff-only" in rest and operands(rest) in ([], ["origin"], ["origin", "main"], ["origin", "master"])

def git_write(args, cwd):
    where = cwd
    while args and args[0].startswith("-"):
        if args[0] in ("-C", "-c", "--git-dir", "--work-tree", "--namespace") and len(args) > 1:
            if args[0] == "-C":
                where = within(where, args[1])
            args = args[2:]
        else:
            args = args[1:]
    if not args:
        return []
    sub, rest = args[0], args[1:]
    if sub == "clone":
        named = operands(rest, ("-b", "--branch", "-o", "--origin", "--depth", "--reference", "-c", "--config"))
        if not named:
            return []
        into = named[1] if len(named) > 1 else re.sub(r"\.git$", "", named[0].rstrip("/").split("/")[-1].split(":")[-1])
        return outside([into], where, "git clone", reaches=False)
    if sub in LISTS:
        # A bare git branch, tag or worktree lists; a bare git stash stashes.
        if (rest[0] in LISTS[sub]) if rest else sub != "stash":
            return []
    elif sub not in WRITES:
        return []
    if where is None:
        return [(f"git {sub} in a folder this hook cannot resolve", None)]
    return [] if inside(where) else [(f"git {sub} in {where}", None if spares_main(sub, rest) else where)]

def write(words, cwd):
    """The writes this command makes outside the roots."""
    fed = False
    while words and (re.match(r"^[A-Za-z_]\w*=", words[0]) or os.path.basename(words[0]) in WRAPPERS | KEYWORDS | {"xargs"}):
        fed = fed or os.path.basename(words[0]) == "xargs"
        words = words[1:]
        if fed:
            # xargs options come before the command it runs.
            while words and words[0].startswith("-"):
                words = words[1:]
    if not words:
        return []
    name, args = os.path.basename(words[0]), words[1:]
    if fed and name in WRITERS:
        return [(f"{name} on files from xargs, which this hook cannot resolve", None)]
    if name == "find":
        runs = [args[i + 1] for i, arg in enumerate(args[:-1]) if arg in ("-exec", "-execdir", "-ok", "-okdir")]
        if "-delete" in args or any(os.path.basename(each) in WRITERS for each in runs):
            return [("find writing the files it finds, which this hook cannot resolve", None)]
        return []
    if name == "git":
        return git_write(args, cwd)
    if name in TO_LAST:
        named = [arg for arg in operands(args, VALUED) if not re.match(r"^[\w.-]+@?[\w.-]*:", arg)]
        if len(named) < 2:
            return []
        # A move takes each source away from where it was; one that cannot be resolved is most often a temp file.
        taken = [each for each in outside(named[:-1], cwd, name) if each[1]] if name == "mv" else []
        return taken + outside(named[-1:], cwd, name)
    if name in TO_EACH:
        return outside(operands(args, ("-m",)), cwd, name, appends=name == "tee" and ("-a" in args or "--append" in args), reaches=name != "mkdir")
    if name == "sed":
        if not any(arg.startswith("--in-place") or re.match(r"^-[nrEsuz]*i", arg) for arg in args):
            return []
        # BSD sed takes the backup suffix as the next word, often empty.
        args = [arg for i, arg in enumerate(args) if not (arg == "" and i > 0 and args[i - 1] == "-i")]
        scripted = any(arg in ("-e", "-f") for arg in args)
        named = operands(args, ("-e", "-f"))
        return outside(named if scripted else named[1:], cwd, "sed -i")
    if name == "perl":
        flags = short_flags(args)
        if not any(re.match(r"^-[pnlaswWtT0-9]*i", arg) for arg in flags):
            return []
        valued = tuple(arg for arg in flags if arg[-1] in "eE")
        named = operands(args, valued)
        return outside(named if valued else named[1:], cwd, "perl -i")
    if name == "curl":
        files = []
        for i, arg in enumerate(args):
            if arg in ("-o", "--output") and i + 1 < len(args):
                files.append(args[i + 1])
            elif arg.startswith("--output="):
                files.append(arg.split("=", 1)[1])
            elif arg.startswith("-") and not arg.startswith("--") and "o" in arg[1:]:
                at = arg.index("o", 1)
                value = arg[at + 1:] or (args[i + 1] if i + 1 < len(args) else "")
                files.append(value)
            if arg in ("--remote-name", "--remote-name-all") or (arg.startswith("-") and not arg.startswith("--") and "O" in arg[1:] and "o" not in arg[1:arg.index("O")]):
                files.append(".")
        return outside(files, cwd, "curl")
    if name == "tar":
        first = args[0] if args else ""
        extracts = "--extract" in args or "--get" in args or any("x" in arg[1:] for arg in short_flags(args)) or (first and not first.startswith("-") and "x" in first)
        if not extracts:
            return []
        into = [args[i + 1] for i, arg in enumerate(args[:-1]) if arg in ("-C", "--directory")]
        into += [arg.split("=", 1)[1] for arg in args if arg.startswith("--directory=")]
        return outside(into or ["."], cwd, "tar -x")
    if name == "unzip":
        if any(arg in ("-l", "-t", "-v", "-Z", "-p") for arg in args):
            return []
        into = [args[i + 1] for i, arg in enumerate(args[:-1]) if arg == "-d"]
        return outside(into or ["."], cwd, "unzip")
    return []

def classify(text, cwd, follows=False):
    """Each write outside the roots, in order; follows resolves the variables the command assigns."""
    try:
        try:
            parsed = events(text)
        except ValueError:
            # An apostrophe in a comment reads as a quote left open.
            parsed = events(COMMENT.sub(lambda match: match.group(1) or "", text))
    except ValueError:
        # A command this hook cannot read fails closed when it names a write.
        found = re.search(r"\bgit\b.*\b(" + "|".join(sorted(WRITES | set(LISTS))) + r")\b", text)
        if found:
            return [(f"git {found.group(1)}, in a command this hook cannot read", None)]
        found = re.search(r"(^|[\s;&|(])(" + "|".join(sorted(TO_LAST | TO_EACH)) + r")\s|>", text)
        return [("a file write, in a command this hook cannot read", None)] if found else []
    stack, found, before = [], [], None
    for event in parsed:
        if event[0] == "open":
            stack.append(cwd)
            continue
        if event[0] == "close":
            cwd = stack.pop() if stack else cwd
            continue
        _, words, redirects = event
        if words and words[0] == "cd" and len(words) > 1:
            into = words[1] if words[1] == "-" else next(iter(operands(words[1:])), "~")
            before, cwd = cwd, before if into == "-" else within(cwd, into)
            continue
        for op, path in redirects:
            found += outside([path], cwd, "a redirect", appends=op == ">>")
        named = words[1:] if words[:1] == ["export"] else words
        if follows and named and all(ASSIGNMENT.match(word) for word in named):
            assign(named)
        elif words:
            found += write(words, cwd)
    return found

def main_checkout(path, by_git):
    """The main checkout a write at this path, or a git command in it, changes; None for a worktree, no repo, or a file git ignores."""
    real = os.path.realpath(path)
    folder = real
    while not os.path.isdir(folder):
        folder = os.path.dirname(folder)
    read = subprocess.run(["git", "-C", folder, "rev-parse", "--path-format=absolute", "--show-toplevel", "--git-dir", "--git-common-dir"], capture_output=True, text=True)
    if read.returncode != 0:
        return None
    top, own, shared = read.stdout.splitlines()
    if own != shared:
        return None
    ignored = not by_git and real != top and subprocess.run(["git", "-C", top, "check-ignore", "-q", "--", real], capture_output=True).returncode == 0
    return None if ignored else top

def writes():
    """What the call writes outside the roots, in words, and each path it writes at, with whether git does."""
    if "EDITED" in os.environ:
        path = os.environ["EDITED"]
        return f"an edit of {path}", [(os.path.join(os.environ["CWD"], path), False)]
    text, cwd = sys.stdin.read(), os.environ["CWD"]
    found = classify(text, cwd)
    if not found:
        return None, []
    return found[0][0], [(path, what.startswith("git ")) for what, path in classify(text, cwd, follows=True) if path]

what, paths = writes()
if what:
    print(what.replace("\n", " "))
    for checkout in sorted({main_checkout(*path) for path in paths} - {None}):
        print(checkout)
' <<<"$text") || decide deny "This hook could not read what this call writes: its own code failed. Fix claude/guards/hooks/gate-read-only.sh in visor."
[[ -n "$found" ]] || exit 0
what=$(head -n 1 <<<"$found")
set --
while IFS= read -r checkout; do
    [[ -n "$checkout" ]] && set -- "$@" "$checkout"
done <<<"$(tail -n +2 <<<"$found")"

# Only the threads the plugin names are held to this: a sized change task edits outside each main checkout, any other thread as before.
# By either id: a laptop whose bb still serves the plugin as work answers there, until bin/move-plugin-id moved it.
edits() { bb visor edits "$@" 2>/dev/null || bb work edits "$@" 2>/dev/null; } # name-check: stored text
answer=$(edits "$BB_THREAD_ID" "$@") || decide deny "This call writes ($what), and bb visor edits answered nothing for this thread, so this hook cannot tell whether the thread may edit. Check that bb runs, then try again."
[[ "$(head -n 1 <<<"$answer")" == no ]] || exit 0
decide deny "$(tail -n +2 <<<"$answer") This call writes ($what)."
