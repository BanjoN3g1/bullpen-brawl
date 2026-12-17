import './style.css';
import { Renderer } from './render/renderer.js';
import { Controls } from './input/controls.js';
import { createMatch, step, demoMove } from './sim/sim.js';
import { botInput } from './sim/bot.js';
import { CHARS, ITEMS, CONDITIONS, BREAKS, DOSSIER, ROSTER, LOCKED } from './sim/data.js';
import { Host, Client, makeCode } from './net/net.js';
import { initAudio, sfx, startMusic, stopMusic, musicIntense } from './ui/sound.js';

const $ = (sel, el = document) => el.querySelector(sel);
const app = $('#app');
const canvas = $('#game');
const ui = $('#ui');

const store = {
  get name() { return localStorage.getItem('bb_name') || 'Banker'; },
  set name(v) { localStorage.setItem('bb_name', v); },
  get char() { return localStorage.getItem('bb_char') || 'SBH'; },
  set char(v) { localStorage.setItem('bb_char', v); },
  get easy() { return localStorage.getItem('bb_easy') === '1'; },
  set easy(v) { localStorage.setItem('bb_easy', v ? '1' : '0'); },
  get bot() { return Number(localStorage.getItem('bb_bot') || 2); },
  set bot(v) { localStorage.setItem('bb_bot', String(v)); },
};

const BOT_NAMES = { 1: 'Summer Intern', 2: 'Associate', 3: 'MD' };
const TEAM_COLORS = ['#ff4d5a', '#2f86e0', '#3fc46b', '#ffb020'];
const ART = { SBH: 'art/sbh.jpg', AGR: 'art/agr.jpg', APTR: 'art/aptr.jpg' };

let renderer = null;
let controls = null;
let game = null; // { state, local, mode: 'local'|'host'|'client', ... }
let net = null;

function ensureRenderer() {
  if (renderer) return;
  renderer = new Renderer(canvas);
  controls = new Controls(ui, renderer, { easy: store.easy });
  controls.show(false);
  renderer.onFx = onFx;
  renderer.engine.runRenderLoop(loop);
}

// ---------------------------------------------------------------- screens
function screen(html, cls = '') {
  let el = $('#screen');
  if (!el) { el = document.createElement('div'); el.id = 'screen'; app.appendChild(el); }
  el.className = 'screen ' + cls;
  el.innerHTML = html;
  el.style.display = '';
  return el;
}
function hideScreen() { const el = $('#screen'); if (el) el.style.display = 'none'; }

function titleScreen() {
  const el = screen(`
    <div class="title-wrap">
      <div class="title-badge">333 MARKET ST · TMT GROUP</div>
      <h1 class="logo">BULLPEN<br><span>BRAWL</span></h1>
      <p class="sub">Work edition</p>
      <button class="big-btn pulse" id="clockin">CLOCK IN</button>
      <p class="hint">Best in landscape. Sound on.</p>
    </div>`, 'title');
  $('#clockin', el).onclick = () => { initAudio(); sfx.email(); goFullscreen(); ensureRenderer(); inbox(); };
}

function goFullscreen() {
  const d = document.documentElement;
  try { if (d.requestFullscreen && window.matchMedia('(pointer:coarse)').matches) d.requestFullscreen({ navigationUI: 'hide' }).catch(() => {}); } catch (e) { /* ignore */ }
  try { screen.orientation?.lock?.('landscape').catch(() => {}); } catch (e) { /* ignore */ }
}

function inbox() {
  leaveNet();
  const el = screen(`
    <div class="inbox">
      <div class="inbox-head"><b>Inbox</b> <span class="me">Signed in as <input id="nm" maxlength="14" value="${esc(store.name)}"></span></div>
      <button class="mail unread" id="m-quick"><b>Quick Match</b><span>1 vs 1 against a bot. Fastest way to fight.</span><em>now</em></button>
      <button class="mail unread" id="m-team"><b>Deal Team 2 vs 2</b><span>You and a bot teammate against two bots.</span><em>now</em></button>
      <button class="mail unread" id="m-online"><b>Play with Friends</b><span>Create a room or join with a 4-letter code.</span><em>now</em></button>
      <button class="mail" id="m-files"><b>Personnel Files</b><span>See every fighter in 3D: spin, zoom, and try their powers.</span><em>HR</em></button>
      <button class="mail" id="m-how"><b>How to Play</b><span>Tap or Drag controls in 20 seconds.</span><em>FYI</em></button>
      <button class="mail" id="m-set"><b>Settings</b><span>Easy mode: ${store.easy ? 'ON' : 'off'} · Bot level: ${BOT_NAMES[store.bot]}</span><em></em></button>
    </div>`, 'menu');
  $('#nm', el).onchange = (e) => (store.name = e.target.value.trim() || 'Banker');
  $('#m-quick', el).onclick = () => staffing({ mode: '1v1' });
  $('#m-team', el).onclick = () => staffing({ mode: '2v2' });
  $('#m-online', el).onclick = () => onlineMenu();
  $('#m-files', el).onclick = () => dossier(store.char, inbox);
  $('#m-how', el).onclick = () => howTo();
  $('#m-set', el).onclick = () => settings();
}

