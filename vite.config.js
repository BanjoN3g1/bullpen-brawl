import { defineConfig } from 'vite';
import path from 'node:path';

// Default build: everything bundled, relative paths for GitHub Pages.
// ARTIFACT=1 build: Babylon.js loads from the jsDelivr CDN and online rooms are stubbed,
// because the claude.ai preview frame allows only CDN scripts and blocks WebRTC.
const artifact = !!process.env.ARTIFACT;
export default defineConfig({
  base: './',
  build: { outDir: artifact ? 'dist-artifact' : 'dist', chunkSizeWarningLimit: 6000 },
  resolve: artifact ? {
    alias: [
      { find: /^\.\/bjs\.js$/, replacement: path.resolve('src/render/bjs-cdn.js') },
      { find: /^peerjs$/, replacement: path.resolve('src/net/peer-stub.js') },
    ],
  } : {},
  plugins: artifact ? [{
    name: 'cdn-babylon',
    transformIndexHtml: (html) => html.replace('</head>', '<script src="https://cdn.jsdelivr.net/npm/babylonjs@9.38.1/babylon.js"></script>\n<script src="https://cdn.jsdelivr.net/npm/babylonjs-loaders@9.38.1/babylonjs.loaders.min.js"></script>\n</head>'),
  }] : [],
});
