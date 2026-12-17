// Artifact build: the preview frame blocks WebRTC, so online rooms are unavailable there.
export default class Peer {
  constructor() { this.h = {}; setTimeout(() => this.h.error && this.h.error({ type: 'Online rooms work on the GitHub Pages version' }), 50); }
  on(ev, fn) { this.h[ev] = fn; }
  destroy() {}
}