function settings() {
  const el = screen(`
    <div class="panel">
      <h2>Settings</h2>
      <label class="row"><span><b>Easy mode</b><br><small>Everything auto-aims. Good for first-timers.</small></span><input type="checkbox" id="easy" ${store.easy ? 'checked' : ''}></label>
      <div class="row"><span><b>Bot level</b></span>
        <div class="seg" id="lvl">${[1, 2, 3].map((l) => `<button data-l="${l}" class="${store.bot === l ? 'on' : ''}">${BOT_NAMES[l]}</button>`).join('')}</div></div>
      <button class="big-btn" id="back">Done</button>
    </div>`, 'menu');
  $('#easy', el).onchange = (e) => { store.easy = e.target.checked; controls.easy = store.easy; };
  el.querySelectorAll('#lvl button').forEach((b) => (b.onclick = () => { store.bot = Number(b.dataset.l); settings(); }));
  $('#back', el).onclick = inbox;
}

function howTo() {
  const el = screen(`
    <div class="panel how">
      <h2>How to play</h2>
      <div class="how-grid">
        <div><b>Left thumb</b><p>Touch anywhere on the left to get a stick. Move. Flick up to jump.</p></div>
        <div><b>ATTACK</b><p><u>Tap</u> auto-aims at the nearest rival. <u>Drag</u> to aim. <u>Drag and hold</u> to charge a smash, release to fire.</p></div>
        <div><b>SPECIAL</b><p><u>Tap</u> for your neutral special. <u>Drag up</u> to recover when you fall off. Drag sideways or down for other specials.</p></div>
        <div><b>BLOCK</b><p>Hold to block. Tap it next to someone to grab, then they get thrown.</p></div>
        <div><b>Camera</b><p>Follows you and keeps your rival in view. Drag the empty right side to look around. Double-tap it to snap back.</p></div>
        <div><b>Win</b><p>Hits raise <u>Stress %</u>. The more Stress, the farther you fly. Launch rivals out the windows. Last one with <u>Headcount</u> wins.</p></div>
      </div>
      <p class="small">Keyboard: WASD move, Space jump, J attack, U hold smash, K special (+W up, +S down), L block, H grab, I super, T taunt, arrows turn camera.</p>
      <button class="big-btn" id="back">Got it</button>
    </div>`, 'menu');
  $('#back', el).onclick = inbox;
}

function badge(id, picked, locked) {
  const c = CHARS[id];
  if (locked) return `<div class="badge locked"><div class="photo"><span>?</span></div><div class="bname">${id}</div><div class="btitle">Start date: TBD</div><div class="stamp">COMING SOON</div></div>`;
  return `<button class="badge ${picked ? 'picked' : ''}" data-c="${id}">
    <div class="lanyard"></div>
    <div class="photo" style="background-image:url(${ART[id]})"></div>
    <div class="bname">${c.name}</div>
    <div class="btitle">${c.title}</div>
    <div class="stats">${Object.entries(c.stats).map(([k, v]) => `<div><span>${k}</span><i style="width:${v * 10}%"></i></div>`).join('')}</div>
    ${picked ? '<div class="stamp">STAFFED</div>' : ''}
    <span class="file-btn" data-file="${id}">View 3D file</span>
  </button>`;
}

function staffing(opt) {
  let pick = store.char;
  let day = true;
  const draw = () => {
    const el = screen(`
      <div class="staffing">
        <div class="st-head"><button class="back" id="back">‹ Inbox</button><b>Staffing</b><span>${opt.mode === '2v2' ? 'Deal Team 2 vs 2' : 'Quick Match 1 vs 1'}</span></div>
        <div class="badges">${ROSTER.map((c) => badge(c, pick === c)).join('')}${LOCKED.map((c) => badge(c, false, true)).join('')}</div>
        <div class="st-foot">
          <div class="seg" id="room"><button data-d="1" class="${day ? 'on' : ''}">Book: Daytime floor</button><button data-d="0" class="${!day ? 'on' : ''}">Late night</button></div>
          <button class="big-btn" id="go">FIGHT</button>
        </div>
        <p class="quote">“${CHARS[pick].lines.select}”</p>
      </div>`, 'menu');
    el.querySelectorAll('.badge[data-c]').forEach((b) => (b.onclick = () => { pick = b.dataset.c; store.char = pick; sfx.pickup(); draw(); }));
    el.querySelectorAll('[data-file]').forEach((b) => (b.onclick = (ev) => { ev.stopPropagation(); sfx.pickup(); dossier(b.dataset.file, () => staffing(opt)); }));
    el.querySelectorAll('#room button').forEach((b) => (b.onclick = () => { day = b.dataset.d === '1'; draw(); }));
    $('#back', el).onclick = inbox;
    $('#go', el).onclick = () => {
      const rest = ROSTER.filter((c) => c !== pick); const other = rest[(Math.random() * rest.length) | 0];
      const lvl = store.bot;
      let players;
      if (opt.mode === '2v2') {
        players = [
          { char: pick, name: store.name, team: 0 },
          { char: other, name: 'Teammate (' + BOT_NAMES[lvl] + ')', team: 0, bot: lvl },
          { char: other, name: 'Rival ' + BOT_NAMES[lvl], team: 1, bot: lvl },
          { char: pick, name: 'Rival ' + BOT_NAMES[lvl] + ' 2', team: 1, bot: lvl },
        ];
      } else players = [{ char: pick, name: store.name, team: 0 }, { char: other, name: BOT_NAMES[lvl], team: 1, bot: lvl }];
      startLocal({ players, mode: opt.mode, day });
    };
  };
  draw();
}

