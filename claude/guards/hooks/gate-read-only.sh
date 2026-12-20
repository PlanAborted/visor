#!/usr/bin/env bash
# PreToolUse gate for the threads of the visor plugin that change no repo: an answer task (research,
# a question, a draft, a discussion), a mechanic task, a review of a colleague's pull request, and a change task
# until its intent is found and its steps are in force, or while it runs in a project's git checkout
# rather than a worktree of its own. They read repos and edit none: their notes
# and drafts go in the thread storage or the temp folder.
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
    what="an edit of $path"
    ;;
Bash)
    cmd=$(jq -r '.tool_input.command // ""' <<<"$input")
    # Only a command that names a writer or a redirect is read further.
    [[ "$cmd" =~ (^|[^[:alnum:]_-])(git|cp|rsync|mv|ditto|ln|install|mkdir|touch|rm|tee|sed|perl|curl|tar|unzip|find)([^[:alnum:]_-]|$)|\> ]] || exit 0
    cwd=$(jq -r '.cwd // ""' <<<"$input")
    # Heredoc bodies are text, not commands.
    what=$(perl -0pe 's/<<-?[ \t]*([\x27"]?)(\w+)\1([^\n]*)\n.*?\n[ \t]*\2[ \t]*(\n|$)/$3\n/gs' <<<"$cmd" |
        ROOTS="$roots" CWD="$cwd" python3 -I -c '
import os, re, shlex, sys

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

def inside(path):
    path = os.path.normpath(path)
    return any(path == root or path.startswith(root + "/") for root in ROOTS)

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

def target(path, cwd):
    """A file a command writes, as an absolute path; None for a sink; a str starting with $ when it cannot be resolved."""
    path = os.path.expandvars(os.path.expanduser(path))
    if "$" in path or "`" in path or (cwd is None and not path.startswith("/")):
        return "$"
    if path in SINKS or path.startswith("/dev/fd/"):
        return None
    return os.path.normpath(os.path.join(cwd, path))

def outside(paths, cwd, what, appends=False):
    for path in paths:
        full = target(path, cwd)
        if full is None or (appends and full == APPEND_ONLY):
            continue
        if full == "$":
            return f"{what} to {path}, which this hook cannot resolve"
        if not inside(full):
            return f"{what} to {full}"
    return None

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

def git_write(args, cwd):
    where = cwd
    while args and args[0].startswith("-"):
        if args[0] in ("-C", "-c", "--git-dir", "--work-tree", "--namespace") and len(args) > 1:
            if args[0] == "-C":
                where = None if where is None else os.path.join(where, os.path.expandvars(os.path.expanduser(args[1])))
            args = args[2:]
        else:
            args = args[1:]
    if not args:
        return None
    sub, rest = args[0], args[1:]
    if sub == "clone":
        named = operands(rest, ("-b", "--branch", "-o", "--origin", "--depth", "--reference", "-c", "--config"))
        if not named:
            return None
        into = named[1] if len(named) > 1 else re.sub(r"\.git$", "", named[0].rstrip("/").split("/")[-1].split(":")[-1])
        return outside([into], where, "git clone")
    if sub in LISTS:
        # A bare git branch, tag or worktree lists; a bare git stash stashes.
        if (rest[0] in LISTS[sub]) if rest else sub != "stash":
            return None
    elif sub not in WRITES:
        return None
    if where is None or "$" in where:
        return f"git {sub} in a folder this hook cannot resolve"
    return None if inside(where) else f"git {sub} in {where}"

def write(words, cwd):
    """The write this command makes outside the roots, or None."""
    fed = False
    while words and (re.match(r"^[A-Za-z_]\w*=", words[0]) or os.path.basename(words[0]) in WRAPPERS | KEYWORDS | {"xargs"}):
        fed = fed or os.path.basename(words[0]) == "xargs"
        words = words[1:]
        if fed:
            # xargs options come before the command it runs.
            while words and words[0].startswith("-"):
                words = words[1:]
    if not words:
        return None
    name, args = os.path.basename(words[0]), words[1:]
    if fed and name in WRITERS:
        return f"{name} on files from xargs, which this hook cannot resolve"
    if name == "find":
        runs = [args[i + 1] for i, arg in enumerate(args[:-1]) if arg in ("-exec", "-execdir", "-ok", "-okdir")]
        if "-delete" in args or any(os.path.basename(each) in WRITERS for each in runs):
            return "find writing the files it finds, which this hook cannot resolve"
        return None
    if name == "git":
        return git_write(args, cwd)
    if name in TO_LAST:
        named = [arg for arg in operands(args, VALUED) if not re.match(r"^[\w.-]+@?[\w.-]*:", arg)]
        return outside(named[-1:], cwd, name) if len(named) > 1 else None
    if name in TO_EACH:
        return outside(operands(args, ("-m",)), cwd, name, appends=name == "tee" and ("-a" in args or "--append" in args))
    if name == "sed":
        if not any(arg.startswith("--in-place") or re.match(r"^-[nrEsuz]*i", arg) for arg in args):
            return None
        # BSD sed takes the backup suffix as the next word, often empty.
        args = [arg for i, arg in enumerate(args) if not (arg == "" and i > 0 and args[i - 1] == "-i")]
        scripted = any(arg in ("-e", "-f") for arg in args)
        named = operands(args, ("-e", "-f"))
        return outside(named if scripted else named[1:], cwd, "sed -i")
    if name == "perl":
        flags = short_flags(args)
        if not any(re.match(r"^-[pnlaswWtT0-9]*i", arg) for arg in flags):
            return None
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
            return None
        into = [args[i + 1] for i, arg in enumerate(args[:-1]) if arg in ("-C", "--directory")]
        into += [arg.split("=", 1)[1] for arg in args if arg.startswith("--directory=")]
        return outside(into or ["."], cwd, "tar -x")
    if name == "unzip":
        if any(arg in ("-l", "-t", "-v", "-Z", "-p") for arg in args):
            return None
        into = [args[i + 1] for i, arg in enumerate(args[:-1]) if arg == "-d"]
        return outside(into or ["."], cwd, "unzip")
    return None

def classify(text, cwd):
    try:
        parsed = events(text)
    except ValueError:
        # A command this hook cannot read fails closed when it names a write.
        found = re.search(r"\bgit\b.*\b(" + "|".join(sorted(WRITES | set(LISTS))) + r")\b", text)
        if found:
            return f"git {found.group(1)}, in a command this hook cannot read"
        found = re.search(r"(^|[\s;&|(])(" + "|".join(sorted(TO_LAST | TO_EACH)) + r")\s|>", text)
        return "a file write, in a command this hook cannot read" if found else None
    stack = []
    for event in parsed:
        if event[0] == "open":
            stack.append(cwd)
            continue
        if event[0] == "close":
            cwd = stack.pop() if stack else cwd
            continue
        _, words, redirects = event
        if words and words[0] == "cd" and len(words) > 1:
            went = os.path.expandvars(os.path.expanduser(words[1]))
            cwd = None if cwd is None or "$" in went or "`" in went else os.path.join(cwd, went)
            continue
        for op, path in redirects:
            found = outside([path], cwd, "a redirect", appends=op == ">>")
            if found:
                return found
        found = write(words, cwd) if words else None
        if found:
            return found
    return None

print(classify(sys.stdin.read(), os.environ["CWD"]) or "")
')
    [[ -n "$what" ]] || exit 0
    ;;
*) exit 0 ;;
esac

# Only the threads the plugin names are held to this: a sized change task, or any other thread, edits as before.
# By either id: a laptop whose bb still serves the plugin as work answers there, until bin/move-plugin-id moved it.
edits() { bb visor edits "$1" 2>/dev/null || bb work edits "$1" 2>/dev/null; } # name-check: stored text
answer=$(edits "$BB_THREAD_ID") || decide deny "This call writes ($what), and bb visor edits answered nothing for this thread, so this hook cannot tell whether the thread may edit. Check that bb runs, then try again."
[[ "$(head -n 1 <<<"$answer")" == no ]] || exit 0
decide deny "$(tail -n +2 <<<"$answer") This call writes ($what)."
