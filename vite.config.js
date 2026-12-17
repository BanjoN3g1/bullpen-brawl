import { defineConfig } from 'vite';
import path from 'node:path';
import fs from 'node:fs';

// Default build: everything bundled, relative paths for GitHub Pages.
// ARTIFACT=1 build: Babylon.js loads from the jsDelivr CDN and online rooms are stubbed,
// because the claude.ai preview frame allows only CDN scripts and blocks WebRTC.
const artifact = !!process.env.ARTIFACT;
export default defineConfig({
  base: './',
  define: { __MODEL_B64__: JSON.stringify(artifact) },
  build: { outDir: artifact ? 'dist-artifact' : 'dist', chunkSizeWarningLimit: 6000 },
  resolve: artifact ? {
    alias: [
      { find: /^\.\/bjs\.js$/, replacement: path.resolve('src/render/bjs-cdn.js') },
      { find: /^peerjs$/, replacement: path.resolve('src/net/peer-stub.js') },
    ],
  } : {},
  plugins: artifact ? [{
    name: 'cdn-babylon',
    // the preview host serves no .glb files, so ship the models as base64 text
    closeBundle: () => {
      const dir = path.resolve('dist-artifact/models');
      for (const f of fs.readdirSync(dir)) if (f.endsWith('.glb')) {
        fs.writeFileSync(path.join(dir, f + '.b64.txt'), fs.readFileSync(path.join(dir, f)).toString('base64'));
        fs.unlinkSync(path.join(dir, f));
      }
    },
    transformIndexHtml: (html) => html.replace('</head>', '<script src="https://cdn.jsdelivr.net/npm/babylonjs@9.38.1/babylon.js"></script>\n<script src="https://cdn.jsdelivr.net/npm/babylonjs-loaders@9.38.1/babylonjs.loaders.min.js"></script>\n</head>'),
  }] : [],
});
