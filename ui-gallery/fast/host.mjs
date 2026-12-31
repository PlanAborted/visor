// The fast path's fixture host: the visor plugin's own server (server.ts) on the SDK's fake host, every seed of
// seed/seeds.py set through the plugin's `bb visor set`, which parses it with the plugin's taskSchema, its decision
// records imported through `bb visor record-import`, the chief's own (which that import refuses) set where the plugin
// reads records kept before its database, and a chief thread kept where the plugin keeps it. So the panes
// read tasks the plugin itself made, with no practice bb, no thread and no model turn.
//
// It runs in a Node started with the plugin's TypeScript resolver: node --import <plugin>/test/support/ts-resolve.mjs.
import { usesFixture } from '../fixtures.mjs';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const HERE = path.dirname(new URL(import.meta.url).pathname);
const CREATED = Date.UTC(2026, 0, 1);

/** A seed's thread id: thr_ and its name's letters and digits (seeds.py names stay distinct that way). */
export const threadOf = (name) => `thr_${name.replace(/[^a-z0-9]/g, '')}`;
/** The chief's thread: no seed is named chief. */
export const CHIEF = threadOf('chief');

/** Each swarm part's lead, by the names of their seeds (seed/swarm.py's parts). */
const leadsOf = (seeds) => Object.fromEntries(Object.entries(seeds).flatMap(([name, { parts }]) => Object.values(parts ?? {}).map((part) => [part, name])));

/** A seed's task: a swarm's lead with its parts' threads, a part with its lead's, and the step its waits names waiting on the other seed's thread, named as visor_step names it: its keys, else its title. */
function linked(name, seeds) {
  const { waits, task, parts } = seeds[name];
  if (parts) return { ...task, swarm: { ...task.swarm, threads: Object.fromEntries(Object.entries(parts).map(([part, of]) => [part, threadOf(of)])) } };
  if (task.part) return { ...task, part: { ...task.part, lead: threadOf(leadsOf(seeds)[name]) } };
  if (!waits) return task;
  const other = seeds[waits.on];
  const waitsOnName = other.task.keys?.join(', ') || other.title;
  return { ...task, steps: task.steps.map((step, index) => (index + 1 === waits.step ? { ...step, waitsOn: threadOf(waits.on), waitsOnName } : step)) };
}

/** The seed whose ask the user looked at. */
const LOOKED_AT = 'built';
/** The titles of threads that hold no task: the task list's Other threads. */
const LOOSE = ['Which flour for the winter', 'A name for the loyalty card, and what stands behind it', 'Weekly numbers'];
/** When an archived seed closed: an hour ago, within the reach of the task list's Done group. */
const CLOSED = Date.now() - 60 * 60_000;

/** A seed's project id: proj_ and its project's name. */
const projectOf = (name) => `proj_${name.replace(/[^a-z0-9]/g, '')}`;

const NOTHING_RUNS = { backgroundAgents: 0, backgroundCommands: 0 };
/** What bb counts as running in the background of a thread, from its stored events. */
function runsIn(events) {
  const ended = new Set(events.filter(({ type }) => type === 'item/backgroundTask/completed').map(({ data }) => data.item.id));
  const jobs = events.filter(({ type, data }) => type === 'item/started' && data.item.type === 'backgroundTask' && !ended.has(data.item.id));
  const agents = jobs.filter(({ data }) => data.item.taskType === 'local_agent').length;
  return { backgroundAgents: agents, backgroundCommands: jobs.length - agents };
}

/** A thread as bb's sidebar lists it: read, with the work in the background that `runs` counts, at rest or, when working, running a turn; `turn` is what else bb says of its session's turn (a seed's `turn`). */
function listed(id, title, projectId, working, turn = null, parentThreadId = null, runs = NOTHING_RUNS) {
  const status = turn?.status ?? (working ? 'active' : 'idle');
  return {
    id, projectId, title, titleFallback: null, displayTitle: title, parentThreadId, lifecycleOwnerThreadId: null,
    parentNotifications: 'auto', sourceThreadId: null, sectionId: null, originKind: null, originPluginId: null, providerId: 'acp-stub',
    status, runtimeStatus: status, queuedWork: turn?.queuedWork ?? 'none', hasPendingInteraction: false,
    activity: { workflows: 0, ...runs, planMode: 0 }, indicator: working ? 'runtime' : 'none', indicatorLabel: working ? 'Thread working' : null,
    isUnread: false, isPinned: false, pinnedAt: null, pinSortKey: null, isArchived: false, archivedAt: null,
    href: `/projects/${projectId}/threads/${id}`, isHidden: false, environment: null, host: null,
    createdAt: CREATED, updatedAt: CREATED, lastReadAt: CREATED, latestAttentionAt: CREATED,
  };
}