// ---------------------------------------------------------------- personnel file (3D viewer)
const POWER_ROWS = [['nspec', 'Special'], ['sspec', 'Side special'], ['uspec', 'Up special'], ['dspec', 'Down special'], ['smash', 'Smash'], ['superm', 'Super']];
function dossier(id, back) {
  ensureRenderer();
  if (!ROSTER.includes(id)) id = ROSTER[0];
  const c = CHARS[id], d = DOSSIER[id];
  const state = createMatch({ players: [{ char: id, name: id, team: 0 }, { char: id === 'AGR' ? 'SBH' : 'AGR', name: '', team: 1 }], mode: '1v1', day: true });
  state.sandbox = true; state.phase = 'fight';
  const f = state.fighters[0], o = state.fighters[1];
  f.x = 0; f.y = 0; f.face = Math.PI / 2; f.inv = 0;
  o.st = 'out'; o.lives = 0; o.x = 80; o.y = -60;
  const view = { yaw: 0.45, pitch: 0.1, dist: 4.6, x: 0, y: 1.1, off: 1.55 };
  const demo = ['nspec', 'jab1', 'sspec', 'smash', 'dspec', 'fair', 'uspec', 'superm'];
  let next = 110, di = 0, queued = null;
  const viewer = {
    tick(s) {
      const idle = (f.st === 'idle' || f.st === 'walk') && f.ground;
      if (idle && Math.abs(f.x) > 0.02) { f.x *= 0.9; }
      if (queued && (idle || f.st === 'air')) { play(queued); queued = null; next = s.t + 200; }
      else if (idle && s.t >= next) { play(demo[di++ % demo.length]); next = s.t + 170; }
      // the camera tracks the fighter, pushed aside so the model sits clear of the file card
      const rx = Math.cos(view.yaw), k = view.off * view.dist / 4.4;
      view.x += (f.x - rx * k - view.x) * 0.12; view.y += (Math.max(1.1, f.y + 1.1) - view.y) * 0.1;
    },
  };
  const play = (mv) => {
    if (Math.abs(f.x) > 3) f.x = 0;
    f.face = Math.PI / 2; demoMove(state, f, mv);
    const names = { nspec: c.nspecName, sspec: c.sspecName, uspec: c.uspecName, dspec: c.dspecName, smash: c.smashName, superm: c.superName };
    const lab = $('#dz-now'); if (lab) lab.textContent = names[mv] || 'Combo';
    document.querySelectorAll('.dz-power').forEach((b) => b.classList.toggle('on', b.dataset.m === mv));
  };
  game = { state, local: 0, mode: 'local', demo: true, viewer, acc: 0, last: performance.now(), ended: true, mems: [{}, {}] };
  if (hud) { hud.root.remove(); hud = null; }
  renderer.setupFighters(state);
  renderer.viewer = view;
  controls.show(false);
  const i = ROSTER.indexOf(id);
  const el = screen(`
    <div class="dz">
      <div class="dz-card">
        <div class="dz-head"><button class="back" id="back">‹ Back</button><div class="dz-nav"><button id="prev">‹</button><button id="nextc">›</button></div></div>
        <div class="dz-name">${c.name}<small>${esc(c.title)}</small></div>
        <p class="dz-bio">${esc(d.bio)}</p>
        <div class="stats">${Object.entries(c.stats).map(([k, v]) => `<div><span>${k}</span><i style="width:${v * 10}%"></i></div>`).join('')}</div>
        <div class="dz-passive"><b>${esc(d.passive[0])}</b> ${esc(d.passive[1])}</div>
        <div class="dz-powers">${POWER_ROWS.map(([m, lab]) => `<button class="dz-power" data-m="${m}"><em>${lab}</em><b>${esc(m === 'smash' ? c.smashName : m === 'superm' ? c.superName : c[m + 'Name'])}</b><span>${esc(d.powers[m])}</span></button>`).join('')}</div>
        <p class="quote">“${esc(c.lines.select)}”</p>
        <div class="dz-locked">${LOCKED.map((x) => `<span>${x} · locked</span>`).join('')}</div>
      </div>
      <div class="dz-stage" id="dz-stage"><div class="dz-now" id="dz-now">Drag to spin · pinch to zoom</div><div class="dz-hint">Tap a power to see it</div></div>
    </div>`, 'dossier');
  const leave = () => { renderer.viewer = null; game = null; back(); };
  $('#back', el).onclick = leave;
  $('#prev', el).onclick = () => { renderer.viewer = null; game = null; dossier(ROSTER[(i + ROSTER.length - 1) % ROSTER.length], back); };
  $('#nextc', el).onclick = () => { renderer.viewer = null; game = null; dossier(ROSTER[(i + 1) % ROSTER.length], back); };
  el.querySelectorAll('.dz-power').forEach((b) => (b.onclick = () => { initAudio(); queued = b.dataset.m; }));
  // spin with one finger or the mouse, zoom with two fingers or the wheel
  const st = $('#dz-stage', el), pts = new Map();
  let pinch = 0;
  const clampV = () => { view.pitch = Math.max(-0.25, Math.min(1.2, view.pitch)); view.dist = Math.max(1.6, Math.min(9, view.dist)); };
  st.onpointerdown = (e) => { st.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); pinch = 0; };
  st.onpointermove = (e) => {
    const p = pts.get(e.pointerId); if (!p) return;
    if (pts.size === 1) { view.yaw -= (e.clientX - p[0]) * 0.011; view.pitch += (e.clientY - p[1]) * 0.007; }
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 2) { const [a, b] = [...pts.values()]; const dd = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) view.dist *= pinch / dd; pinch = dd; }
    clampV();
  };
  st.onpointerup = st.onpointercancel = (e) => { pts.delete(e.pointerId); pinch = 0; };
  st.onwheel = (e) => { e.preventDefault(); view.dist *= e.deltaY > 0 ? 1.1 : 0.9; clampV(); };
}

