import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const root = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(root, 'dist-ship-lab');
const pages = ['ship-lab.html', 'spaceship-lab.html'];
// The runtime loads this GLB by its page-relative name. Preserve its existing
// provenance and module catalogue alongside it; do not copy Atlas's public tree.
const shipAssets = [
  'assets/spaceship/spacecraft-kit.glb',
  'assets/spaceship/spacecraft-kit.glb.asset.json',
  'assets/spaceship/spacecraft-kit.modules.json',
];

function standaloneDelivery(): Plugin {
  return {
    name: 'standalone-ship-lab-delivery',
    configResolved(config) {
      if (resolve(config.root) !== root || resolve(config.root, config.build.outDir) !== outDir) {
        throw new Error('Standalone Ship Lab must use its project root and dedicated dist-ship-lab output directory.');
      }
      // Vite empties this dedicated output on build. Reject a junction/symlink
      // that could redirect that operation into Atlas dist or another directory.
      const existing = lstatSync(outDir, { throwIfNoEntry: false });
      if (existing && (!existing.isDirectory() || existing.isSymbolicLink()
        || relative(realpathSync(root), realpathSync(outDir)) !== 'dist-ship-lab')) {
        throw new Error('Standalone Ship Lab output must be a real dist-ship-lab directory inside the project.');
      }
    },
    transformIndexHtml: {
      order: 'pre',
      handler(html, context) {
        if (!pages.some(page => resolve(context.filename) === resolve(root, page))) return html;
        // Keep the source pages and Atlas navigation unchanged. Child boarding
        // still overrides this same .back anchor with its stateful return route.
        const standaloneHtml = html.replace('<title>Ship Lab · Universe Atlas</title>', '<title>Ship Lab</title>');
        return standaloneHtml.replace(/<a\b[^>]*\bhref=(['"])\.\/lab-center\.html\1[^>]*>[\s\S]*?<\/a>/g,
          anchor => anchor.replace('./lab-center.html', './ship-lab.html').replace(/>[^<]*<\/a>$/, '>← Ship Lab</a>'));
      },
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const pathname = new URL(request.url ?? '/', 'http://ship-lab.local').pathname;
        const asset = shipAssets.find(path => pathname === `/${path}`);
        if (!asset || (request.method !== 'GET' && request.method !== 'HEAD')) return next();
        try {
          const bytes = readFileSync(resolve(root, 'public', asset));
          response.setHeader('Content-Type', asset.endsWith('.glb') ? 'model/gltf-binary' : 'application/json');
          response.setHeader('Content-Length', bytes.byteLength);
          response.end(request.method === 'HEAD' ? undefined : bytes);
        } catch (error) { next(error); }
      });
    },
    generateBundle(_options, bundle) {
      for (const asset of shipAssets) {
        this.emitFile({ type: 'asset', fileName: asset, source: readFileSync(resolve(root, 'public', asset)) });
      }
      const sources = new Set([...pages, 'vite.ship-lab.config.ts']);
      for (const output of Object.values(bundle)) {
        if (output.type !== 'chunk') continue;
        for (const id of Object.keys(output.modules)) {
          if (id.startsWith('\0')) continue;
          const withoutQuery = id.split('?')[0];
          const absolute = resolve(withoutQuery);
          const projectPath = relative(root, absolute).split(/[\\/]/).join('/');
          if (projectPath.startsWith('src/')) sources.add(projectPath);
        }
      }
      const files = [...sources].sort().map(path => ({
        path,
        sha256: createHash('sha256').update(readFileSync(resolve(root, path))).digest('hex'),
      }));
      this.emitFile({ type: 'asset', fileName: 'ship-lab-build-source.json',
        source: `${JSON.stringify({ format: 'universe-atlas-ship-lab-build-source', schemaVersion: 1, files }, null, 2)}\n` });
    },
  };
}

export default defineConfig({
  root,
  base: './',
  publicDir: false,
  plugins: [standaloneDelivery()],
  server: { host: '127.0.0.1', port: 5189, strictPort: true },
  preview: { host: '127.0.0.1', port: 4190, strictPort: true },
  build: {
    outDir,
    emptyOutDir: true,
    rollupOptions: {
      input: Object.fromEntries(pages.map(page => [page.replace('.html', ''), resolve(root, page)])),
      output: {
        manualChunks(id) {
          if (id.includes('/node_modules/three/')) return 'three';
        },
      },
    },
  },
});