/**
 * bb's usage contract as one normal login of the machine answers it, with no account pool and no window spent. The pool's
 * accounts, in every state, are in overviewFixture (fixtures.mjs).
 */
const USAGE_SOURCES = {
  experimental_discoverRpc: async ({ method }) => [{ pluginId: 'provider-claude-code', displayName: 'Claude Code', method }],
  callRpc: async ({ method, outputSchema }) => {
    const window = (kind, label, usedPercent, resetsIn) => ({ kind, id: kind, label, usedPercent, resetsAt: new Date(Date.now() + resetsIn * 3_600_000).toISOString(), model: null, cost: null });
    const answers = {
      'provider-usage.v1.listResources': { resources: [{ accountKey: null, id: 'login', providerId: 'claude-code', label: 'Claude Code', scope: { kind: 'host', hostId: 'host_1', hostName: 'Mac' } }] },
      'provider-usage.v1.getResource': { accountKey: null, observedAt: Date.now(), usage: { status: 'ok', planLabel: 'Team', windows: [window('five-hour', 'Five-hour limit', 36, 3), window('weekly', 'Weekly limit', 65, 46)] } },
    };
    if (!answers[method]) throw new Error(`the fixture host has no answer to ${method}`);
    return outputSchema.parse(answers[method]);
  },
};

/**
 * Starts the plugin on a fake host and sets every seed. Gives back the seeds, each seed's thread by its name, the
 * projects as bb's sidebar lists them and each thread's project, the threads the sidebar lists (the chief's included,
 * a seed marked archive left out), the archived seeds as bb lists a thread closed an hour ago, the plugin's rpc as
 * bb's server answers it, and dispose. A seed or record the plugin refuses throws.
 */