// ---------------------------------------------------------------- online
function leaveNet() { if (net) { net.close(); net = null; } }

function onlineMenu() {
  leaveNet();
  const el = screen(`
    <div class="panel">
      <h2>Play with Friends</h2>
      <p class="small">Everyone plays on their own phone. One person creates a room and texts the code.</p>
      <div class="online-grid">
        <button class="big-btn" id="create">Create Room</button>
        <div class="join"><input id="code" maxlength="4" placeholder="CODE" autocapitalize="characters"><button class="big-btn alt" id="join">Join</button></div>
      </div>
      <button class="back-btn" id="back">‹ Inbox</button>
    </div>`, 'menu');
  $('#back', el).onclick = inbox;
  $('#create', el).onclick = () => hostLobby();
  $('#join', el).onclick = () => { const c = $('#code', el).value.trim().toUpperCase(); if (c.length === 4) clientLobby(c); };
  const q = new URLSearchParams(location.search).get('room');
  if (q) $('#code', el).value = q.toUpperCase();
}

function hostLobby() {
  const code = makeCode();
  let status = 'Opening room...';
  let teamMode = '1v1';
  let fillBots = true;
  const host = new Host(code, (e) => {
    if (e.t === 'open') status = 'Room open. Text your friends the code.';
    if (e.t === 'error') status = 'Connection problem: ' + e.err;
    if (e.t === 'joined') { sfx.email(); }
    draw();
  });
  net = host;
  const draw = () => {
    if (game) return;
    const players = [{ name: store.name + ' (host)', char: store.char }, ...host.conns.map((c) => ({ name: c.name, char: c.char }))];
    const link = location.origin + location.pathname + '?room=' + code;
    const el = screen(`
      <div class="panel lobby">
        <h2>Room <span class="code">${code}</span></h2>
        <p class="small">${status}</p>
        <p class="small">Link: <input class="linkbox" readonly value="${link}"> <button class="mini" id="copy">Copy</button></p>
        <div class="plist">${players.map((p, i) => `<div class="pl"><i style="background:${TEAM_COLORS[teamOf(i, teamMode)]}"></i>${esc(p.name)} <b>${p.char}</b></div>`).join('')}</div>
        <div class="seg" id="tm"><button data-m="1v1" class="${teamMode === '1v1' ? 'on' : ''}">Free for all</button><button data-m="2v2" class="${teamMode === '2v2' ? 'on' : ''}">2 vs 2</button></div>
        <label class="row"><span>Fill empty spots with bots</span><input type="checkbox" id="fill" ${fillBots ? 'checked' : ''}></label>
        <div class="seg" id="mine">${ROSTER.map((c) => `<button data-c="${c}" class="${store.char === c ? 'on' : ''}">I'm ${c}</button>`).join('')}</div>
        <button class="big-btn" id="start" ${players.length < 2 && !fillBots ? 'disabled' : ''}>START</button>
        <button class="back-btn" id="back">‹ Close room</button>
      </div>`, 'menu');
    $('#copy', el).onclick = () => { navigator.clipboard?.writeText(link); $('#copy', el).textContent = 'Copied'; };
    el.querySelectorAll('#tm button').forEach((b) => (b.onclick = () => { teamMode = b.dataset.m; draw(); }));
    el.querySelectorAll('#mine button').forEach((b) => (b.onclick = () => { store.char = b.dataset.c; draw(); }));
    $('#fill', el).onchange = (e) => { fillBots = e.target.checked; draw(); };
    $('#back', el).onclick = () => { leaveNet(); onlineMenu(); };
    $('#start', el).onclick = () => {
      const plist = [{ char: store.char, name: store.name, conn: null }, ...host.conns.map((c) => ({ char: c.char, name: c.name, conn: c }))];
      const want = teamMode === '2v2' ? 4 : Math.max(2, plist.length);
      while (fillBots && plist.length < want) plist.push({ char: ROSTER[plist.length % ROSTER.length], name: 'Bot ' + BOT_NAMES[store.bot], bot: store.bot });
      const players = plist.map((p, i) => ({ char: p.char, name: p.name, team: teamOf(i, teamMode), bot: p.bot || 0, conn: p.conn }));
      startHost({ players, mode: teamMode === '2v2' ? '2v2' : '1v1', day: true }, host);
    };
  };
  draw();
}
function teamOf(i, mode) { return mode === '2v2' ? i % 2 : i; }

function clientLobby(code) {
  let status = 'Connecting to room ' + code + '...';
  const client = new Client(code, store.name, store.char, (e) => {
    if (e.t === 'connected') status = 'Connected. Waiting for the host to start.';
    if (e.t === 'error') status = 'Could not connect (' + e.err + '). Check the code.';
    if (e.t === 'closed') { if (game) endToMenu('The host left the room.'); else status = 'Room closed.'; }
    if (e.t === 'start') { startClient(e, client); return; }
    if (e.t === 'snap' && game && game.mode === 'client') { game.state = e.s; game.lastSnap = performance.now(); return; }
    if (e.t === 'rematch' && game) { return; }
    if (!game) draw();
  });
  net = client;
  const draw = () => {
    const el = screen(`
      <div class="panel lobby">
        <h2>Room <span class="code">${code}</span></h2>
        <p class="small">${status}</p>
        <div class="seg" id="mine">${ROSTER.map((c) => `<button data-c="${c}" class="${store.char === c ? 'on' : ''}">I'm ${c}</button>`).join('')}</div>
        <button class="back-btn" id="back">‹ Leave</button>
      </div>`, 'menu');
    el.querySelectorAll('#mine button').forEach((b) => (b.onclick = () => { store.char = b.dataset.c; client.send({ t: 'pick', char: store.char }); draw(); }));
    $('#back', el).onclick = () => { leaveNet(); onlineMenu(); };
  };
  draw();
}

// ---------------------------------------------------------------- match
function startLocal(opts) {
  const state = createMatch({ players: opts.players, mode: opts.mode, day: opts.day });
  beginGame({ state, local: 0, mode: 'local', opts, mems: opts.players.map(() => ({})) });
}

function startHost(opts, host) {
  const state = createMatch({ players: opts.players.map(({ conn, ...p }) => p), mode: opts.mode, day: opts.day });
  const conns = opts.players.map((p) => p.conn);
  host.conns.forEach((c) => { const slot = conns.indexOf(c); host.sendTo(c, { t: 'start', slot, s: state }); });
  beginGame({ state, local: 0, mode: 'host', host, conns, opts, mems: opts.players.map(() => ({})) });
}

function startClient(msg, client) {
  beginGame({ state: msg.s, local: msg.slot, mode: 'client', client, lastSnap: performance.now() });
}

function beginGame(g) {
  ensureRenderer();
  game = g;
  game.acc = 0; game.last = performance.now(); game.ended = false;
  renderer.setupFighters(g.state);
  renderer.camYaw = g.state.fighters[g.local].x < 0 ? Math.PI / 2 : -Math.PI / 2;
  hideScreen();
  controls.show(true);
  controls.easy = store.easy;
  buildHud(g.state);
  showIntro(g.state);
}

// test hook: when window.__bbManual is set, the page only advances through __bb.advance(frames)
let manualNow = 0;
function loop() {
  if (window.__bbManual && !loop.manual) return;
  const now = loop.manual ? manualNow : performance.now();
  const dt = Math.min(0.1, (now - (game?.last || now)) / 1000);
  if (game) game.last = now;
  if (!game) { renderer.scene.render(); return; }
  const g = game;
  if (g.mode === 'client') {
    const inp = controls.poll();
    g.client.send({ t: 'in', inp });
  } else {
    // the final blow plays out in slow motion
    g.acc += dt * (g.state.phase === 'over' && g.state.phaseT < 40 ? 0.22 : 1);
    let steps = 0;
    while (g.acc >= 1 / 60 && steps < 4) {
      g.acc -= 1 / 60; steps++;
      const inputs = g.state.fighters.map((f, i) => {
        if (i === g.local && !g.demo) return controls.poll();
        if (f.bot) return botInput(g.state, i, g.mems[i]);
        if (g.mode === 'host' && g.conns[i]) return g.host.takeInput(g.conns[i]);
        return null;
      });
      if (g.viewer) g.viewer.tick(g.state);
      step(g.state, inputs);
      if (g.mode === 'host' && g.state.t % 2 === 0) g.host.broadcast({ t: 'snap', s: g.state });
    }
    if (g.acc > 0.5) g.acc = 0;
  }
  renderer.render(g.state, g.local, dt);
  updateHud(g.state, g.local);
  if (g.state.phase === 'over' && !g.ended && g.state.phaseT > 120) { g.ended = true; debrief(g.state, g.local); }
}

// ---------------------------------------------------------------- HUD
let hud = null;
function buildHud(state) {
  if (hud) hud.root.remove();
  const root = document.createElement('div');
  root.className = 'hud';
  root.innerHTML = `
    <div class="cards">${state.fighters.map((f, i) => `
      <div class="card" data-i="${i}" style="--tc:${TEAM_COLORS[f.baseTeam]}">
        <div class="face" style="background-image:url(${ART[f.char]})"></div>
        <div class="cinfo"><div class="cname">${esc(f.name)}</div><div class="stress"><b>0</b><small>% Stress</small></div>
        <div class="heads"></div><div class="meter"><i></i></div><div class="bucket"></div></div>
      </div>`).join('')}</div>
    <div class="timer">3:00</div>
    <div class="conds"></div>
    <div class="banner hidden"></div>
    <div class="toast hidden"></div>
    <div class="headline hidden"></div>
    <div class="bigtext hidden"></div>
    <div class="offscreen"></div>
    <button class="pause" id="pause">II</button>
  `;
  ui.appendChild(root);
  hud = { root, cards: [...root.querySelectorAll('.card')], timer: $('.timer', root), conds: $('.conds', root), banner: $('.banner', root), toast: $('.toast', root),
    headline: $('.headline', root), big: $('.bigtext', root), off: $('.offscreen', root), last: {} };
  $('#pause', root).onclick = () => pauseMenu();
  hud.conds.innerHTML = state.conds.filter((c) => c !== 'busy').map((c) => `<span>${CONDITIONS[c].name}</span>`).join('');
}

function updateHud(state, local) {
  if (!hud) return;
  state.fighters.forEach((f, i) => {
    const c = hud.cards[i];
    const s = Math.floor(f.stress);
    const key = s + '|' + f.lives + '|' + Math.floor(f.meter) + '|' + state.buckets.top + state.buckets.bottom + '|' + f.st + f.char + f.team;
    if (hud.last[i] === key) return;
    hud.last[i] = key;
    const b = $('.stress b', c);
    if (s > (hud.prevS?.[i] ?? 0)) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
    (hud.prevS = hud.prevS || [])[i] = s;
    b.textContent = s;
    const hue = Math.max(0, 50 - s * 0.35);
    c.style.setProperty('--sc', `hsl(${Math.max(0, 48 - s * 0.32)}, 100%, ${Math.max(46, 100 - s * 0.5)}%)`);
    $('.heads', c).innerHTML = '●'.repeat(Math.max(0, f.lives)) + '<span>' + '○'.repeat(Math.max(0, state.lives - f.lives)) + '</span>';
    $('.meter i', c).style.width = f.meter + '%';
    c.classList.toggle('full', f.meter >= 100);
    c.classList.toggle('out', f.st === 'out');
    $('.face', c).style.backgroundImage = `url(${ART[f.char]})`;
    c.style.setProperty('--tc', TEAM_COLORS[f.team]);
    const bk = $('.bucket', c);
    if (state.buckets.top === i) { bk.textContent = 'TOP BUCKET'; bk.className = 'bucket top'; }
    else if (state.buckets.bottom === i) { bk.textContent = 'BOTTOM BUCKET'; bk.className = 'bucket bottom'; }
    else { bk.textContent = ''; bk.className = 'bucket'; }
  });
  const me = state.fighters[local];
  controls.setSuperReady(me && me.meter >= 100 && state.phase === 'fight');
  const tl = Math.max(0, Math.ceil(state.timeLeft / 60));
  hud.timer.textContent = Math.floor(tl / 60) + ':' + String(tl % 60).padStart(2, '0');
  hud.timer.classList.toggle('low', tl <= 30);
  // off-screen bubbles for rivals
  let html = '';
  const W = canvas.clientWidth, H = canvas.clientHeight;
  state.fighters.forEach((f, i) => {
    if (i === local || f.st === 'dead' || f.st === 'out') return;
    const p = renderer.project(f.x, f.y + 1, f.z);
    const inside = !p.behind && p.x > 30 && p.x < W - 30 && p.y > 30 && p.y < H - 30;
    if (inside) return;
    let x = p.x, y = p.y;
    if (p.behind) { x = W - x; y = H - 40; }
    x = Math.max(40, Math.min(W - 40, x)); y = Math.max(90, Math.min(H - 40, y));
    html += `<div class="bub" style="left:${x}px;top:${y}px;--tc:${TEAM_COLORS[f.team]};background-image:url(${ART[f.char]})"><b>${Math.floor(f.stress)}%</b></div>`;
  });
  if (hud.offHtml !== html) { hud.off.innerHTML = html; hud.offHtml = html; }
}

let toastTimer = null, bannerTimer = null, bigTimer = null, headTimer = null;
function toast(text, cls = '') {
  if (!hud) return;
  hud.toast.className = 'toast ' + cls; hud.toast.innerHTML = text;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => hud && (hud.toast.className = 'toast hidden'), 2200);
}
function banner(title, body, good) {
  if (!hud) return;
  hud.banner.className = 'banner ' + (good === true ? 'good' : good === false ? 'bad' : 'neutral');
  hud.banner.innerHTML = `<div class="from">New email · Deal Team</div><b>${title}</b><span>${body}</span>`;
  sfx.email();
  clearTimeout(bannerTimer); bannerTimer = setTimeout(() => hud && (hud.banner.className = 'banner hidden'), 3800);
}
function bigText(text, cls = '', ms = 1200) {
  if (!hud) return;
  hud.big.className = 'bigtext ' + cls; hud.big.innerHTML = text;
  clearTimeout(bigTimer); bigTimer = setTimeout(() => hud && (hud.big.className = 'bigtext hidden'), ms);
}
function headline(text, sub) {
  if (!hud) return;
  hud.headline.className = 'headline';
  hud.headline.innerHTML = `<div class="mast">THE BULLPEN CRIER</div><div class="hl">${text}</div><div class="hsub">${sub || ''}</div>`;
  clearTimeout(headTimer); headTimer = setTimeout(() => hud && (hud.headline.className = 'headline hidden'), 2200);
}

function showIntro(state) {
  const conds = state.conds.filter((c) => c !== 'busy');
  bigText(`<div class="ticker">MARKET CONDITIONS</div>${state.conds.includes('busy') ? '<div class="cond-name">BUSY SEASON</div>' : ''}${conds.map((c) => `<div class="cond-name">${CONDITIONS[c].name}</div><div class="cond-desc">${CONDITIONS[c].desc}</div>`).join('')}`, 'intro', 2400);
}

function onFx(e, state) {
  if (!game) return;
  const local = game.local;
  const f = e.who >= 0 ? state.fighters[e.who] : null;
  const nm = (i) => esc(state.fighters[i]?.name || '');
  switch (e.k) {
    case 'count': sfx.count(); bigText(String(e.n), 'count', 700); break;
    case 'go': sfx.go(); startMusic(); musicIntense(false); bigText('BRAWL!', 'go', 800); break;
    case 'hit': sfx.hit(e.dmg || 4); if (e.style === 'zap' || e.style === 'formula') sfx.zap(); if (e.vic === local) controls.buzz(Math.min(60, 10 + e.dmg * 3)); break;
    case 'jump': sfx.jump(); break;
    case 'djump': sfx.djump(); break;
    case 'move': if (!/spec|grab|superm/.test(e.move)) sfx.swing(/smash/.test(e.move)); break;
    case 'dash': sfx.dash(); break;
    case 'dodge': sfx.dodge(); break;
    case 'ledge': sfx.ledge(); break;
    case 'bigHit': sfx.bigHit(); break;
    case 'block': sfx.block(); break;
    case 'ko': {
      sfx.ko(); sfx.shatter(); musicIntense(state.fighters.some((x) => x.lives === 1));
      const where = e.side === 'ceiling' ? 'THROUGH THE CEILING' : e.side === 'floor' ? 'DOWN TO THE LOBBY' : 'OUT THE WINDOW';
      bigText(`<div class="ko">WALKED OUT</div><div class="ko-sub">${nm(e.who)} · ${where}</div>`, 'kotext', 1600);
      if (e.who === local) controls.buzz(200);
      // AGR says Ope
      if (state.fighters.some((x) => x.char === 'AGR' && x.st !== 'out')) setTimeout(() => sfx.ope(), 300);
      break;
    }
    case 'super': sfx.super(); bigText(`<div class="super-name">${esc(e.name)}</div>`, 'super', 1200); break;
    case 'specialEdition': break;
    case 'headline': {
      if (e.kind === 'beat') headline('APTR BEATS CONSENSUS', `${nm(e.vic)} missed the print.`);
      if (e.kind === 'publish') headline(`EXCLUSIVE: ${nm(e.vic)} EXPOSED`, 'SBH followed up three times. The story is out.');
      else headline(`SPECIAL EDITION: ${nm(e.vic)} SENT PACKING`, 'One thing about me: I always follow up.');
      break;
    }
    case 'earningsCall': bigText('<div class="super-name">EARNINGS CALL</div>', 'super', 1400); headline('BEAT AND RAISE', 'APTR dialed everyone in. Guidance raised.'); break;
    case 'beatReady': if (e.who === local) toast('<b>Beat Streak ready.</b> Dual Laptop Slam powered up', 'gold'); break;
    case 'zeroDowntime': bigText('<div class="super-name">ZERO-DOWNTIME DEPLOYMENT</div>', 'super', 1400); break;
    case 'pickup': {
      const it = ITEMS[e.type];
      let msg = `<b>${it.name}</b> ${it.desc}`, cls = '';
      if (e.result === 'sourced') msg = '<b>Rogo Pull: SOURCED.</b> Next 3 hits deal double damage';
      if (e.result === 'wrong') { msg = '<b>Rogo Pull: WRONG.</b> Numbers did not tie. Stunned'; cls = 'bad'; }
      if (e.result === 'denied') { msg = '<b>AlphaSense:</b> Access denied. Ask IT for a login'; cls = 'bad'; }
      if (e.result === 'granted') { msg = '<b>AlphaSense: ACCESS GRANTED.</b> Triple damage!'; cls = 'gold'; }
      if (e.who === local) { toast(msg, cls); cls === 'bad' ? sfx.bad() : sfx.pickup(); }
      else if (e.result === 'granted' || e.type === 'nocomments') toast(`${nm(e.who)} got <b>${it.name}</b>`, 'gold');
      break;
    }
    case 'break': {
      const b = BREAKS[e.id];
      let body = b.desc;
      if (e.id === 'pitchmoved') body = e.earlier ? 'Client moved it UP. 30 seconds gone. Lights flip.' : 'Pushed a day. 30 more seconds. Lights flip.';
      if (e.id === 'vpbackup' && e.who >= 0) body = `${nm(e.who)}'s VP is in the backup. One KO saved.`;
      banner(b.name, body, b.good);
      break;
    }
    case 'breakEnd': toast('Staffing is back to normal'); break;
    case 'mdcaught': if (e.who === local) toast('<b>The MD saw that.</b> Super meter halved', 'bad'); break;
    case 'vpsave': bigText(`<div class="ko-sub">VP IN THE BACKUP SAVED ${nm(e.who)}</div>`, 'kotext', 1400); sfx.pickup(); break;
    case 'topBucket': if (e.who === local) toast('<b>Top bucket.</b> Everyone is coming for you', 'gold'); break;
    case 'bounty': toast(`${nm(e.who)} took down the top bucket. Full super!`, 'gold'); break;
    case 'counter': toast(state.fighters[e.who]?.char === 'APTR' ? '<b>Fair enough.</b>' : '<b>Quick follow-up.</b>'); sfx.zap(); break;
    case 'shieldbreak': sfx.bad(); break;
    case 'cash': if (e.who === local) sfx.cash(); break;
    case 'candy': if (e.who === local) sfx.pickup(); break;
    case 'goodwillGain': if (e.who === local) toast('Someone ate from your bowl. <b>Goodwill +1</b>'); break;
    case 'goodwill': toast('<b>Goodwill cashed in.</b> I-Beam powered up', 'gold'); break;
    case 'land': sfx.land(); break;
    case 'pto': if (e.vic === local || e.who === local) toast('<b>PTO approved.</b> Untouchable'); break;
    case 'gameover': stopMusic(); setTimeout(() => sfx.win(), 700); bigText(state.winner === state.fighters[local].baseTeam ? '<div class="ko">DEAL CLOSED</div>' : '<div class="ko">DEAL LOST</div>', 'kotext', 2000); break;
  }
}

