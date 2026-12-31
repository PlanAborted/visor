#!/usr/bin/env bash
# PreToolUse gate on Bash: a command that waits for the user's yes never runs from a session's shell.
# Three kinds wait, each for its reason:
#   a real system   a mistake there is not undone by a revert (working rules §1, real systems run
#                   on the user's go)
#   an outward write words posted in the name of the user (working rules §0, nothing leaves this
#                   laptop unless the user asked)
#   the user's word a write by hand to the visor plugin's tasks or decision record would forge the
#                   user's decisions, which the plugin, the chief and this hook act on
# In bb the yes is the user's typed ask or a press. An asked act: the user's typed words name the act and fix each
# value of its command, and the visor plugin's visor_act or visor_chief_act runs it on the thread's host with no card, then
# reads it back. A press: the session calls visor_go with the exact command, the user presses Go on its card, and
# the plugin runs that command in the thread's bb terminal, which carries no BB_THREAD_ID. Either way the session
# never runs it, so this hook never allows. visor_go asks this hook first and refuses a card for a command it passes,
# but for a script file, sudo or git, which it does not judge alone. A button of the visor plugin (an answer, an
# approval, a merge, a post) is the user's to press in its pane: a session never presses one, on a Go or not.
# Outside bb (no BB_THREAD_ID) it answers ask, so the terminal prompts.
# With --asked it decides nothing and prints the class of the command, for the plugin's runner of an asked act: pass
# (a session runs it itself), asked:<what> (the typed words can be its yes), press:<what> (a one-way act, only a press
# is its yes whatever the words say), or state:<what> (the laptop is not ready). The one-way acts: a merge or a move
# of main, a deploy, a migrate, seed, backfill or --apply on a real environment, a loss of data (delete, archive,
# close, a force push, a branch delete), IAM, sign-in, a secret, billing or a purchase, an aws write outside
# a dev account the policy names (its profile does not say whether it reaches prod), Slack, and a write to the visor
# plugin's record. A git write is one too there, as the runner carries no thread for the guards on git.
#
# What waits, at command position, wherever the shell can run it: after a shell keyword (do, then, else, if, while, !,
# {, case), in a function, a subshell or a substitution ("$(...)", backticks, <(...)), after a redirect or a line
# continuation, on the first line of a heredoc, and behind a wrapper (sudo, env, timeout, npx, pnpm exec, sh -c, eval,
# trap, bb terminal create|run|send) too:
#   aws            but help, --version, configure, sso login|logout, and reads (describe-, list-, get-, ...,
#                  logs start-query) on any account, but a read of client data (s3api get-object,
#                  select-object-content, s3 cp or sync from a bucket), which keeps its Go; a read that changes state (sqs receive-message
#                  hides the message) is no read and waits; on
#                  a dev account (every --profile is one the policy's awsDevProfiles names) it passes too,
#                  but for a delete or a loss of data (delete-, remove-, terminate-, rm, rb,
#                  mv, --delete, a lifecycle, a retention, --no-deletion-protection), a purchase, and IAM,
#                  sign-in, resource sharing, Organizations and billing, which keep their Go. AWS_PROFILE
#                  alone does not prove dev: credentials in the environment win over it, and --profile wins
#                  over them. A command that names AWS_CONFIG_FILE or AWS_SHARED_CREDENTIALS_FILE does not
#                  prove dev either, as those files can point the profile at another account.
#   op             but help, --version, whoami, read, signin, and <noun> list|get
#   varlock run    (it loads an environment this hook cannot read)
#   a SQL client   (mysql, psql, ...) whose words name prod, production, staging, stg or preprod: it reads client data
#   a deploy       a deploy subcommand (cdk deploy), cdk destroy, or a package script whose name holds
#                  deploy; a cdk deploy on a dev account (as for aws above) passes
#   a migrate, seed or backfill that names prod, production, staging, stg or preprod, and a script run with
#                  --apply that names one (deploy-prod.sh --apply, set-values.sh prod --apply, TARGET=prod)
#   an account setup script the policy's accountSetupScripts names, run with --apply on any account:
#                  IAM, Organizations and billing keep their Go; their dry runs pass
#   acli, gh, trelly   a write in the name of the user: a ticket, a comment, a pull request, a card,
#                  gh api with a write method or fields; their reads (view, list, search, get) pass, and
#                  trelly cards comment, add-attachment and move on a card bb visor own-card names (the task's
#                  own card where createTicket is set, on the user's standing yes), and gh workflow run of
#                  a workflow the policy's deployWorkflows names, on main, on its repo by -R, GH_REPO or
#                  every remote of the checkout, on the user's standing yes, and gh run rerun <id>
#                  [--failed] -R <owner/repo> of a run whose head is the branch of an open pull request the
#                  task opened (bb visor show), in that repo, on the user's standing yes; the hook reads the
#                  run and the pull request with gh api, and a task, run or pull request it cannot read in
#                  10 seconds waits.
#                  A rerun is no proof: a flake is still fixed at its cause (ENGINEERING.md, No rerun loops)
#   jira-sprint    with --move (a sprint move, which acli lacks); its read passes
#   jira-field     with --set (a custom field such as story points, which acli refuses); its read and a
#                  --set with --dry-run pass
#   bb visor        but its reads (show, edits, records, ...; chief, chief words and chief claims), card, which creates a
#                  new card (the task's own, or --new) in a folder that sets createTicket on the user's
#                  standing yes, describe-card, which writes the task's own card's description on the
#                  same yes, and card-steps, which writes its steps as the Steps checklist on that card,
#                  and its help (bb visor help, -h or --help on any command), which prints the usage and acts
#                  on nothing; as bb plugin run visor too
# What is never a session's, anywhere in the command, heredoc bodies included: a read of the Slack bridge's tokens
# (bb-work-slack, user-token, app-token) or a network call naming slack.com, which would post or read as the user
# with no press (a link to slack.com counts as a call, unless every command only handles text, as echo, cat and git
# commit do, and no network tool is named before it); and a visor plugin rpc method but its reads, by
# bb plugin rpc call or by its address (/plugins/visor/rpc/<method>). Both are a session's on the practice
# bb (bin/practice-bb: port 38990, 38992, or a port it claims in 39000-39198), which holds no decision of the user's.
# What is the user's alone in bb: a close, stop, restart or send by any session on a Go terminal whose end the task of
# its thread does not record (bb terminal show, bb visor show), as its command still runs and may wait on the user's
# answer. A terminal word the hook cannot name, and a terminal or task it cannot read in 10 seconds, refuse it too.
# After the end a session may close it.
# What hides a session from the guards that read its thread (the record guard of bb visor, the guard on
# visor's main, gate-read-only.sh), refused in bb: an emptied or unset BB_THREAD_ID (env -u, env -i,
# unset, export -n), and a git write in a bb terminal, which carries no thread.
# What the laptop is not ready for, refused first, in and outside bb, with the one command that fixes it:
#   aws, cdk       an SSO profile whose login is gone: no cached token, or an expired one that sts cannot
#                  renew (aws sso login --profile <p>); a token with time left passes with no network call
#   op but reads,  the 1Password app is not running, or its CLI cannot reach it (op account list fails):
#   varlock run    open or restart 1Password at the Mac. A varlock run needs it only when the env files varlock loads
#                  from its folder name 1Password in every environment (varlock_stores.py reads them). Any other
#                  store, no store, and files that cannot be read refuse nothing here: the card names them instead
#
# The user's own standing yeses come from the policy file, ~/.claude/bb-policy.json (awsDevProfiles,
# accountSetupScripts, deployWorkflows): with no file none passes, and a file that cannot be read refuses every
# command, in and outside bb.
#
# It guards against a session's honest shortcut around a refusal, not against deliberate evasion. The known holes: a
# script file that makes the call, since this hook reads only the command typed (named in WORKFLOW.md), a script a shell
# reads from its input or from what a command prints (bash <<EOF, echo ... | sh, eval "$(...)"), find -exec, and a command whose name is a variable.
# Silent (exit 0) whenever nothing matches.
set -uo pipefail