export async function startFixtureHost(pluginDir) {
  // UI_GALLERY_SEEDS names a file of seeds and records in seeds.py's shape, kept outside the repo (a real task's record).
  const given = process.env.UI_GALLERY_SEEDS;
  const { seeds, records, chiefRecords = [] } = JSON.parse(given ? fs.readFileSync(given, 'utf8') : execFileSync('python3', ['-I', path.join(HERE, '../seed/seeds.py')], { encoding: 'utf8' }));
  const { createFakePluginHost } = await import(pathToFileURL(path.join(pluginDir, 'node_modules/@get-bb/plugin-sdk/dist/testing/index.js')));
  const plugin = (await import(pathToFileURL(path.join(pluginDir, 'server.ts')))).default;
  const names = Object.keys(seeds);
  const titleOf = { ...Object.fromEntries(names.map((name) => [threadOf(name), seeds[name].title])), [CHIEF]: 'Chief' };
  // The chief runs in the shop project, as the practice bb's does.
  const projectIdOf = { ...Object.fromEntries(names.map((name) => [threadOf(name), projectOf(seeds[name].project)])), [CHIEF]: projectOf('shop') };
  const parentOf = Object.fromEntries(Object.entries(leadsOf(seeds)).map(([part, lead]) => [threadOf(part), threadOf(lead)]));
  const projects = [...new Set(Object.values(projectIdOf))];
  const open = [...names.filter((name) => !seeds[name].archive).map(threadOf), CHIEF];
  // A task's landing is its project's, read from the projects setting by the project's folder: a project lands as
  // its seeds name it (seeds.py's landing), so an Evaluate sheet on one that lands on main reads Accept and merge into main.
  const folderOf = (projectId) => `/practice/${projectId.slice('proj_'.length)}`;
  const landingOf = Object.fromEntries(names.filter((name) => seeds[name].task.landing).map((name) => [folderOf(projectOf(seeds[name].project)), { landing: seeds[name].task.landing }]));
  const channels = { mobileEnabled: true, webEnabled: true, desktopEnabled: true };
  const working = new Set(names.filter((name) => seeds[name].working).map(threadOf));
  const turnOf = Object.fromEntries(names.filter((name) => seeds[name].turn).map((name) => [threadOf(name), seeds[name].turn]));
  // The number of tokens a seed says its task used, as a file of records gives it; the fixture answers for the rest.
  const ownUses = ({ threadIds }) => Object.fromEntries(names.filter((name) => seeds[name].use && threadIds.includes(threadOf(name))).map((name) => [threadOf(name), seeds[name].use]));
  const turnWaits = Object.entries(turnOf).flatMap(([threadId, { wait }]) => (wait ? [{ threadId, ...wait }] : []));
  // A seed's stored thread events (in the shape `bb thread log --json` gives them) up to its moment `eventsAt`,
  // moved to end now: the plugin's host folds them into what Claude does now, as it folds a live thread's.
  const eventsOf = Object.fromEntries(names.filter((name) => seeds[name].events).map((name) => {
    const moved = Date.now() - seeds[name].eventsAt;
    return [threadOf(name), seeds[name].events.filter((event) => event.createdAt <= seeds[name].eventsAt).map((event) => ({ ...event, createdAt: event.createdAt + moved }))];
  }));
  const eventsPage = ({ threadId, afterSeq, beforeSeq, order = 'asc', limit = 100 }) => {
    const kept = (eventsOf[threadId] ?? []).filter((event) => (afterSeq === undefined || event.seq > afterSeq) && (beforeSeq === undefined || event.seq < beforeSeq));
    return (order === 'desc' ? kept.reverse() : kept).slice(0, limit);
  };
  // A seed's text files (seeds.py's files), by the storage folder the plugin reads them from.
  const textOf = Object.fromEntries(names.flatMap((name) => Object.entries(seeds[name].files ?? {}).filter(([, held]) => typeof held === 'string').map(([file, text]) => [`/storage/${threadOf(name)}/${file}`, text])));
  const { bb, harness } = createFakePluginHost({
    pluginId: 'visor',
    experimental_callHostRpc: async ({ method, input }) => {
      if (method !== 'readFiles') throw new Error(`the fixture host has no answer to ${method}`);
      return { files: input.paths.map((file) => ({ path: file, text: textOf[file] ?? null })) };
    },
    // Slack on, as on the laptop whose link runs, so Messages draws; the fake host runs no service, so no link opens.
    settings: { slack: JSON.stringify({ enabled: true, mute: [] }), projects: JSON.stringify(landingOf) },
    sdk: {
      threads: {
        get: async ({ threadId }) => ({ id: threadId, projectId: projectIdOf[threadId], environmentId: null, title: titleOf[threadId] ?? threadId, status: working.has(threadId) ? 'active' : 'idle', archivedAt: open.includes(threadId) ? null : CLOSED, parentThreadId: parentOf[threadId] ?? null }),
        list: async ({ threadIds = open } = {}) => threadIds.filter((id) => open.includes(id)).map((id) => ({ id, archivedAt: null, activity: { activeBackgroundCommandCount: 0, activeBackgroundAgentCount: 0 } })),
        update: async () => ({}),
        timeline: async () => ({ rows: [], timelinePage: { olderCursor: null } }),
        context: async () => ({ usage: null }),
        events: { list: async (args) => eventsPage(args) },
        // Each thread's storage folder, where a Built report's pictures live: the pane draws them from it.
        storageLocation: async ({ threadId }) => ({ hostId: 'host_1', storageRootPath: `/storage/${threadId}` }),
      },
      projects: { list: async () => projects.map((id) => ({ id, sources: [{ type: 'local_path', hostId: 'host_1', path: folderOf(id) }] })) },
      // bb's push-notifications settings, which the notifications switch beside Automatic reads and flips.
      // bb installed the plugin from its folder, so the plugin reads its skills there (kernel/installed.ts).
      plugins: { ...USAGE_SOURCES, getSource: async () => ({ requested: `path:${pluginDir}`, resolved: `path:${pluginDir}` }), getSettings: async () => ({ ok: true, schema: {}, values: channels }), updateSettings: async ({ values }) => (Object.assign(channels, values), { ok: true, schema: {}, values: channels }) },
    },
  });
  await bb.storage.kv.set('chief', { threadId: CHIEF });
  // The people list the seeds' Slack threads label their authors from (seed/base.py: Marie (PO)).
  await bb.storage.kv.set('slack:people', [{ id: 'U0MARIE', name: 'Marie', role: 'PO', github: 'marie-dev' }, { id: 'U0SAM', name: 'Sam', role: 'back-end dev' }]);
  // A DM brought to the chief that no task took: the plugin keeps who wrote last, never its text.
  const sebAt = ((Date.now() - 5 * 60_000) / 1000).toFixed(6);
  await bb.storage.kv.set('slack:atChief', { [`D0SAM:${sebAt}`]: { kind: 'im', people: ['Sam (back-end dev)'], last: { author: 'Sam (back-end dev)', text: null, mine: false, ts: sebAt } } });
  // The chief's decisions, with their reasons, where the plugin reads records kept before its database.
  await bb.storage.kv.set('records', chiefRecords);
  await plugin(bb);
  const run = async (argv, what) => {
    const ran = await harness.runCli(argv);
    if (ran.exitCode !== 0) throw new Error(`fixture host: the plugin refuses ${what}: ${ran.stderr}`);
  };
  for (const name of names) {
    await run(['set', threadOf(name), JSON.stringify(linked(name, seeds))], `the seed ${name}`);
    if (seeds[name].until) await harness.callRpc('defer_set', { threadId: threadOf(name), until: seeds[name].until });
    if (seeds[name].priority) await run(['priority', threadOf(name), seeds[name].priority], `the priority of ${name}`);
  }
  await run(['record-import', JSON.stringify(records)], 'the decision records');
  // The user looked at one of the asks: its mark on the task list is a ring. A file of seeds of its own may lack it.
  if (names.includes(LOOKED_AT)) {
    const { pageAsks } = await import(pathToFileURL(path.join(pluginDir, 'read/page.ts')).href);
    const looked = pageAsks(await harness.callRpc('task_get', { threadId: threadOf(LOOKED_AT) }), { working: false, pending: false }).map((ask) => ask.key);
    await harness.callRpc('seen_set', { threadId: threadOf(LOOKED_AT), keys: looked, waits: looked });
  }
  const slotWaits = names
    .filter((name) => seeds[name].slotWait)
    .map((name) => ({ threadId: threadOf(name), since: Date.now() - seeds[name].slotWait.minutes * 60_000, holder: seeds[seeds[name].slotWait.holder].title }));
  return {
    seeds,
    projects: projects.map((id) => ({ id, name: id.slice('proj_'.length), isPersonal: false, href: `/projects/${id}`, settingsHref: `/projects/${id}/settings` })),
    projectOf: (threadId) => projectIdOf[threadId],
    threads: Object.fromEntries(names.map((name) => [name, threadOf(name)])),
    // Three threads that hold no task stand beside them, one with words not read yet.
    sidebar: [...open.map((id) => listed(id, titleOf[id], projectIdOf[id], working.has(id), turnOf[id], parentOf[id], runsIn(eventsOf[id] ?? []))), ...LOOSE.map((title, index) => ({ ...listed(`thr_loose${index + 1}`, title, projectIdOf[open[0]], false), isUnread: index === 0 }))],
    archived: names.filter((name) => seeds[name].archive).map(threadOf).map((id) => ({ ...listed(id, titleOf[id], projectIdOf[id], false, null, parentOf[id]), isArchived: true, archivedAt: CLOSED })),
    // No heavy-suite runs here: the slot waits are the seeds' (seeds.py's slotWait), each holder named by its seed's title.
    // What a scene looks at is not kept, so no scene's marks hang on the ones drawn before it.
    rpc: (method, input) => (method === 'slot_waits' ? Promise.resolve(slotWaits) : method === 'turn_waits' ? Promise.resolve(turnWaits) : method === 'token_uses' ? Promise.resolve({ ...usesFixture(Object.fromEntries(names.map((name) => [name, threadOf(name)])), input), ...ownUses(input) }) : method === 'seen_set' ? Promise.resolve(null) : harness.callRpc(method, input)),
    dispose: () => harness.dispose(),
  };
}
