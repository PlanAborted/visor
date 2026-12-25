#!/usr/bin/env bash
# PreToolUse gate for rules that kept breaking while they lived only in prose. Each check
# denies with the fix in the reason, so the model can retry correctly in the same turn.
#
#   Bash   trelly passing --json twice (the global flag swallows the body: use --params)
#          acli --description-file, or a JSON --body-file on a comment (acli refuses real ADF)
#          pkill and killall (they stop other sessions' processes: kill the session's own pid)
#          sudo with no -n, in bb (it reads a password from a terminal: run it in the thread's bb terminal)
#          tsx on a scratch .ts or .tsx under ~/.claude/jobs or /tmp (run as CommonJS: use .mts)
#          xcodebuild -derivedDataPath in a session folder, or through a variable but HOME (nothing
#          deletes it: omit the flag for Xcode's default folder)
#          $name: before a zsh modifier letter, outside single quotes (zsh applies it: ${name}:)
#          gh pr create / gh pr merge (the user opens and merges PRs from bb, never a session)
#          kitty @ send-text|send-key, claude --resume (a session messages another only through
#          bb thread tell)
#          em dash in text that gets posted: gh, acli, git commit, or a --body-file it names
#          gh write on a work org without its login's token (gh's active account is another login)
#          a work org's clone whose URL lacks <login>@ (SSH and gh's URL take the active login)
#          a git merge after ';' (it runs whatever the check before it returned: use &&)
#          in a team folder, git rebase --rebase-merges or a git merge without --ff-only
#          in a team folder, git stash pop or apply with no stash@{n} (the stash is shared)
#          in a team folder, npx jest, tsc or eslint (run the npm scripts CI runs)
#          git commit piped into tail, head or grep, or run under timeout (its gate's output
#          and exit code get lost: run it in the background, logged to a file)
#          a script under src/commands/scripts/ with --apply and nothing piped into its stdin
#          (it waits for the confirm word its source names: pipe it in, or a terminal when the
#          script refuses a pipe)
#          sed on a file under a .claude directory, beyond sed -n 'N,Mp' (Claude Code prompts
#          for it whatever the allow rules say, so a session reading a skill stops on the user)
#          a word starting with -Users- before any -- (jq, cat, basename read a project folder
#          name under ~/.claude/projects as options: name ./-Users-... or the absolute path)
#   Agent  `name` set with no SendMessage contract in the prompt (the report is dropped)
#   MCP    in bb, any Jira / Confluence / Slack / Notion connector tool but a read (a Go press runs only a
#          shell command, so a write in the name of the user goes through acli or gh on a visor_go card)
#          em dash in a Jira / Confluence / Slack / Notion write
#
# The work orgs and the team folders come from the policy file, ~/.claude/bb-policy.json (workAccounts,
# teamFolders): with no file those rules check nothing, and a file that cannot be read refuses every call.
#
# Silent (exit 0) whenever nothing matches.
set -uo pipefail

input=$(cat)
tool=$(jq -r '.tool_name // ""' <<<"$input")

deny() {
    jq -n --arg r "$1" '{hookSpecificOutput: {hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: $r}}'
    exit 0
}

EM=$'\xe2\x80\x94'
has_em() { LC_ALL=C grep -qF "$EM"; }