# --asked: print the class of the command, for the visor plugin's runner of an act the user's typed words asked for.
# --stores: print the password stores the op and varlock commands in the text need, as JSON, for the words of the plugin's Go card.
mode=hook
[[ "${1:-}" == --asked ]] && mode=asked
[[ "${1:-}" == --stores ]] && mode=stores
hooks="$(cd "$(dirname "$0")" && pwd -P)"
input=$(cat)
[[ "$(jq -r '.tool_name // ""' <<<"$input")" == Bash ]] || exit 0
cmd=$(jq -r '.tool_input.command // ""' <<<"$input")
cwd=$(jq -r '.cwd // ""' <<<"$input")

decide() {
    jq -n --arg d "$1" --arg r "$2" '{hookSpecificOutput: {hookEventName: "PreToolUse", permissionDecision: $d, permissionDecisionReason: $r}}'
    exit 0
}

# The classifier prints what waits, as go:<what> (a yes runs it) or press:<what> (the user's button), or nothing.
what=$(GATE_RAW="$cmd" GATE_CWD="$cwd" GATE_MODE="$mode" GATE_HOOKS="$hooks" python3 -I -c '
import configparser, datetime, hashlib, json, os, re, subprocess, sys, time

ASSIGN = re.compile(r"^[A-Za-z_]\w*(\[[^\]]*\])?\+?=")
HELP = {"help", "--help", "-h", "--version"}
FLAGS = {"--debug", "--no-verify-ssl", "--no-paginate", "--no-sign-request", "--no-cli-pager",
         "--cli-auto-prompt", "--no-cli-auto-prompt", "--reveal", "--raw", "--no-newline", "--force",
         "--attach", "--json", "--enter", "--stdin", "--fresh", "--pretty"}
WRAPPERS = {"sudo", "env", "time", "nohup", "exec", "command", "nice", "xargs", "npx", "bunx", "timeout",
            "noglob", "nocorrect", "builtin", "repeat"}
# The wrappers whose first word is a count or a time, not the command.
COUNTED = {"timeout", "repeat"}
# The options of a wrapper that take a value, so the word after them is not the command.
VALUED = {"env": {"-u", "--unset", "-C", "--chdir", "-P"}, "sudo": {"-u", "-g", "-U", "-C", "-h", "-p", "-r", "-t", "-D"},
          "nice": {"-n"}, "xargs": {"-I", "-J", "-L", "-n", "-P", "-R", "-S", "-s", "-E"}, "timeout": {"-s", "-k"}}
RUNNERS = {"npm", "pnpm", "yarn", "bun"}
READERS = {"grep", "rg", "echo", "printf", "cat", "ls", "find", "git", "man", "which", "type", "jq",
           "sed", "awk", "head", "tail", "less", "wc", "sort", "diff", "pgrep"}
AWS_READ = re.compile(r"^(describe|list|get|head|filter|lookup|search|scan|query|batch-get|tail|ls|wait)(-|$)")
# Reads by a verb AWS_READ does not know: a CloudWatch Logs Insights query starts, then its results are read by get-.
AWS_READ_CALLS = {("logs", "start-query"), ("logs", "stop-query")}
# Reads of client data keep their Go on any account: an object in S3 holds client files.
CLIENT_DATA = {("s3api", "get-object"), ("s3api", "select-object-content"), ("s3api", "get-object-torrent")}
# aws s3 cp and sync read an object when a bucket is their source, the first of their two paths.
S3_COPIES = {"cp", "sync"}
# The SQL clients: a query on a real environment reads client data, so it waits for the Go.
SQL_CLIENTS = {"mysql", "mariadb", "mysqlsh", "mycli", "psql", "pgcli"}
# The services that keep their Go on dev, matched as a name or its prefix (iam-rolesanywhere, sso-admin).
DEV_KEEPS_GO = re.compile(r"^(iam|sts|sso|signin|identitystore|ram|organizations|account|budgets|ce|cur|billing|"
                          r"freetier|invoicing|savingsplans|marketplace)")
DEV_LOSS = re.compile(r"^(delete|remove|terminate|schedule-key-deletion|purchase|disable-key|put-bucket-lifecycle|"
                      r"put-lifecycle|put-bucket-versioning|put-retention-policy)(-|$)|^(rb|rm|mv)$")
DEV_LOSS_FLAGS = {"--delete", "--no-deletion-protection"}
# A token with less time left than this may expire before the command reaches AWS, so it counts as expired.
SSO_MARGIN_SECONDS = 60
# sts answers in about a second; a hook that waits longer stalls every aws command of a session with no network.
SSO_RENEW_TIMEOUT_SECONDS = 15
# op account list answers in well under a second when the CLI reaches the app; a hung app stalls the command anyway.
OP_REACH_TIMEOUT_SECONDS = 10
DEV_FILES = re.compile(r"AWS_(CONFIG_FILE|SHARED_CREDENTIALS_FILE)")
DEPLOY = re.compile(r"(^|[:_-])deploy([:_-]|$)")
CHANGE = re.compile(r"migrat|seed|backfill", re.I)
APPLY = "--apply"
REAL_ENV = re.compile(r"(^|[^a-z])(prod|production|staging|stg|preprod)([^a-z]|$)", re.I)
# What the visor plugin lets a session read; every other command or method writes or presses for the user.
WORK_READS = {"show", "edits", "wrote", "part", "records", "looks", "reviews", "goals", "refresh", "comments", "context", "pr-facts", "acts", "typed", "own-card", "design"}
# What asks the visor plugin for its usage, which it prints with no act (kernel/cli.ts, registerCli).
WORK_HELP = {"--help", "-h"}
# What the visor plugin writes on the standing yes of the user for cards where createTicket is set.
WORK_CARD_WRITES = {"card", "describe-card", "card-steps"}
RPC_READS = {"task_get", "tasks_all", "config", "answer_document", "storage_root", "repo_changes", "task_repos",
             "records_all", "reviews_list", "chief_get", "pulls_refresh"}
# The plugin by either id: a laptop whose bb still serves it as work, until bin/move-plugin-id moved its records, is held
# the same. Its reads go to visor first, then work.
PLUGIN_IDS = ("visor", "work")  # name-check: stored text
RPC_ADDRESS = re.compile(r"(\S*)/plugins/(?:" + "|".join(PLUGIN_IDS) + r")/rpc/(\w+)")
# A read of the Slack tokens, by their keychain item or account, or a network call that names Slack, in any case. The
# scheme of a link (https://) is no call: http and https are the commands of httpie.
SLACK = re.compile(r"find-generic-password[^|;&\n]*(bb-work-slack|user-token|app-token)|\b(curl|wget|xh|https?(?!://)|fetch|requests|urllib|axios|got)\b[^|;&]*slack\.com", re.I)
# A link to Slack, which only a command that handles text alone may hold.
SLACK_LINK = re.compile(r"\bhttps?://[^|;&]*slack\.com", re.I)
# The commands that only print, store or search the text they are given: none runs it, and none opens a link in it.
TEXT_COMMANDS = {"echo", "printf", "cat", "tee", "grep", "head", "tail", "wc", "ls", "mkdir", "cd", ":"}
GIT_TEXT = {"add", "commit"}
PRACTICE = re.compile(r":(3899[02]|39[01]\d\d)(\D|$)")
GIT_READS = {"status", "log", "diff", "show", "rev-parse", "ls-files", "ls-tree", "blame", "describe", "grep", "shortlog",
             "cat-file", "for-each-ref", "merge-base", "fetch", "version", "help"}
HIDE = "hide:the thread of the session (BB_THREAD_ID)"
# What posts in the name of the user: a ticket, a pull request, a card. Each tool fails closed: a command whose verb is
# not named here as a read waits for the Go. The verb is read by its place, never searched for among the arguments.
ACLI_LOCAL = {"auth", "config", "help"}
ACLI_READS = {"view", "search", "get", "type", "visibility"}
# acli <product> <noun> [<sub-noun>] <verb>: these nouns take a verb of their own.
ACLI_SUBNOUNS = {"comment", "link", "attachment", "watcher"}
# gh <noun> [<sub-noun>] <verb>.
GH_SUBNOUNS = {"deploy-key", "autolink", "ruleset"}
# The writes a standing yes of the user covers on the own card of a task, as bb visor own-card names it.
OWN_CARD_WRITES = {"comment", "add-attachment", "move"}
TRELLY_READS = {"get", "list", "search", "me", "url", "use", "auth", "login", "logout", "setup", "install", "ui", "help"}
# The verbs of trelly <group> --help that only list what a board, list, card or workspace holds.
TRELLY_LISTS = {"boards", "lists", "cards", "comments", "attachments", "members", "labels", "actions", "custom-fields"}
GH_LOCAL = {"auth", "help", "version", "completion", "config", "alias", "extension", "search", "browse", "status"}
GH_READS = {"view", "list", "ls", "status", "checks", "diff", "watch", "download", "clone", "checkout"}
# Opening and merging a pull request are cards of the visor plugin: it records them, moves the tickets and checks the merge.
GH_PLUGIN = {("pr", "create"), ("pr", "merge")}
GH_WRITE_METHODS = {"POST", "PATCH", "PUT", "DELETE"}
GH_FIELDS = {"-f", "-F", "--field", "--raw-field", "--input"}
DEPLOY_OPTIONS = re.compile(r"^(-R|--repo|-r|--ref)(=(.*))?$")
# A rerun of the checks of a pull request the task opened, on the standing yes of the user: CI that failed outside the diff
# reruns with no Go. Only an open pull request counts, read from the record of the task, never from the branch name alone.
RERUN_REPO = re.compile(r"^(-R|--repo)(=(.*))?$")
RERUN_FLAGS = {"--failed"}
TASK_PULL = re.compile(r"^https://github\.com/([\w.-]+/[\w.-]+)/pull/(\d+)$")
OPEN_PULLS = {"open", "draft"}
# The time all the reads of one check share (a rerun, a running Go): bb visor show and gh api answered in 1.9 s together
# (2026-12-10). It stays under the 15 s timeout of the hook in settings.json, past which Claude Code runs the command with
# no answer.
READ_BUDGET_SECONDS = 10
# The bb terminal commands that end a terminal or type into it, and the option of send that takes a value.
TERMINAL_TAKEOVERS = {"close", "stop", "restart", "send"}
TERMINAL_VALUED = {"--text"}
# A bb terminal id, as bb writes it; any other word is one this hook cannot name.
TERMINAL_ID = re.compile(r"term_[a-z0-9]+")
# The statuses of a bb terminal that has not exited: only such a terminal can still run a Go command.
LIVE_TERMINAL = {"running", "starting"}
POLICY_PATH = os.path.expanduser("~/.claude/bb-policy.json")

def load_policy():
    """The standing yeses of the policy file of the user: no file holds none, and one that cannot be read is an error."""
    try:
        with open(POLICY_PATH) as f:
            policy = json.load(f)
    except FileNotFoundError:
        policy = {}
    except (OSError, ValueError) as e:
        return set(), set(), set(), f"state:the policy file {POLICY_PATH} cannot be read ({e}). Fix: correct the file"
    def dicts(value):
        if not isinstance(value, list) or not all(isinstance(v, dict) for v in value):
            raise TypeError
        return value
    def names(value):
        if not isinstance(value, list) or not all(isinstance(v, str) for v in value):
            raise TypeError
        return set(value)
    try:
        # The dev accounts: the standing yes of the user covers a deploy, a redeploy, a migrate and a seed there.
        profiles = names(policy.get("awsDevProfiles", []))
        # Account setup scripts: with --apply they write IAM, sign-in, Organizations or billing, which keep their Go on
        # every account, dev included. Their dry runs pass.
        setup = names(policy.get("accountSetupScripts", []))
        # Deploy workflows started on main on the standing yes of the user: each runs only on main, and an ask of the
        # user starts it, so no Go card waits.
        deploys = {(repo, w) for d in dicts(policy.get("deployWorkflows", []))
                   for repo in names([d["repo"]]) for w in names(d["workflows"])}
    except (AttributeError, KeyError, TypeError):
        return set(), set(), set(), f"state:the policy file {POLICY_PATH} does not have the shape the hook reads. Fix: correct the file"
    return profiles, setup, deploys, None

DEV_PROFILES, ACCOUNT_SETUP, DEPLOYS, POLICY_ERROR = load_policy()
# A one-way act keeps its press even when the typed words of the user ask for it (oneway:<what>): a revert does not undo
# it, it loses data, it holds a secret or a sign-in, or it forges the record. Each site that knows the shape of a command
# says so; for a session the kind waits for the Go as go does.
ASKED = os.environ.get("GATE_MODE") == "asked"
# The plugin asks which password stores the whole command needs. No app is looked for: the press asks for that.
STORES = os.environ.get("GATE_MODE") == "stores"
# A command that names op or varlock anywhere, a command substitution and a heredoc body included.
NAMES_OP = re.compile(r"(?:^|[\s;&|(\"\x27`]|bin/)op\s")
NAMES_VARLOCK = re.compile(r"(?:^|[\s;&|(\"\x27`]|bin/)varlock(?:\s|/auto-load)")
# The shell keywords a command can follow, and the words that end a command wherever they stand: function f {, [[ a ]] {.
OPENERS = {"do", "then", "else", "elif", "if", "while", "until", "!", "coproc", "time"}
ENDERS = {"{", "}", "]]"}
# The first and third word of a header that ends with no separator: for x do, case x in.
HEADERS = {("for", "do"), ("select", "do"), ("case", "in")}
# A redirect, and its target when no blank stands between them; <( and >( are substitutions.
REDIRECT = re.compile(r"(?s)(?:\d+|\{\w+\})?(?:&>>?|<<<|<>|[<>]&|>\||>>|[<>])(?!\()(.*)")
BACKTICKS = re.compile(r"(?s)`((?:[^`\\]|\\.)*)`")
ANSI_QUOTED = re.compile(r"(?s)\$\x27((?:[^\x27\\]|\\.)*)\x27")
ANSI_ESCAPES = {"n": "\n", "t": "\t", "r": "\r"}
# A heredoc from its << to the line that closes it. A command can go on in the rest of the first line: cat <<EOF | sort.
HEREDOC = re.compile(r"(?m)(?<!<)<<(?!<)-?[ \t]*(?P<quote>[\x27\"\\]?)(?P<end>\w+)[\x27\"]?(?P<rest>(?:\\\n|[^\n])*)\n"
                     r"(?P<body>(?s:.*?))^[ \t]*(?P=end)[ \t]*(?:\n|\Z)")
# The options of a package runner that run the command in another folder, which this hook does not look for.
MOVES = {"--filter", "-F", "-C", "--dir", "--prefix", "--cwd", "-w", "--workspace", "-r", "--recursive"}
# The verbs of acli, gh and trelly that lose what they act on.
LOSS = re.compile(r"^(delete|remove|rm|archive|close|destroy|purge|transfer|terminate)(-|$)")
# What signs in to GitHub or holds a secret there.
GH_SECRETS = {"secret", "ssh-key", "gpg-key", "deploy-key"}
# A gh api path that merges, moves main or master, or writes a secret, a key or a branch protection.
GH_MAIN_MOVE = re.compile(r"/merges?(/|$)|/heads/(main|master)(/|$)|/(secrets|keys|protection)(/|$)")
# A workflow that ships: its name says it deploys, releases or promotes.
GH_SHIPS = re.compile(r"deploy|release|promote", re.I)
# A graphql mutation that merges, deletes, closes, archives or transfers.
GRAPHQL_LOSS = re.compile(r"(merge|delete|remove|close|archive|transfer)", re.I)

def quoted(text, i, out):
    """A double-quoted string from the character after its quote: its text, and where the text after it starts."""
    value = ""
    while text[i:i + 1] != "\"":
        if i >= len(text):
            raise ValueError("no closing quote")
        part, i = piece(text, i, out, True)
        value += part
    return value, i + 1

def piece(text, i, out, in_quotes=False):
    """The text at i that the shell takes as one: an escape, a quoted string, a substitution, or one character; and where
    the text after it starts. The commands of a substitution go to out, between the marks of a subshell."""
    c, two = text[i], text[i:i + 2]
    if c == "\\":
        kept = "\\" if in_quotes and two[1:] not in tuple("\"\\$`\n") else ""
        return kept + two[1:].replace("\n", ""), i + 2
    if two == "$(" or two in ("<(", ">(") and not in_quotes:
        out.append(["("])
        end = read(text, i + 2, out, True)
        out.append([")"])
        return text[i:end], end
    if c == "`":
        m = BACKTICKS.match(text, i)
        if not m:
            raise ValueError("no closing backtick")
        out.append(["("])
        read(re.sub(r"\\([`\\$\"])" if in_quotes else r"\\([`\\$])", r"\1", m.group(1)), 0, out, False)
        out.append([")"])
        return m.group(), m.end()
    if in_quotes:
        return c, i + 1
    if c == "\"":
        return quoted(text, i + 1, out)
    if c == "\x27":
        end = text.index("\x27", i + 1)
        return text[i + 1:end], end + 1
    if two == "$\x27":
        m = ANSI_QUOTED.match(text, i)
        if not m:
            raise ValueError("no closing quote")
        return re.sub(r"(?s)\\(.)", lambda e: ANSI_ESCAPES.get(e.group(1), e.group(1)), m.group(1)), m.end()
    if two == "${":
        value, i = two, i + 2
        while text[i:i + 1] != "}":
            if i >= len(text):
                raise ValueError("no closing brace")
            part, i = piece(text, i, out)
            value += part
        return value + "}", i + 1
    return c, i + 1

def read(text, i, out, inner):
    """Adds to out each command of text from i, as its words from its command position: past the shell keywords and the
    redirects before it. With inner, it stops at the unmatched ")" of a substitution. Returns where it stopped."""
    words, word, bare, target, opened = [], None, True, False, []

    def end_word():
        nonlocal word, bare, target
        w, plain, word, bare = word, bare, None, True
        if w is None:
            return
        if target:
            target = False
            return
        redirect = REDIRECT.match(w) if all(ASSIGN.match(x) or os.path.basename(x) in WRAPPERS for x in words) else None
        if redirect:
            target = not redirect.group(1)
            return
        if plain and w in ENDERS:
            end_command()
            return
        if plain and not words:
            # An option here belongs to the keyword before it: time -p.
            if w in OPENERS or w.startswith("-"):
                return
            if w == "case":
                opened.append(w)
            elif w == "esac" and opened[-1:] == ["case"]:
                opened.pop()
        words.append(w)
        if plain and len(words) == 3 and (words[0], w) in HEADERS:
            end_command()

    def end_command():
        nonlocal words, target
        end_word()
        if words:
            out.append(words)
        words, target = [], False

    while i < len(text):
        c, before = text[i], text[i - 1:i]
        if c in " \t\r":
            end_word()
        elif c == "#" and word is None and (not before or before in " \t\n;&|"):
            end = text.find("\n", i)
            i = len(text) if end < 0 else end
            continue
        elif c == "{" and word is None and not words and not REDIRECT.match(text, i):
            # zsh opens a group with no blank after its brace: {ls;}.
            end_command()
        elif c == "(":
            end_command()
            opened.append(c)
            out.append([c])
        elif c == ")":
            end_command()
            if inner and not opened:
                return i + 1
            # The ")" after a pattern of a case closes no subshell.
            if opened[-1:] != ["case"]:
                out.append([c])
                opened = opened[:-1]
        elif c in ";\n" or c == "&" and before not in ("<", ">") and text[i + 1:i + 2] != ">" or c == "|" and before != ">":
            end_command()
        else:
            part, end = piece(text, i, out)
            bare = bare and part == text[i:end]
            if text[i:end] != "\\\n":
                word = (word or "") + part
            i = end
            continue
        i += 1
    end_command()
    if inner:
        raise ValueError("no closing parenthesis")
    return i

def commands(text, marks=False):
    """The commands of text, each as its words; with marks, a subshell also gives ["("] where it opens and [")"] where it closes."""
    out = []
    read(text, 0, out, False)
    return [words for words in out if marks or words not in (["("], [")"])]

def without_heredocs(text):
    """The text with no heredoc body, as a body is text and no command. The shell still runs the substitutions of a body
    whose delimiter has no quote, so these come after the text, as the words of a command that does nothing."""
    runs, m = [], HEREDOC.search(text)
    while m:
        if not m["quote"]:
            body, i = m["body"], 0
            while i < len(body):
                try:
                    _, end = piece(body, i, [], True)
                except ValueError:
                    end = len(body)
                if body[i] == "`" or body[i:i + 2] == "$(":
                    runs.append("\n: " + body[i:end])
                i = end
        text = text[:m.start()] + m["rest"] + "\n" + text[m.end():]
        m = HEREDOC.search(text, m.start())
    return text + "".join(runs)

def only_text(text):
    """Every command of text only handles text. One this hook cannot read, or does not know, may call a link."""
    try:
        return all(words[0] in TEXT_COMMANDS or words[0] == "git" and words[1:2] and words[1] in GIT_TEXT
                   for words in commands(text))
    except ValueError:
        return False

def positional(args):
    """The words that are not options or option values, up to --."""
    out, i = [], 0
    while i < len(args):
        a = args[i]
        if a == "--":
            break
        if a.startswith("--") and "=" not in a and a not in FLAGS and i + 1 < len(args) and not args[i + 1].startswith("-"):
            i += 2
            continue
        if not a.startswith("-"):
            out.append(a)
        i += 1
    return out

def option(args, name):
    for i, a in enumerate(args):
        if a == name and i + 1 < len(args):
            return args[i + 1]
        if a.startswith(name + "="):
            return a[len(name) + 1:]
    return None

def on_dev(args):
    """Every --profile the command names is a profile of the dev account, it names one, and no profile file is named."""
    if DEV_FILES.search(TEXT):
        return False
    profiles = [args[i + 1] for i, a in enumerate(args[:-1]) if a == "--profile"]
    profiles += [a[len("--profile="):] for a in args if a.startswith("--profile=")]
    return bool(profiles) and all(p in DEV_PROFILES for p in profiles)

def onepassword_gone():
    """state:<fix> when the 1Password app is closed, or its CLI cannot reach it, else None. A Go of such a command
    otherwise fails late, in the terminal the user pressed Go for."""
    if STORES:
        return None
    if subprocess.run(["pgrep", "-x", "1Password"], capture_output=True).returncode != 0:
        return "state:the 1Password app is not running. Fix: open 1Password at the Mac"
    try:
        reached = subprocess.run(["op", "account", "list"], capture_output=True, timeout=OP_REACH_TIMEOUT_SECONDS).returncode == 0
    except (OSError, subprocess.TimeoutExpired):
        reached = False
    return None if reached else "state:the 1Password CLI cannot reach the 1Password app. Fix: quit and open 1Password at the Mac"

def varlock_needs(args):
    """The password stores a varlock command needs, by the env files of its folder. This never raises: a crash of this
    hook prints nothing, which passes the command, so a reader that is missing or fails answers unread, which the card
    says."""
    try:
        sys.path.insert(0, os.environ["GATE_HOOKS"])
        import varlock_stores
        return varlock_stores.stores(args, CWD)
    except Exception:
        return [{"store": "unread", "name": None, "sure": True}]

def note_needs(needs):
    """Keep each need once for --stores: one that a command always has wins over one it has in some environments."""
    for need in needs:
        key = (need["store"], need["name"])
        NEEDS[key] = NEEDS.get(key, False) or need["sure"]

def sso_gone(args):
    """state:<fix> when the SSO login of the profile the command uses is gone, else None.
    A cached token with time left passes with no network call. An expired one renews through its refresh
    token, so the hook asks sts once and refuses only when that fails too."""
    profile = option(args, "--profile") or ASSIGNED.get("AWS_PROFILE") or os.environ.get("AWS_PROFILE") or "default"
    config = configparser.RawConfigParser()
    path = ASSIGNED.get("AWS_CONFIG_FILE") or os.environ.get("AWS_CONFIG_FILE") or "~/.aws/config"
    try:
        config.read(os.path.expanduser(path))
    except configparser.Error:
        return None
    section = "default" if profile == "default" else "profile " + profile
    if not config.has_section(section):
        return None
    session = config.get(section, "sso_session", fallback=None)
    key = session or config.get(section, "sso_start_url", fallback=None)
    if not key:
        return None
    fix = f"state:the SSO login of profile {profile} is gone. Fix: aws sso login --profile {profile}"
    cache = os.path.expanduser(f"~/.aws/sso/cache/{hashlib.sha1(key.encode()).hexdigest()}.json")
    try:
        with open(cache) as f:
            expires = json.load(f)["expiresAt"].replace("UTC", "Z").replace("Z", "+00:00")
        left = datetime.datetime.fromisoformat(expires) - datetime.datetime.now(datetime.timezone.utc)
    except (OSError, ValueError, KeyError):
        return fix
    if left.total_seconds() > SSO_MARGIN_SECONDS:
        return None
    try:
        renewed = subprocess.run(["aws", "sts", "get-caller-identity", "--profile", profile], capture_output=True,
                                 timeout=SSO_RENEW_TIMEOUT_SECONDS).returncode == 0
    except (OSError, subprocess.TimeoutExpired):
        renewed = False
    return None if renewed else fix

def visor_help(words, pos):
    """bb visor help [command], or -h or --help anywhere: the plugin prints the usage and runs nothing."""
    return pos[:1] == ["help"] or bool(WORK_HELP & set(words))

def visor(sub, args, practice):
    """bb visor <sub> <args>: a write by hand, or None for a read or the practice bb."""
    if practice or sub is None or sub in WORK_READS or sub in WORK_CARD_WRITES:
        return None
    if sub == "chief" and (not args or args[0] in ("words", "claims")):
        return None
    return "oneway:a write by hand to the visor plugin (bb visor " + " ".join([sub] + args[:1]) + ")"

def git_write(words):
    """A git command that may write: one not in GIT_READS."""
    while words and ASSIGN.match(words[0]):
        words = words[1:]
    if words and os.path.basename(words[0]) in WRAPPERS:
        name, rest = os.path.basename(words[0]), words[1:]
        while rest and (rest[0].startswith("-") or ASSIGN.match(rest[0])):
            rest = rest[2:] if rest[0] in VALUED.get(name, set()) else rest[1:]
        return git_write(rest[1:] if name in COUNTED else rest)
    if words and os.path.basename(words[0]) in ("sh", "bash", "zsh"):
        flag = next((i for i, w in enumerate(words[1:-1], 1) if re.match(r"^-[a-z]*c$", w)), None)
        return flag is not None and any(git_write(w) for w in parse(words[flag + 1]))
    if not words or os.path.basename(words[0]) != "git":
        return False
    rest = words[1:]
    while rest and rest[0].startswith("-"):
        rest = rest[2:] if rest[0] in ("-C", "-c") else rest[1:]
    return bool(rest) and rest[0] not in GIT_READS

def method_of(rest):
    """The HTTP method an api call names: -X GET, -X=GET, -XGET or --method GET; empty when it names none."""
    for i, a in enumerate(rest):
        if a in ("-X", "--method") and i + 1 < len(rest):
            return rest[i + 1].upper()
        m = re.match(r"^(?:-X=?|--method=)(\w+)$", a)
        if m:
            return m.group(1).upper()
    return ""

def own_cards():
    """The short links bb visor own-card prints for this thread; none when it cannot say (fail closed)."""
    thread = os.environ.get("BB_THREAD_ID", "")
    if not thread:
        return set()
    shown = plugin_read(time.monotonic() + 15, ["own-card", thread])
    return set(shown.split()) if shown else set()

def checkout_of(repo):
    """Every remote of the checkout the command runs in is repo, so gh picks it with no -R."""
    try:
        run = subprocess.run(["git", "-C", CWD, "remote", "-v"], capture_output=True, text=True, timeout=5)
    except (OSError, subprocess.TimeoutExpired):
        return False
    remote = re.compile(r"[/:]" + re.escape(repo) + r"(\.git)?$")
    urls = [line.split()[1] for line in run.stdout.splitlines() if len(line.split()) > 1]
    return run.returncode == 0 and bool(urls) and all(remote.search(u) for u in urls)

def standing_deploy(rest):
    """gh workflow run of a deploy workflow of the policy, on main, on its repo. Any other word, option or
    value fails closed: the command waits for the Go."""
    if rest[:2] != ["workflow", "run"]:
        return False
    names, repos, refs, args, i = [], [], [], rest[2:], 0
    while i < len(args):
        m = DEPLOY_OPTIONS.match(args[i])
        if m and m.group(2) is None and i + 1 >= len(args):
            return False
        if m:
            value = args[i + 1] if m.group(2) is None else m.group(3)
            (repos if m.group(1) in ("-R", "--repo") else refs).append(value)
            i += 1 if m.group(2) else 2
        elif args[i].startswith("-"):
            return False
        else:
            names.append(args[i])
            i += 1
    if len(names) != 1 or any(r != "main" for r in refs):
        return False
    owners = {repo for repo, workflow in DEPLOYS if workflow == names[0]}
    if not owners:
        return False
    if repos:
        return any(all(r == repo for r in repos) for repo in owners)
    # gh reads GH_REPO before the remotes of the checkout. One set earlier in the command (export) is not read here.
    if "GH_REPO" in TEXT and "GH_REPO" not in ASSIGNED:
        return False
    env_repo = ASSIGNED.get("GH_REPO", os.environ.get("GH_REPO"))
    return env_repo in owners if env_repo is not None else any(checkout_of(repo) for repo in owners)

def read_by(deadline, argv):
    """What argv prints, when it succeeds before deadline (time.monotonic); None otherwise."""
    left = deadline - time.monotonic()
    if left <= 0:
        return None
    try:
        run = subprocess.run(argv, capture_output=True, text=True, timeout=left)
    except (OSError, subprocess.TimeoutExpired):
        return None
    return run.stdout.strip() if run.returncode == 0 and run.stdout.strip() else None

def plugin_read(deadline, args):
    """What the plugin command prints for args, by its first id that answers; None when none does."""
    for plugin in PLUGIN_IDS:
        shown = read_by(deadline, ["bb", plugin, *args])
        if shown is not None:
            return shown
    return None

def task_pulls(repo, deadline):
    """The numbers of the open pull requests in repo that the task of this thread opened, as bb visor show records them;
    none when it cannot say (fail closed)."""
    thread = os.environ.get("BB_THREAD_ID", "")
    shown = plugin_read(deadline, ["show", thread]) if thread else None
    try:
        task = json.loads(shown) if shown else None
    except ValueError:
        return []
    pulls = [(TASK_PULL.match(p.get("url") or ""), p.get("state")) for p in (task or {}).get("opened") or []]
    return [m.group(2) for m, state in pulls if m and state in OPEN_PULLS and m.group(1).lower() == repo.lower()]

def go_running(args):
    """Why a close, stop, restart or send on the terminal args name waits for the user: it is a Go terminal of the task
    of its own thread, in any thread, whose end bb visor show does not hold. A terminal word this hook cannot read (a
    variable, a command substitution, none at all as under xargs) and a terminal or task it cannot read refuse too (fail
    closed). None otherwise."""
    terminal, i = None, 0
    while i < len(args) and terminal is None:
        if args[i] in TERMINAL_VALUED:
            i += 2
        elif args[i].startswith("-"):
            i += 1
        else:
            terminal = args[i]
    if not os.environ.get("BB_THREAD_ID"):
        return None
    if not terminal or not TERMINAL_ID.fullmatch(terminal):
        return "running:a terminal this hook cannot name, which may be a Go terminal that still runs. Name its id itself"
    deadline = time.monotonic() + READ_BUDGET_SECONDS
    cannot = f"running:{terminal}, as this hook cannot read whether it is a Go terminal that still runs"
    try:
        session = json.loads(read_by(deadline, ["bb", "terminal", "show", terminal, "--json"]) or "")
        if session.get("status") not in LIVE_TERMINAL or not session.get("threadId"):
            return None
        shown = plugin_read(deadline, ["show", session["threadId"]])
        task = json.loads(shown or "")
    except (ValueError, AttributeError):
        return cannot
    running = any(d.get("terminal") == terminal and d.get("goEnd") is None for d in (task or {}).get("decisions") or [])
    return f"running:the Go terminal {terminal}, whose command still runs" if running else None

def task_rerun(rest):
    """gh run rerun <id> [--failed] -R <repo> of a run whose head (repo and branch) is the head of an open pull request
    the task opened in that repo. Any other word, option or value fails closed: the command waits for the Go."""
    if rest[:2] != ["run", "rerun"]:
        return False
    ids, repos, args, i = [], [], rest[2:], 0
    while i < len(args):
        m = RERUN_REPO.match(args[i])
        if m and m.group(2) is None and i + 1 >= len(args):
            return False
        if m:
            repos.append(args[i + 1] if m.group(2) is None else m.group(3))
            i += 1 if m.group(2) else 2
        elif args[i] in RERUN_FLAGS:
            i += 1
        elif args[i].startswith("-"):
            return False
        else:
            ids.append(args[i])
            i += 1
    if len(ids) != 1 or not ids[0].isdigit() or len(repos) != 1:
        return False
    deadline = time.monotonic() + READ_BUDGET_SECONDS
    pulls = task_pulls(repos[0], deadline)
    if not pulls:
        return False
    head = read_by(deadline, ["gh", "api", f"repos/{repos[0]}/actions/runs/{ids[0]}", "--jq",
                              "[.head_repository.full_name, .head_branch] | @tsv"])
    return head is not None and any(read_by(deadline, ["gh", "api", f"repos/{repos[0]}/pulls/{n}", "--jq",
                                                       "[.head.repo.full_name, .head.ref] | @tsv"]) == head for n in pulls)

def outward(name, rest, pos):
    """acli, gh or trelly: a write in the name of the user waits for the Go, a read passes."""
    if name == "acli":
        # Its reads list, view or search; auth and config stay on the laptop.
        if not pos or pos[0] in ACLI_LOCAL or pos[1:2] == ["auth"]:
            return None
        verb = (pos[3:4] if pos[2:3] and pos[2] in ACLI_SUBNOUNS else pos[2:3]) or [""]
        if verb[0] in ACLI_READS or verb[0].startswith("list"):
            return None
        return ("oneway:" if LOSS.match(verb[0]) else "go:") + "acli " + " ".join(pos[:4])
    if name == "trelly":
        if pos[:1] == ["api"]:
            method = method_of(rest)
            return None if method == "GET" else ("oneway:" if method == "DELETE" else "go:") + "trelly api " + (method or "with no method")
        # -p takes a profile, which positional() would read as the group.
        if "-p" in rest:
            i = rest.index("-p")
            pos = positional(rest[:i] + rest[i + 2:])
        if pos[:1] == ["cards"] and pos[1:2] and pos[1] in OWN_CARD_WRITES and pos[2:3] and pos[2] in own_cards():
            return None
        # trelly <group> <verb>, or a verb of its own: me, search, url, auth.
        if not pos or pos[0] in TRELLY_READS or pos[1:2] and pos[1] in TRELLY_READS | TRELLY_LISTS:
            return None
        return ("oneway:" if pos[1:2] and LOSS.match(pos[1]) else "go:") + "trelly " + " ".join(pos[:2])
    if pos[:1] == ["api"]:
        method = method_of(rest)
        if pos[1:2] == ["graphql"]:
            # A query read from a file or stdin cannot be read here: it fails closed.
            hidden = "--input" in rest or any("query=@" in a for a in rest)
            if hidden:
                return "oneway:gh api graphql from a file, which this hook cannot read"
            text = " ".join(rest)
            return None if "mutation" not in text else ("oneway:" if GRAPHQL_LOSS.search(text) else "go:") + "gh api graphql mutation"
        fields = any(a in GH_FIELDS or any(a.startswith(f + "=") for f in GH_FIELDS) for a in rest)
        if not (method in GH_WRITE_METHODS or (fields and method != "GET")):
            return None
        one_way = method == "DELETE" or any(GH_MAIN_MOVE.search(w) for w in pos[1:])
        return ("oneway:" if one_way else "go:") + "gh api " + (method or "with fields")
    if standing_deploy(rest) or task_rerun(rest):
        return None
    if tuple(pos[:2]) in GH_PLUGIN:
        return "press:gh " + " ".join(pos[:2]) + ", which the Pull requests card of the visor plugin does (draft it with visor_propose_pulls)"
    verb = (pos[2:3] if pos[1:2] and pos[1] in GH_SUBNOUNS else pos[1:2]) or [""]
    if not pos or pos[0] in GH_LOCAL or verb[0] in GH_READS:
        return None
    ships = pos[:2] == ["workflow", "run"] and any(GH_SHIPS.search(w) for w in pos[2:3])
    one_way = LOSS.match(verb[0]) or GH_SECRETS & set(pos[:2]) or ships
    return ("oneway:" if one_way else "go:") + "gh " + " ".join(pos[:3] if ships else pos[:2])

def parse(text):
    try:
        return commands(text)
    except ValueError:
        return []

def check(words, practice):
    global CWD
    full = words
    while words and ASSIGN.match(words[0]):
        if words[0] == "BB_THREAD_ID=":
            return HIDE
        practice = practice or (words[0].startswith("BB_SERVER_URL=") and bool(PRACTICE.search(words[0])))
        ASSIGNED.update([words[0].split("=", 1)])
        words = words[1:]
    if not words:
        return None
    name, rest = os.path.basename(words[0]), words[1:]
    if name == "command" and rest[:1] in (["-v"], ["-V"]):
        return None
    if name == "unset" and "BB_THREAD_ID" in rest:
        return HIDE
    if name == "export" and ("BB_THREAD_ID=" in rest or ("-n" in rest and "BB_THREAD_ID" in rest)):
        return HIDE
    if name in WRAPPERS:
        valued = VALUED.get(name, set())
        while rest and (rest[0].startswith("-") or ASSIGN.match(rest[0])):
            if name == "env" and (rest[0] in ("-i", "--ignore-environment", "--unset=BB_THREAD_ID", "-uBB_THREAD_ID", "BB_THREAD_ID=")
                                  or (rest[0] in ("-u", "--unset") and rest[1:2] == ["BB_THREAD_ID"])):
                return HIDE
            if rest[0].startswith("BB_SERVER_URL=") and PRACTICE.search(rest[0]):
                practice = True
            if name == "env" and ASSIGN.match(rest[0]):
                ASSIGNED.update([rest[0].split("=", 1)])
            if name == "env" and rest[0].split("=")[0] in ("-C", "--chdir"):
                CWD = UNKNOWN
            if name == "env" and rest[0] == "-S" and len(rest) > 1:
                return classify(rest[1])
            rest = rest[2:] if rest[0] in valued else rest[1:]
        if name in COUNTED and rest:
            rest = rest[1:]
        return check(rest, practice)
    if name in RUNNERS and rest[:1] in (["exec"], ["dlx"], ["x"]):
        return check(rest[1:], practice)
    if name in ("sh", "bash", "zsh"):
        # -c, alone or in a cluster of short options (-lc): the next word is the command.
        flag = next((i for i, w in enumerate(rest[:-1]) if re.fullmatch(r"-[a-zA-Z]*c[a-zA-Z]*", w)), None)
        if flag is not None:
            return classify(rest[flag + 1])
    if name == "eval":
        return classify(" ".join(rest))
    if name == "trap":
        return classify(next((w for w in rest if not w.startswith("-")), ""))
    if name == "bb" and rest[:1] == ["terminal"]:
        sub, args = rest[1:2], rest[2:]
        held = go_running(args) if sub and sub[0] in TERMINAL_TAKEOVERS else None
        if held:
            return held
        if sub == ["send"] and "--stdin" in args:
            return "oneway:input piped to a bb terminal, which this hook cannot read"
        inner = option(args, "--text" if sub == ["send"] else "--command")
        if inner:
            found, run = classify(inner), parse(inner)
        elif sub in (["create"], ["start"], ["run"]):
            i = 0
            while i < len(args) and args[i].startswith("-") and args[i] != "--":
                i += 1 if args[i] in FLAGS or "=" in args[i] else 2
            argv = args[i + 1:] if args[i:i + 1] == ["--"] else args[i:]
            found, run = check(argv, practice), [argv]
        else:
            return None
        # A bb terminal carries no thread, so the guard on the main of visor does not see git run there.
        return found or ("shell:a git write in a bb terminal" if any(git_write(w) for w in run) else None)
    if name == "bb":
        pos = positional(rest)
        if pos[:1] and pos[0] in PLUGIN_IDS:
            return None if visor_help(rest, pos[1:]) else visor(pos[1] if len(pos) > 1 else None, pos[2:], practice)
        if pos[:2] == ["plugin", "run"] and pos[2:3] and pos[2] in PLUGIN_IDS:
            return None if visor_help(rest, pos[3:]) else visor(pos[3] if len(pos) > 3 else None, pos[4:], practice)
        if pos[:3] == ["plugin", "rpc", "call"] and pos[3:4] and pos[3] in PLUGIN_IDS and not practice:
            method = pos[4] if len(pos) > 4 else ""
            return None if method in RPC_READS else "press:a button of the visor plugin (" + method + ")"
        return None
    if name in ("aws", "op", "varlock", "acli", "gh", "trelly") and HELP & set(rest):
        return None
    pos = positional(rest)
    if name in ("acli", "gh", "trelly"):
        return outward(name, rest, pos)
    # jira-sprint reads the sprint of a ticket, and with --move moves it there in the name of the user.
    if name == "jira-sprint":
        return "go:jira-sprint --move" if any(w == "--move" or w.startswith("--move=") for w in rest) else None
    # jira-field reads a field of a ticket, and with --set writes it in the name of the user, but on a dry run.
    if name == "jira-field":
        sets = any(w == "--set" or w.startswith("--set=") for w in rest) and "--dry-run" not in rest
        return "go:jira-field --set" if sets else None
    if name == "aws":
        # sso login and logout sign in on the laptop, through a browser.
        signs_in = pos[:1] == ["configure"] or pos[:1] == ["sso"] and pos[1:2] in (["login"], ["logout"])
        gone = None if signs_in else sso_gone(rest)
        if gone:
            return gone
        if tuple(pos[:2]) in CLIENT_DATA or pos[:1] == ["s3"] and pos[1:2] and pos[1] in S3_COPIES and pos[2:3] and pos[2].startswith("s3://"):
            return f"go:aws {pos[0]} {pos[1]}"
        if len(pos) < 2 or signs_in or AWS_READ.match(pos[1]) or tuple(pos[:2]) in AWS_READ_CALLS:
            return None
        if on_dev(rest) and not (DEV_KEEPS_GO.match(pos[0]) or DEV_LOSS.match(pos[1]) or DEV_LOSS_FLAGS & set(rest)):
            return None
        # A write on any other account is one-way: its profile name does not say whether it reaches prod, and a deploy
        # through a service API (ecs, lambda, s3 sync) or a secret (secretsmanager, ssm) is not undone by a revert.
        return f"oneway:aws {pos[0]} {pos[1]}"
    if name in SQL_CLIENTS and any(REAL_ENV.search(w) for w in full):
        return f"oneway:{name} on " + next(REAL_ENV.search(w).group(2) for w in full if REAL_ENV.search(w))
    if name == "op":
        if not pos or pos[0] in ("whoami", "read", "signin") or pos[1:2] in (["list"], ["get"], ["ls"]):
            return None
        return onepassword_gone() or "oneway:op " + " ".join(pos[:2])
    if name == "varlock":
        needs = varlock_needs(rest)
        VARLOCK_READ.append(needs)
        note_needs(needs)
        if pos[:1] != ["run"]:
            return None
        needs_app = any(need["store"] == "1password" and need["sure"] for need in needs)
        return (onepassword_gone() if needs_app else None) or "oneway:varlock run"
    if name in READERS:
        return None
    if name in RUNNERS:
        # pnpm runs a binary it finds by name too: pnpm --filter infra cdk deploy.
        start = rest.index(pos[0]) if pos else 0
        if any(a.split("=")[0] in MOVES for a in rest[:start]):
            CWD = UNKNOWN
        inner = check(rest[start:], practice) if pos and pos[0] not in ("run", "run-script") else None
        if inner:
            return inner
        script = pos[1] if pos[:1] in (["run"], ["run-script"]) and len(pos) > 1 else (pos[0] if pos else "")
        if DEPLOY.search(script):
            return f"oneway:the deploy script {script}"
    elif name == "cdk" and (gone := sso_gone(rest)):
        return gone
    elif pos and (DEPLOY.match(pos[0]) and not (name == "cdk" and on_dev(rest)) or name == "cdk" and pos[0] == "destroy"):
        return f"oneway:{name} {pos[0]}"
    if any(CHANGE.search(w) for w in full) and any(REAL_ENV.search(w) for w in full):
        return "oneway:a migration, seed or backfill on " + next(REAL_ENV.search(w).group(2) for w in full if REAL_ENV.search(w))
    setup = next((os.path.basename(w) for w in full if os.path.basename(w) in ACCOUNT_SETUP), None)
    if APPLY in full and setup:
        return f"oneway:the account setup script {setup} run with --apply (IAM, Organizations or billing)"
    # A script writes only with --apply (STANDARDS.md, Dry-run by default): one that names a real environment writes there.
    if APPLY in full and any(REAL_ENV.search(w) for w in full):
        return "oneway:a script run with --apply on " + next(REAL_ENV.search(w).group(2) for w in full if REAL_ENV.search(w))
    return None

def classify(text):
    # The Slack token of the user and the Web API of Slack, in any command: only the host of the visor plugin reads the
    # token, and only a press of the user in the Messages tab of the task posts in their name.
    # Heredoc bodies count here: a body is the command of the interpreter it feeds.
    if SLACK.search(RAW) or SLACK_LINK.search(RAW) and not only_text(text):
        return "press:a Slack call or the Slack token in the name of the user, which the Messages tab of the task sends (draft it with visor_propose_message)"
    # The visor plugin rpc by its address, in any command: curl, a python or node one-liner.
    for address, method in RPC_ADDRESS.findall(text):
        if method not in RPC_READS and not PRACTICE.search(address):
            return "press:a button of the visor plugin (" + method + ")"
    try:
        parsed = commands(text, marks=True)
    except ValueError:
        # A command this hook cannot read fails closed when it names a gated tool.
        if re.search(r"(^|[^\w-])(aws|op|varlock|acli|gh|trelly)(\s|$)|deploy|migrat|seed|backfill|bb\s+(" + "|".join(PLUGIN_IDS) + r"|plugin)", text):
            return "oneway:a command this hook cannot read"
        return None
    global CWD
    held, outer = [], []
    for words in parsed:
        # What a subshell moved is over once it closes.
        if words == ["("]:
            outer.append(CWD)
            continue
        if words == [")"]:
            CWD = outer.pop() if outer else CWD
            continue
        # A cd or pushd earlier in the command moves where the commands after it run.
        if words[0] in ("cd", "pushd"):
            CWD = os.path.join(CWD, os.path.expanduser(words[1] if len(words) > 1 else "~"))
        ASSIGNED.clear()
        here = CWD
        found = check(words, False)
        # What a wrapper or a shell of its own moved is over once its command ends.
        CWD = here
        # The runner of an asked act runs in a bb terminal, which carries no thread, so no guard on git sees a git write there.
        if ASKED and not found and git_write(words):
            found = "oneway:a git write, which only the shell of a session runs under the guards on git"
        if found and not (ASKED or STORES):
            return found
        held += [found] if found else []
    # An asked act runs whole, so its class is the class of its worst command.
    return next((h for h in held if not h.startswith("go:")), held[0] if held else None)

RAW = os.environ["GATE_RAW"]
TEXT = without_heredocs(RAW)
CWD = os.environ.get("GATE_CWD") or os.getcwd()
# The folder of a command an option moved: this hook does not work out where, so nothing is read there.
UNKNOWN = ""
# The password stores the commands read so far need, each (store, name) with whether every environment needs it.
NEEDS = {}
# The needs of each varlock command read so far.
VARLOCK_READ = []
# The VAR=value words of the command being checked, before it and its wrappers.
ASSIGNED = {}
if STORES:
    named = len(NAMES_VARLOCK.findall(RAW))
    if named:
        classify(TEXT)
        # A varlock stands where this hook does not walk (a heredoc body, a quoted word, an import of node): its folder is not known.
        if named > len(VARLOCK_READ):
            note_needs([{"store": "unread", "name": None, "sure": True}])
    if NAMES_OP.search(RAW):
        note_needs([{"store": "1password", "name": None, "sure": True}])
    print(json.dumps([{"store": store, "name": name, "sure": sure} for (store, name), sure in NEEDS.items()]))
else:
    print(POLICY_ERROR or classify(TEXT) or "")
')
if [[ "$mode" == stores ]]; then
    echo "$what"
    exit 0
fi
if [[ "$mode" == asked ]]; then
    # pass: a session runs it itself. asked: the typed words of the user can be its yes. press: only a press is its
    # yes, whatever the words say. state: the laptop is not ready for it.
    case "${what%%:*}" in
        "") echo pass ;;
        go) echo "asked:${what#*:}" ;;
        state) echo "$what" ;;
        *) echo "press:${what#*:}" ;;
    esac
    exit 0
