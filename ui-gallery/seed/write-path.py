"""Prints the visor plugin's files that shape what seed.py stores: the files that write a task, its interview, its
priority and the decision records, with every file of the plugin they import, at any depth. bin/ui-gallery's
template_key hashes them, so a template is seeded again by a plugin that stores the seeds otherwise, and a change of
the panes alone (app/, components/) reuses it.

    python3 -I write-path.py <visor plugin folder>
"""
import os, re, sys

# Where `bb visor set`, `bb visor priority` and `bb visor record-import` write; the task's model comes with their imports.
WRITERS = ("domains/tasks/store.ts", "domains/ranks/index.ts", "domains/decisions/records.ts")
IMPORT = re.compile(r'from\s+"(\.\.?/[^"]+)"')

plugin = sys.argv[1]
seen, todo = set(), list(WRITERS)
while todo:
    file = todo.pop()
    if file in seen:
        continue
    seen.add(file)
    with open(os.path.join(plugin, file)) as f:
        source = f.read()
    for spec in IMPORT.findall(source):
        base = re.sub(r"\.js$", "", os.path.normpath(os.path.join(os.path.dirname(file), spec)))
        found = [each for each in (base, f"{base}.ts", f"{base}.tsx", f"{base}/index.ts") if os.path.isfile(os.path.join(plugin, each))]
        if not found:
            sys.exit(f"write-path: {file} imports {spec}, which is no file of the plugin")
        todo.append(found[0])
print("\n".join(sorted(seen)))
