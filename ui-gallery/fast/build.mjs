// Bundles the fast page's entry (entry.jsx) for the browser, with Bun:
//
//   bun build.mjs <plugin dir> <out file>
//
// Every bare import resolves from the plugin's own folder, so the page runs the plugin's React and SDK, the ones its
// built app was made against, and the gallery holds no copy of them that could drift.
const [pluginDir, outFile] = process.argv.slice(2);
const fromPlugin = {
  name: 'from-plugin',
  setup(build) {
    build.onResolve({ filter: /^[^./]/ }, (args) => ({ path: Bun.resolveSync(args.path, pluginDir) }));
    // The plugin's built app is served beside the page and loaded at run time, as bb loads it.
    build.onResolve({ filter: /^\/app\.js$/ }, (args) => ({ path: args.path, external: true }));
  },
};
const result = await Bun.build({ entrypoints: [`${import.meta.dir}/entry.jsx`], target: 'browser', format: 'esm', plugins: [fromPlugin] });
if (!result.success) {
  for (const log of result.logs) console.error(log);
  process.exit(1);
}
await Bun.write(outFile, result.outputs[0]);
