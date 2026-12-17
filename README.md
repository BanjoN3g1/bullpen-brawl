# Bullpen Brawl

A 3D, mobile-first office platform fighter. Coworkers launch each other out the windows of a Market Street office.

- `npm install`, then `npx vite` to run locally, `npx vite build` to build.
- Pushing to `main` deploys to GitHub Pages (Settings > Pages > Source: GitHub Actions).
- `ARTIFACT=1 npx vite build` makes a preview build that loads Babylon.js from a CDN and has online rooms turned off.

Code map: `src/sim` (match rules, fighters, items, deal breaks, bots), `src/render` (3D office, fighters, camera), `src/input` (Tap or Drag touch controls), `src/net` (online rooms over WebRTC), `src/main.js` (menus and HUD).