POLICY="$HOME/.claude/bb-policy.json"
policy='{}'
# A link to nothing is a policy that cannot be read, never no policy: the rules it names stay checked.
if [ -e "$POLICY" ] || [ -L "$POLICY" ]; then
    policy=$(jq -ce 'def strings($keys): type == "object" and (. as $o | all($keys[]; ($o[.] | type) == "string"));
        def list($keys): (. // []) | type == "array" and all(.[]; strings($keys));
        if type == "object" and (.workAccounts | list(["org", "login"])) and (.teamFolders | list(["folder"])) then .
        else error("shape") end' "$POLICY" 2> /dev/null) \
        || deny "The policy file $POLICY cannot be read, or does not have the shape this hook reads (workAccounts with org and login, teamFolders with folder), so the rules it names cannot be checked. Fix the file, then retry."
elif [ -n "${CLAUDE_PLUGIN_ROOT:-}" ] && [ -e "$CLAUDE_PLUGIN_ROOT/../../layer/policy.json" ]; then
    # visor links a private layer that holds a policy, and the link to it is gone: its rules are lost, not absent.
    deny "The private layer holds a policy file, but $POLICY is missing, so the rules it names cannot be checked. visor's bin/install does not link it. Fix: the user links it in their own terminal, as this hook refuses a session's commands until then: ln -s <layer>/policy.json ~/.claude/bb-policy.json, or the layer's own install when that makes the link. Then retry."
fi
# A policy folder (~/x) as an absolute path, without its trailing slash.
expand() { local f=${1/#\~/$HOME}; printf '%s\n' "${f%/}"; }

EM_REASON="Posted text contains an em dash (U+2014). Rewrite it with a colon, parentheses, a comma or a period (working rules §6), then retry."

# A connector write posts in the name of the user, and in bb only their Go press does that. A tool not named as a read
# is a write: an unknown name fails closed.
if [ -n "${BB_THREAD_ID:-}" ] && [[ "$tool" =~ ^mcp__claude_ai_(Atlassian|Slack|Notion)__(.+)$ ]]; then
    action=${BASH_REMATCH[2]}
    if ! [[ "$action" =~ ^((slack_|notion-)?(get|search|fetch|lookup|list|read))|^atlassianUserInfo$ ]]; then
        deny "In a bb session a connector write ($action) is refused: only the user's Go press posts in their name, and a Go runs a shell command. Post a Jira write with acli and a GitHub write with gh, through visor_go with the exact words in text. Draft a Slack message for a task with visor_propose_message: it waits in Messages on the task's page, and only the user's two presses send it. Notion has no command here: draft the words with /draft-copy for the user to send."
    fi
fi

case "$tool" in
Bash)
    cmd=$(jq -r '.tool_input.command // ""' <<<"$input")
    # The command's own words: heredoc bodies and quoted strings left out, so text that only names a
    # gated command (a commit message, a note) is not taken for running it.
    bare=$(perl -0pe 's/<<-?[ \t]*([\x27"]?)(\w+)\1[^\n]*\n.*?\n[ \t]*\2[ \t]*(\n|$)/\n/gs; s/\x27[^\x27]*\x27//g; s/"(?:\\.|[^"\\])*"//g' <<<"$cmd")
    cwd=$(jq -r '.cwd // ""' <<<"$input")

    # Command position: line start or after ; & | ( $( , then optional shell keywords and VAR=value prefixes.
    # It misses a command after the head of a function or a pattern of a case.
    at_cmd='(^|[;&|(]|\$\()[[:space:]]*((do|then|else|elif|if|while|until|!|\{|time)[[:space:]]+)*([A-Za-z_][A-Za-z0-9_]*=[^[:space:]]*[[:space:]]+)*'
    if grep -qE '(^|[^[:alnum:]_-])kitt(y|en)[[:space:]]+@[[:space:]]+send-(text|key)([[:space:]]|$)|(^|[^[:alnum:]_-])claude([[:space:]]+[^;&|[:space:]]+)*[[:space:]]+(--resume|-r|--continue|-c)([[:space:]]|$)' <<<"$bare"; then
        deny "A session never types into another session. Message a bb thread with bb thread tell <thread id>, only on the user's ask or to answer a thread that messaged this one."
    fi

    if grep -qE "${at_cmd}([^[:space:]]*/)?trelly([[:space:]]+[^;&|[:space:]]+)*[[:space:]]+--json([[:space:]]+[^;&|[:space:]]+)*[[:space:]]+--json([[:space:]=]|$)" <<<"$bare"; then
        deny "trelly's global --json swallows a command's own --json body, so the body never arrives. Pass the fields with --params instead: trelly --json cards update <id> --params \"name=<value>\" (one key=value per field), then retry."
    fi

    # tsx runs a .ts outside any package as CommonJS, which refuses top-level await. The script's
    # path is often quoted, so it is read from the whole command once $bare shows tsx running.
    if grep -qE '(^|[^[:alnum:]_.-])tsx([[:space:]]|$)' <<<"$bare" \
        && perl -0777 -ne 'exit !m{(?:^|[^\w.-])tsx(?:\s+[^\s;&|]+)*?\s+["\x27]?(?:\$\{?CLAUDE_JOB_DIR\}?/|[^\s;&|"\x27]*\.claude/jobs/|(?:/private)?/tmp/)[^\s;&|"\x27]*\.tsx?(?:["\x27\s;&|)]|$)}m' <<<"$cmd"; then
        deny "tsx runs a .ts or .tsx outside any package as CommonJS, which refuses top-level await ('Top-level await is currently not supported with the \"cjs\" output format'). Name a scratch script under the session's jobs folder or /tmp with .mts, which tsx always runs as an ES module, then retry."
    fi

    # xcodebuild's DerivedData in a session's folder: nothing deletes it, and four mobile sessions
    # wrote 47 GB there in one week (2026-11-11). The hook sees the text before the shell expands
    # it, so a path through any variable but HOME is refused too.
    if grep -qE '(^|[^[:alnum:]_-])xcodebuild([[:space:]]|$)' <<<"$bare" \
        && perl -0777 -ne 'while (/-derivedDataPath[\s=]+(?:"([^"]*)"|\x27([^\x27]*)\x27|([^\s;&|)]+))/g) { my $p = $1 // $2 // $3; (my $v = $p) =~ s/\$\{?HOME\}?//g; exit 0 if $p =~ m{\.claude/jobs/} || $v =~ /\$/ } exit 1' <<<"$cmd"; then
        deny "xcodebuild's -derivedDataPath points into a session's folder (~/.claude/jobs, \$CLAUDE_JOB_DIR) or through a variable this check cannot read. Nothing deletes those folders, and DerivedData filled the disk on 2026-11-11. Omit -derivedDataPath: Xcode's default, ~/Library/Developer/Xcode/DerivedData, keeps one folder per workspace path, so parallel worktrees do not collide. Then retry."
    fi

    # zsh reads a modifier letter after an unbraced $name: (inside double quotes too), so
    # git show "$c:home/x" asks for .ome/x. Single-quoted text and a quoted heredoc don't expand.
    if perl -0777 -ne 's/<<-?[ \t]*([\x27"])(\w+)\1[^\n]*\n.*?\n[ \t]*\2[ \t]*(?:\n|$)/\n/gs; s{("(?:\\.|[^"\\])*")|\x27[^\x27]*\x27}{$1 // ""}ge; exit !/(?<!\\)\$[A-Za-z_]\w*:[aAcehlPqQrstux]/' <<<"$cmd"; then
        deny "zsh reads \$name: followed by a, A, c, e, h, l, P, q, Q, r, s, t, u or x as a modifier, inside double quotes too, so git show \"\$c:home/x\" asks for .ome/x. Brace the name: \"\${c}:home/x\", then retry."
    fi

    # acli answers real ADF in --description-file, or in a comment's JSON --body-file, with
    # INVALID_INPUT and posts nothing. The file's path is often quoted, so it is read whole.
    acli_wi='(^|[^[:alnum:]_-])acli[[:space:]]+jira[[:space:]]+workitem[[:space:]]+'
    if grep -qE "${acli_wi}(edit|create)[^;&|]*[[:space:]]--description-file([[:space:]=]|\$)" <<<"$bare" \
        || { grep -qE "${acli_wi}comment([[:space:]]+create)?([[:space:]]+-[^;&|]*)?[[:space:]](--body-file|-F)([[:space:]=]|\$)" <<<"$bare" \
             && grep -qE -- '(--body-file|-F)[[:space:]=]+[^[:space:]]*\.json([^[:alnum:]]|$)' <<<"$cmd"; }; then
        deny "acli refuses real ADF (Atlassian Document Format) from --description-file and from a comment's JSON --body-file, with INVALID_INPUT, and posts nothing. For a description, write {\"issues\": [\"<KEY>\"], \"description\": <ADF>} to a file and run acli jira workitem edit --from-json <file> --yes (to create a work item, create it without the description first). For a comment, post the ADF with the Atlassian MCP addCommentToJiraIssue, contentFormat: adf, outside bb; in a bb session that connector write is refused, so post the comment as plain text with acli on a visor_go card. Then retry."
    fi

    # A kill by name or pattern also stops other sessions' processes: their journey runs, a
    # Playwright server, and with kitty all of the user's terminals.
    if grep -qE "${at_cmd}(sudo[[:space:]]+)?([^[:space:]]*/)?(pkill|killall)([[:space:]]|\$)" <<<"$bare"; then
        deny "pkill and killall stop every process that matches the name or pattern, other sessions' processes too (their journey runs, a Playwright server). Find the pid, check it is this session's own with lsof -a -d cwd -p <pid> (its cwd is this session's folder or worktree), then run kill <pid>. A process this session did not start (kitty, Dock, a system UI such as screencaptureui) is the user's to restart, so ask the user instead of killing it by pid."
    fi

    # sudo reads the user's password from a terminal, and this shell has none: it failed with "a
    # terminal is required to read the password", and the user ran it by hand (2026-10-07). In bb the
    # session runs it in the thread's bb terminal, where the user types the password and nothing else.
    if [[ -n "${BB_THREAD_ID:-}" ]] && grep -qE "${at_cmd}sudo([[:space:]]|\$)" <<<"$bare" &&
        ! grep -qE "${at_cmd}sudo[[:space:]]+(-[A-Za-z]*n[A-Za-z]*|--non-interactive)([[:space:]]|\$)" <<<"$bare"; then
        deny "sudo reads the user's password from a terminal, and this shell has none. Run it in this thread's bb terminal, which the user sees in bb's side panel: bb terminal create --thread \"\$BB_THREAD_ID\" --title \"<what it does>\" --command '<the sudo command>'. Say in one line that it waits for their password there and end your turn, then read its end with bb terminal wait <id> --from-start --json."
    fi

    if grep -qE '(^|[^[:alnum:]_-])gh[[:space:]]+pr[[:space:]]+(create|merge)([[:space:]]|$)' <<<"$bare"; then
        deny "A session never opens or merges a pull request. In a bb task, draft it with visor_propose_pulls, and the user opens and merges it in On you or in the Land stage of the task's page."
    fi

    posts='(^|[^[:alnum:]_-])(gh[[:space:]]+(pr|issue)[[:space:]]+(create|edit|comment|review)|gh[[:space:]]+api|gh[[:space:]]+release[[:space:]]+(create|edit)|acli[[:space:]]+jira|git([[:space:]]+-C[[:space:]]+[^[:space:]]+)*[[:space:]]+commit)'
    # A command that posts is read whole: its quoted and heredoc text is what gets posted.
    if grep -qE "$posts" <<<"$bare"; then
        has_em <<<"$cmd" && deny "$EM_REASON"
        # Bodies passed by file: --body-file <f>, --input <f>, -F/--field key=@<f>.
        while IFS= read -r f; do
            [ -z "$f" ] && continue
            case "$f" in /*) : ;; *) f="${cwd:-$PWD}/$f" ;; esac
            [ -f "$f" ] && has_em <"$f" && deny "$EM_REASON (in $f)"
        done < <(grep -oE -- '(--body-file|--input)[= ][^[:space:]]+|(-F|--field)[[:space:]]+[^[:space:]=]+=@[^[:space:]]+' <<<"$cmd" \
                 | sed -E 's/^(--body-file|--input)[= ]//; s/^.*=@//' | tr -d "\"'")
    fi

    # A gh write on a work org acts as gh's active account unless it carries that org's login's token. The org is read
    # from the whole command, or known by the folder. A clone by SSH, or by gh's bare HTTPS URL, takes the active login
    # too; the URL is often quoted, so it is read from the whole command once $bare shows a clone.
    gh_write='(^|[^[:alnum:]_-])gh[[:space:]]+(pr[[:space:]]+(create|edit|comment|review|merge|close|reopen|ready)|issue[[:space:]]+(create|edit|comment|close|reopen|delete)|release[[:space:]]+(create|edit|delete|upload)|run[[:space:]]+(rerun|cancel)|workflow[[:space:]]+run|label[[:space:]]+(create|edit|delete)|repo[[:space:]]+(edit|delete|fork))'
    # A graphql mutation sits in the quoted query, so it is read from the whole command.
    # -X GET keeps a call with -f fields a read.
    api_write=false
    if grep -qE '(^|[^[:alnum:]_-])gh[[:space:]]+api' <<<"$bare"; then
        if grep -qE '(^|[^[:alnum:]_-])gh[[:space:]]+api[[:space:]]+graphql' <<<"$bare"; then
            grep -q 'mutation' <<<"$cmd" && api_write=true
        elif ! grep -qE '(-X|--method)[[:space:]=]*GET([[:space:]]|$)' <<<"$bare" \
            && grep -qE '(-X|--method)[[:space:]=]*(POST|PATCH|PUT|DELETE)|[[:space:]](-f|-F|--field|--raw-field|--input)[[:space:]]' <<<"$bare"; then
            api_write=true
        fi
    fi
    while IFS=$'\t' read -r org login folder guide; do
        [ -z "$org" ] && continue
        folder=$(expand "$folder")
        guide=${guide:+ ($guide)}
        if grep -qF "$org" <<<"$cmd" || { [ "$folder" != "$HOME" ] && [[ "$cwd" == "$folder" || "$cwd" == "$folder/"* ]]; }; then
            if { grep -qE "$gh_write" <<<"$bare" || $api_write; } && ! grep -q 'GH_TOKEN=' <<<"$cmd"; then
                deny "A gh write on $org acts as gh's active account, not $login. Prefix the gh command with GH_TOKEN=\$(gh auth token --user $login). Do not run gh auth switch: it changes the account for every other session$guide."
            fi
        fi
        if { grep -qE '(^|[^[:alnum:]_-])gh[[:space:]]+repo[[:space:]]+clone([[:space:]]|$)' <<<"$bare" && grep -qF "$org/" <<<"$cmd"; } \
            || { grep -qE '(^|[^[:alnum:]_-])git([[:space:]]+-C[[:space:]]+[^[:space:]]+)*[[:space:]]+clone([[:space:]]|$)' <<<"$bare" \
                 && grep -oE "[^[:space:]\"']*github\\.com[:/]$org/[^[:space:]\"']*" <<<"$cmd" | grep -qv "^https://$login@github\\.com/"; }; then
            deny "A $org clone by SSH, or by gh repo clone's bare HTTPS URL, authenticates as gh's active account, not $login. Clone with the user in the URL: git clone https://$login@github.com/$org/<repo>.git$guide, then retry. A clone made already gets git remote set-url origin with that URL."
        fi
    done < <(jq -r '.workAccounts // [] | .[] | [.org, .login, (.folder // "~"), (.guide // "")] | @tsv' <<<"$policy")
    # The team folder a path is in, with its guide, or nothing.
    team_folder() {
        local folder guide
        while IFS=$'\t' read -r folder guide; do
            folder=$(expand "$folder")
            [[ "$1" == "$folder/"* ]] && { printf '%s\t%s\n' "$folder" "${guide:+ ($guide)}"; return; }
        done < <(jq -r '.teamFolders // [] | .[] | [.folder, (.guide // "")] | @tsv' <<<"$policy")
    }

    # The folder a command runs in: the git -C before the subcommand $1 (a perl pattern), else
    # the command's last cd, else the session's.
    run_folder() {
        local folder
        folder=$(SUB=$1 perl -ne 'print "$1\n" if /git\s+-C\s+["\x27]?([^\s"\x27]+)["\x27]?(?:\s+-C\s+\S+)*\s+$ENV{SUB}\b/' <<<"$cmd" | head -1)
        [[ -z "$folder" ]] && folder=$(perl -ne 'while (/(?:^|[\s;&|(])cd\s+["\x27]?([^\s"\x27;&|)]+)/g) { $last = $1 } END { print $last if defined $last }' <<<"$cmd")
        folder=${folder:-$cwd}
        folder=${folder/#\~/$HOME}
        [[ "$folder" == /* ]] || folder="$cwd/$folder"
        printf '%s\n' "${folder%/}"
    }
    git_sub="${at_cmd}git([[:space:]]+-C[[:space:]]+[^[:space:]]+)*[[:space:]]+"
    merge_starts=false
    grep -qE "${git_sub}merge([[:space:]]|\$)" <<<"$bare" \
        && ! grep -qE '[[:space:]]merge[[:space:]]+--(abort|continue|quit)' <<<"$bare" && merge_starts=true

    # A merge after ';' runs whatever the command before it returned: a failed pnpm check or test
    # still merged (2026-11-02, three times in a day). '&&' gates it on that exit.
    if perl -0777 -ne 'exit !/;\s*(?:[A-Za-z_]\w*=\S*\s+)*git(?:\s+-C\s+\S+)*\s+merge(?!\s+--(?:abort|continue|quit))(?:\s|$)/m' <<<"$bare"; then
        deny "A git merge after ';' runs whatever the command before it returned, so a failed check or test still merges (2026-11-02). Join them with '&&': pnpm check && git merge --ff-only <branch>. A pipe in front of the '&&' passes only the last command's exit, so run the check to a log file first (pnpm check > \"\$CLAUDE_JOB_DIR/tmp/check.log\" 2>&1 && git merge ...), then retry."
    fi

    # A team folder's branch stays linear: no merge commit, no rebase that keeps one.
    if { $merge_starts && ! grep -qE '[[:space:]]--ff-only([[:space:]]|$)' <<<"$bare"; } \
        || grep -qE "${git_sub}rebase([[:space:]]+[^;&|]*)?[[:space:]](--rebase-merges|-r)([[:space:]=]|\$)" <<<"$bare"; then
        team=$(team_folder "$(run_folder '(?:merge|rebase)')")
        [ -n "$team" ] \
            && deny "A branch in ${team%%$'\t'*} stays linear: rebase with a plain git rebase origin/main, never --rebase-merges, and merge only with git merge --ff-only, never into a merge commit${team#*$'\t'}. Then retry."
    fi

    # A team folder's clones are shared, and stash@{0} is whoever stashed last: a bare pop
    # applied a peer session's stash (2026-08-14). The ref is often quoted, so it is read whole.
    if grep -qE "${git_sub}stash[[:space:]]+(pop|apply)([[:space:]]|\$)" <<<"$bare" \
        && ! grep -qE 'stash@\{[0-9]+\}' <<<"$cmd" \
        && team=$(team_folder "$(run_folder stash)") && [ -n "$team" ]; then
        deny "The clones in ${team%%$'\t'*} are shared, and a bare git stash pop or apply takes stash@{0}, whoever stashed last: on 2026-08-14 it applied a peer session's stash. To test another ref, use git worktree add <path> <ref>, which touches no shared state. To restore your own stash, run git stash pop stash@{n} with the ref your git stash push printed (git stash list shows each message). Then retry."
    fi

    # In a team folder the repo's npm scripts are what CI runs: npx jest, tsc or eslint skip its flags
    # and configs. npx prettier --write stays, for the folders npm run prettier skips.
    if grep -qE '(^|[^[:alnum:]_-])npx([[:space:]]+-[^[:space:]]+)*[[:space:]]+(jest|tsc|eslint)([[:space:]]|$)' <<<"$bare" \
        && team=$(team_folder "$(run_folder npx)") && [ -n "$team" ]; then
        deny "In ${team%%$'\t'*}, run the scripts CI runs, not npx: npm test -- <path> for jest, npm run typecheck for tsc, npm run lint for eslint${team#*$'\t'}. npx prettier --write <path> stays allowed. Then retry."
    fi

    # A commit runs the repo's gate, which can outlast the Bash timeout and fail in its middle:
    # a filter cuts the failure text and timeout+tail reports the kill as exit 0. Redirections
    # like 2>&1 are dropped first so their & doesn't end the pipeline.
    commit="git([[:space:]]+-C[[:space:]]+[^[:space:]]+)*[[:space:]]+commit([[:space:]]|$)"
    piped=$(perl -pe 's/[0-9]*>&[0-9-]+//g' <<<"$bare")
    if grep -qE "${at_cmd}${commit}[^;&|]*\|&?[[:space:]]*(tail|head|grep)([[:space:]]|$)" <<<"$piped" \
        || grep -qE "${at_cmd}g?timeout([[:space:]]+[^;&|[:space:]]+)*[[:space:]]+${commit}" <<<"$bare"; then
        deny "A git commit's gate output gets cut by tail, head or grep, and timeout hides its kill. Run the commit with the Bash tool's run_in_background and no timeout, its output to a log file: git commit -m <msg> > \"\$CLAUDE_JOB_DIR/tmp/commit.log\" 2>&1, then read the log once the completion notice arrives."
    fi

    # A script under src/commands/scripts/ run with --apply waits for a typed confirm word on stdin,
    # which the Bash tool never types: it hung silently 4 times. Every such prompt ("Type "<word>"
    # to proceed") runs only under --apply. Its stdin is supplied by an earlier pipeline stage, a
    # here-string or heredoc, or a < file that is not /dev/null. Quoted text keeps a script path but
    # loses its separators and its --apply, so a commit message or a note that names the flag is not
    # taken for a run. The refusal names the word from the script's source, read from the folder the
    # command runs in.
    if [[ "$cmd" == *src/commands/scripts/* && "$cmd" == *--apply* ]] \
        && script=$(perl -0777 -ne '
            s/<<-?[ \t]*([\x27"]?)(\w+)\1[^\n]*\n.*?\n[ \t]*\2[ \t]*(\n|$)/<<<heredoc\n/gs;
            s{\x27([^\x27]*)\x27|"((?:\\.|[^"\\])*)"}{ (my $x = $1 // $2) =~ tr/;&|<\n/     /; $x =~ s/--apply/--quoted/g; $x }ge;
            s/[0-9]*>&[0-9-]+//g; s/\|&/|/g;
            for my $list (split /&&|\|\||[;&\n]/) {
                my @stages = split /\|/, $list;
                for my $i (0 .. $#stages) {
                    my $s = $stages[$i];
                    next unless $s =~ m{(\S*src/commands/scripts/\S+)};
                    my $path = $1;
                    next unless $s =~ /(^|\s)--apply(\s|=|$)/;
                    next if $i > 0 || $s =~ /<<<|<\s*(?!\/dev\/null)[^\s<]/;
                    print "$path\n";
                    exit 0;
                }
            }
            exit 1' <<<"$cmd"); then
        src=$script
        [[ "$src" == /* ]] || src="$(run_folder '(?!)')/$src"
        # The word: the script's own prompt, else the prompts of the ./lib modules it imports (a
        # MigrationScript asks "apply", the rollback runner its CONFIRM_WORD), each ${NAME} read
        # from a const in the same file. A script that throws "needs a terminal" refuses a pipe.
        said='"apply"' terminal=false
        if [[ -f "$src" ]]; then
            words=$(perl -e '
                use File::Basename;
                sub text { open my $h, "<", $_[0] or return ""; local $/; return <$h> }
                sub words {
                    my $t = text($_[0]);
                    my @w;
                    for my $w ($t =~ /Type "([^"]+)" to proceed/g) {
                        my ($name) = $w =~ /^\$\{(\w+)\}$/;
                        my ($value) = $name ? $t =~ /\b\Q$name\E\s*=\s*\x27([^\x27]+)\x27/ : ();
                        push @w, $value // $w;
                    }
                    return @w;
                }
                my $src = $ARGV[0];
                my @w = words($src);
                @w = map { words(dirname($src) . "/$_.ts") } text($src) =~ m{from \x27(\./lib/[^\x27]+)\x27}g unless @w;
                my %seen;
                print join("\n", grep { !$seen{$_}++ } @w), "\n"' "$src")
            if [[ -n "$words" ]]; then
                said=$(perl -ne 'chomp; push @w, /^\$\{/ ? "the word its prompt prints for $_" : "\"$_\""; END { print join(" or ", @w) }' <<<"$words")
            fi
            grep -q 'needs a terminal' "$src" && terminal=true
        fi
        if $terminal; then
            deny "$script run with --apply asks for $said, and it refuses a stdin that is not a terminal, so neither the Bash tool nor a pipe can answer it. Read the dry run's target first. Then run the --apply command in this thread's bb terminal, through visor_go when it reaches a real system, where the user types $said. Outside bb, ask the user to run it in their own terminal."
        fi
        deny "$script run with --apply waits on stdin for $said, which the Bash tool never types, so it hangs with no output. Read the dry run's target first, then pipe the word in, in the foreground: printf '<word>\n' | <command> --apply, with <word> $said. Then retry."
    fi

    # Claude Code can't rule out a sed write (w, e, -i) into its own config, so on a file
    # under a .claude directory it prompts for any sed but line-number prints, and allow rules
    # don't reach that check. Only auto and bypassPermissions run it unasked. A session's own
    # scratch (.claude/jobs) isn't prompted, and a path behind a $VAR can't be resolved here, so
    # both are left alone. Shell-parsed, since sed scripts carry quoted ; and |.
    mode=$(jq -r '.permission_mode // ""' <<<"$input")
    if [[ "$mode" != auto && "$mode" != bypassPermissions ]] \
        && [[ "$cmd" == *sed* && ( "$cmd" == *.claude* || "$cwd" == *.claude* ) ]] \
        && python3 -I - "$cmd" "${cwd:-$PWD}" <<'PY'
import os, re, shlex, sys
from pathlib import PurePath

cmd, cwd = sys.argv[1], sys.argv[2]
lex = shlex.shlex(cmd, posix=True, punctuation_chars=';&|()\n')
lex.whitespace, lex.whitespace_split, lex.commenters = ' \t\r', True, ''
try:
    tokens = list(lex)
except ValueError:
    sys.exit(1)

commands = [[]]
for t in tokens:
    if t and set(t) <= set(';&|()\n'):
        commands.append([])
    else:
        commands[-1].append(t)

line_prints = re.compile(r'^\s*\d+(,\d+)?p(\s*;\s*\d+(,\d+)?p)*\s*;?\s*$')
def under_claude(a):
    if '$' in a or (cwd is None and not a.startswith(('/', '~'))):
        return False
    parts = PurePath(os.path.join(cwd or '', os.path.expanduser(a))).parts
    i = parts.index('.claude') if '.claude' in parts else -1
    return i >= 0 and parts[i + 1:i + 2] != ('jobs',)

for words in commands:
    while words and re.match(r'^[A-Za-z_]\w*=', words[0]):
        words = words[1:]
    if not words:
        continue
    if words[0] == 'cd':
        to = words[1] if len(words) > 1 else '~'
        cwd = None if '$' in to or to == '-' or (cwd is None and not to.startswith(('/', '~'))) \
            else os.path.join(cwd or '', os.path.expanduser(to))
        continue
    if os.path.basename(words[0]) not in ('sed', 'gsed'):
        continue
    quiet, scripts, positional, args = False, [], [], iter(words[1:])
    for a in args:
        if a in ('-e', '--expression'):
            scripts.append(next(args, ''))
        elif a in ('-f', '--file') or a.startswith('--file='):
            scripts.append('')
        elif a in ('-n', '--quiet', '--silent'):
            quiet = True
        elif a.startswith('-') and not a.startswith('--') and len(a) > 1:
            quiet = quiet or 'n' in a
        else:
            positional.append(a)
    if not scripts and positional:
        scripts.append(positional.pop(0))
    if any(under_claude(f) for f in positional) and not (quiet and all(line_prints.match(s) for s in scripts)):
        sys.exit(0)
sys.exit(1)
PY
    then
        deny "Claude Code asks permission for this sed whatever the allow rules say: on a file under a .claude directory only line-number prints (sed -n 'N,Mp') run unprompted. Read the file with the Read tool (offset and limit for a part), print a section with awk '/^## Start/,/^## End/' <file>, or find the lines with grep -n and print them with sed -n 'N,Mp'. To change the file, use Edit. Then retry."
    fi

    # A project folder under ~/.claude/projects is named -Users-<user>-..., so a path relative to
    # it is read as options: jq "Unknown option -U", basename and cat "illegal option -- U"
    # (papercuts 2026-10-13 to 2026-10-30). A word is read after shell unquoting, heredoc bodies
    # left out, so -Users- inside a longer quoted string passes, and so does any word after --.
    if [[ "$cmd" == *-Users-* ]] && perl -0pe 's/<<-?[ \t]*([\x27"]?)(\w+)\1[^\n]*\n.*?\n[ \t]*\2[ \t]*(\n|$)/\n/gs' <<<"$cmd" | python3 -I -c '
import shlex, sys
lex = shlex.shlex(sys.stdin.read(), posix=True, punctuation_chars=";&|()\n")
lex.whitespace, lex.whitespace_split, lex.commenters = " \t\r", True, ""
try:
    tokens = list(lex)
except ValueError:
    sys.exit(1)
ended = False
for t in tokens:
    if t and set(t) <= set(";&|()\n"):
        ended = False
    elif t == "--":
        ended = True
    elif not ended and t.startswith("-Users-"):
        sys.exit(0)
sys.exit(1)
'; then
        deny "A word starting with -Users- (a folder under ~/.claude/projects) is read as options: jq says Unknown option -U, basename and cat say illegal option -- U. Name it ./-Users-... or by its absolute path (~/.claude/projects/-Users-...), and take a base name with \${f##*/}, then retry."
    fi
    ;;

Agent)
    name=$(jq -r '.tool_input.name // ""' <<<"$input")
    prompt=$(jq -r '.tool_input.prompt // ""' <<<"$input")
    if [ -n "$name" ] && ! grep -q 'SendMessage' <<<"$prompt"; then
        deny "A named Agent's final report is silently dropped. Omit name, or keep it and tell the agent in its prompt to deliver its report with SendMessage({to: 'main', message: <full report>})."
    fi
    ;;

mcp__claude_ai_Atlassian__createJiraIssue|mcp__claude_ai_Atlassian__editJiraIssue|mcp__claude_ai_Atlassian__addCommentToJiraIssue|mcp__claude_ai_Atlassian__addWorklogToJiraIssue|mcp__claude_ai_Atlassian__createConfluencePage|mcp__claude_ai_Atlassian__updateConfluencePage|mcp__claude_ai_Atlassian__createConfluenceFooterComment|mcp__claude_ai_Atlassian__createConfluenceInlineComment|mcp__claude_ai_Slack__slack_send_message|mcp__claude_ai_Slack__slack_send_message_draft|mcp__claude_ai_Slack__slack_schedule_message|mcp__claude_ai_Slack__slack_create_canvas|mcp__claude_ai_Slack__slack_update_canvas|mcp__claude_ai_Notion__notion-create-pages|mcp__claude_ai_Notion__notion-update-page|mcp__claude_ai_Notion__notion-create-comment)
    jq -c '.tool_input' <<<"$input" | has_em && deny "$EM_REASON"
    ;;
esac

exit 0