fi
[[ -z "$what" ]] && exit 0
kind=${what%%:*}
what=${what#*:}

# The laptop is not ready for the command, in or outside bb: it would fail late, or its failure would look like the diff's.
[[ "$kind" == state ]] && decide deny "This command cannot work yet: $what. Run the fix first, then run this command again. A fix that opens a browser or asks for a password is the user's: in bb it runs in this thread's bb terminal."

if [[ -z "${BB_THREAD_ID:-}" ]]; then
    # Outside bb no thread is there to hide, and no guard reads one.
    [[ "$kind" == hide || "$kind" == shell ]] && exit 0
    decide ask "This command waits for the user's yes ($what). It runs only on their yes (working rules §1)."
fi
case "$kind" in
    press) decide deny "This presses $what, which is the user's alone: they press it in the visor plugin. No session presses it, on a Go or not. End your turn, and say in one line what waits on them." ;;
    hide) decide deny "This hides $what, which the guards read to keep what is the user's. No session hides it: run the command as it is, and follow what a refusal of it says." ;;
    running) decide deny "This ends or types into $what. A Go command may wait on the user's answer there, and only the user answers or ends it. Leave it: tell the user its tab is in bb's side panel, and read its output with bb terminal output. Once it ends, the plugin tells you." ;;
    shell) decide deny "This runs $what, which carries no thread, so the guard on visor's main does not see it. Run git in your own shell." ;;
esac
# Words posted in the user's name go on the card itself: the command reads them from the file the press writes.
words=""
case "$what" in
    acli*|gh*|trelly*) words=" When it posts words (a comment, a body, a description), give them in text, and make the command read them with --body-file \"\$GO_TEXT\" (or the tool's file option) in place of words inside the command." ;;
esac
decide deny "This command waits for the user's yes: $what. Call visor_go with command set to this exact command, character for character, but each variable of your own shell (BB_THREAD_ID, BB_THREAD_STORAGE) written out as its value, folder set to the folder you ran it in, target set to where it runs with a read that prints it, and the other fields as the tool describes them. Then end your turn. The user's press runs it in this thread's bb terminal, and the plugin tells you which terminal to read. Never run it yourself.$words"