function pauseMenu() {
  const el = screen(`
    <div class="panel">
      <h2>Out of office</h2>
      ${game.mode === 'local' ? '<p class="small">Game paused.</p>' : '<p class="small">Online games keep running.</p>'}
      <button class="big-btn" id="resume">Back to work</button>
      <button class="back-btn" id="quit">Quit to inbox</button>
    </div>`, 'menu overlay');
  const wasLocal = game.mode === 'local';
  const saved = game;
  if (wasLocal) game = null;
  $('#resume', el).onclick = () => { if (wasLocal) { game = saved; game.last = performance.now(); } hideScreen(); };
  $('#quit', el).onclick = () => { game = saved; endToMenu(); };
}

function endToMenu(msg) {
  game = null;
  controls.show(false);
  if (hud) { hud.root.remove(); hud = null; }
  inbox();
  if (msg) setTimeout(() => alertBox(msg), 50);
}
function alertBox(msg) { const el = $('#screen'); if (el) el.insertAdjacentHTML('afterbegin', `<div class="note">${esc(msg)}</div>`); }

function debrief(state, local) {
  const fs = state.fighters.slice().sort((a, b) => (b.baseTeam === state.winner) - (a.baseTeam === state.winner) || b.stats.kos - a.stats.kos || b.stats.dmg - a.stats.dmg);
  const buckets = ['TOP BUCKET', 'MIDDLE', 'MIDDLE', 'BOTTOM BUCKET'];
  const won = state.fighters[local].baseTeam === state.winner;
  const winnerF = state.fighters.find((f) => f.baseTeam === state.winner);
  const el = screen(`
    <div class="panel debrief">
      <h2>${won ? 'Deal closed. Nice work.' : 'Deal lost. There is always next quarter.'}</h2>
      <p class="quote">“${CHARS[winnerF.char].lines.win}” · ${esc(winnerF.name)}</p>
      <table><tr><th></th><th>Bucket</th><th>KOs</th><th>Falls</th><th>Damage</th><th>Comp</th></tr>
      ${fs.map((f, i) => {
        const b = i === 0 ? buckets[0] : i === fs.length - 1 ? buckets[3] : buckets[1];
        const comp = Math.round((f.stats.kos * 40 + f.stats.dmg * 0.8 + (f.baseTeam === state.winner ? 100 : 20)) * (state.conds.includes('lowfee') && f.baseTeam === state.winner ? 0.5 : 1));
        return `<tr class="${f.slot === local ? 'me' : ''}"><td><i style="background:${TEAM_COLORS[f.baseTeam]}"></i>${esc(f.name)} <small>${f.baseChar}</small></td><td><span class="bk ${i === 0 ? 'top' : i === fs.length - 1 ? 'bottom' : ''}">${b}</span></td><td>${f.stats.kos}</td><td>${f.stats.falls}</td><td>${Math.round(f.stats.dmg)}%</td><td>$${comp}k</td></tr>`;
      }).join('')}</table>
      <div class="row-btns">${game.mode !== 'client' ? '<button class="big-btn" id="again">Rematch</button>' : '<p class="small">Waiting for the host to start a rematch, or leave.</p>'}<button class="back-btn" id="menu">Back to inbox</button></div>
    </div>`, 'menu overlay');
  const again = $('#again', el);
  if (again) again.onclick = () => {
    const g = game;
    if (g.mode === 'local') startLocal(g.opts);
    else if (g.mode === 'host') { const host = g.host; startHost({ ...g.opts, players: g.opts.players }, host); }
  };
  $('#menu', el).onclick = () => { leaveNet(); endToMenu(); };
}

function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

// prevent iOS double-tap zoom and context menus during play
document.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('gesturestart', (e) => e.preventDefault());

titleScreen();
if (new URLSearchParams(location.search).get('room')) {
  // deep link: go straight to joining after Clock In
  const btn = $('#clockin');
  btn.onclick = () => { initAudio(); goFullscreen(); ensureRenderer(); onlineMenu(); };
}
// handy for testing
window.__bb = {
  get game() { return game; }, startLocal, get renderer() { return renderer; },
  draw() { renderer.render(game.state, game.local, 1 / 60); }, CHARS,
  advance(n = 1) { loop.manual = true; for (let i = 0; i < n; i++) { manualNow += 1000 / 60; if (game) game.last = manualNow - 1000 / 60; loop(); } loop.manual = false; },
};
