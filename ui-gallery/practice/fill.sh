#!/usr/bin/env bash
# fill.sh threads|tasks - fill a fenced practice bb with the sample day and one task per state of the model.
# bin/press-walk runs both inside the fence, by practice-fence run <port>, on the bb's own copy of the worktree.
#
# threads makes the repos, a thread per sample and the chief. bin/press-walk then saves that bb once, and each walk starts
# from a copy: each thread's agent runs until its bb ends, at 50 MB (2026-12-27), and 130 of them took 6.5 GB. tasks sets
# each sample's task and plays its scene, on a bb that started since: the plugin sends on, lands or closes the tasks it
# finds at rest as it loads.
set -euo pipefail
tree="$(cd "$(dirname "$0")/../.." && pwd)"
root="$(dirname "$tree")"
seed="$tree/ui-gallery/seed"
practice="$tree/ui-gallery/practice"
repos="$root/repos"
export VISOR_SEEDS=walk VISOR_STATES="$root/states.json"

mkdir -p "$repos"
node --import "$tree/bb-plugin-visor/test/support/ts-resolve.mjs" "$practice/seeds.mjs" "$tree/bb-plugin-visor" "$root"
case "${1:-}" in
    threads) python3 -I "$seed/template.py" "$PRACTICE_PORT" "$repos" ;;
    tasks)
        set_config() { "$tree/bin/practice-bb" bb plugin config visor set "$1" "$2" > /dev/null; }
        set_config projects "{\"$repos/kit\":{\"landing\":\"main\",\"check\":\"true\"},\"$repos/shop\":{\"landing\":\"pull-request\",\"check\":\"true\"}}"
        set_config reviewSources "[]"
        set_config tools "{\"realSystemHook\":\"$tree/claude/guards/hooks/gate-real-systems.sh\",\"heavySuite\":\"$repos/heavy-suite\",\"showTell\":\"/usr/bin/false\"}"
        python3 -I "$seed/seed.py" "$PRACTICE_PORT" "$root/seeded.json" "$root/data/thread-storage"
        python3 -I "$practice/tasks.py" "$root/seeded.json" "$root/tasks.json"
        python3 -I "$seed/play.py" play "$PRACTICE_PORT" "$root/seeded.json" "$repos"
        ;;
    *) echo "usage: fill.sh threads|tasks" >&2; exit 2 ;;
esac
