#!/usr/bin/env node
// Usage: node scripts/ship-lab.mjs [build|dev|preview]
// Uses the existing installed Vite/Three.js dependencies and shared ship source.
import { fileURLToPath } from 'node:url';

const usage = `Standalone Ship Lab

  node scripts/ship-lab.mjs build    Build only the ship editor and walkthrough.
  node scripts/ship-lab.mjs dev      Serve source at http://127.0.0.1:5189/ship-lab.html
  node scripts/ship-lab.mjs preview  Serve dist-ship-lab at http://127.0.0.1:4190/ship-lab.html

Run from any directory; dependencies must already be installed in universe-atlas.
Build output: universe-atlas/dist-ship-lab/ (separate from Atlas dist/).
Deploy that whole directory to an HTTP static host and open ship-lab.html.
Both HTML pages must stay together on the same origin for boarding/session state.
Relative routes support hosting beneath a subdirectory; no SPA rewrite is needed.
The standalone back links return to Ship Lab. Atlas source navigation is preserved.
The optional existing ship GLB is copied with its provenance and module sidecars.
Build runs Vite only; it does not run TypeScript checks or tests, generate assets,
or publish anything. Existing dist-ship-lab output is replaced on each build.
`;

const args = process.argv.slice(2);
const command = args[0] ?? 'help';
if (args.length > 1 || !['build', 'dev', 'preview', 'help', '--help', '-h'].includes(command)) {
  console.error(usage);
  process.exitCode = 1;
} else if (['help', '--help', '-h'].includes(command)) {
  console.log(usage);
} else {
  try {
    const { build, createServer, preview } = await import('vite');
    const configFile = fileURLToPath(new URL('../vite.ship-lab.config.ts', import.meta.url));
    if (command === 'build') {
      await build({ configFile });
      console.log('Standalone Ship Lab built in dist-ship-lab/. Static entry: ship-lab.html');
    } else if (command === 'dev') {
      const server = await createServer({ configFile });
      await server.listen();
      server.printUrls();
      console.log('Ship Lab entry: http://127.0.0.1:5189/ship-lab.html');
    } else {
      const server = await preview({ configFile });
      server.printUrls();
      console.log('Ship Lab entry: http://127.0.0.1:4190/ship-lab.html');
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
