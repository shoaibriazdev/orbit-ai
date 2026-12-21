// Bundles the server into one file inside the Claude plugin, so the plugin works without this repository.
import { build } from 'esbuild';
await build({
  entryPoints: [new URL('./src/index.ts', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')],
  outfile: new URL('../../claude-plugin/orbit/server/orbit-mcp.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'),
  bundle: true, platform: 'node', format: 'esm', target: 'node20', legalComments: 'none',
  banner: { js: "import { createRequire as __orbitRequire } from 'node:module'; const require = __orbitRequire(import.meta.url);" },
});
console.log('Bundled claude-plugin/orbit/server/orbit-mcp.mjs');
