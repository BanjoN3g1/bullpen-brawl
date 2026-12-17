// Online rooms over WebRTC (PeerJS). The phone that creates the room is the host:
// it runs the match and streams snapshots; other phones send their inputs.
import Peer from 'peerjs';

const PREFIX = 'bullpenbrawl-v1-';
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

export function makeCode() {
  let c = '';
  for (let i = 0; i < 4; i++) c += ALPHA[Math.floor(Math.random() * ALPHA.length)];
  return c;
}

export class Host {
  constructor(code, onEvent) {
    this.code = code;
    this.onEvent = onEvent;
    this.conns = []; // { conn, slot, name, char, input }
    this.peer = new Peer(PREFIX + code, { debug: 0 });
    this.peer.on('open', () => onEvent({ t: 'open' }));
    this.peer.on('error', (e) => onEvent({ t: 'error', err: String(e.type || e) }));
    this.peer.on('connection', (conn) => {
      conn.on('open', () => {
        const c = { conn, name: 'Guest', char: 'AGR', input: blankInput(), acts: [] };
        this.conns.push(c);
        conn.on('data', (d) => this.onData(c, d));
        conn.on('close', () => { this.conns = this.conns.filter((x) => x !== c); onEvent({ t: 'left', c }); });
      });
    });
  }
  onData(c, d) {
    if (d.t === 'hello') { c.name = d.name; c.char = d.char; this.onEvent({ t: 'joined', c }); }
    else if (d.t === 'pick') { c.char = d.char; this.onEvent({ t: 'lobbyChange' }); }
    else if (d.t === 'in') {
      c.input = d.inp;
      if (d.inp.acts?.length) c.acts.push(...d.inp.acts);
    }
  }
  // input for the slot owned by a connection; acts are drained once per sim frame
  takeInput(c) {
    const inp = { ...c.input, acts: c.acts };
    c.acts = [];
    return inp;
  }
  broadcast(msg) { for (const c of this.conns) if (c.conn.open) c.conn.send(msg); }
  sendTo(c, msg) { if (c.conn.open) c.conn.send(msg); }
  close() { try { this.peer.destroy(); } catch (e) { /* ignore */ } }
}

export class Client {
  constructor(code, name, char, onEvent) {
    this.onEvent = onEvent;
    this.peer = new Peer(undefined, { debug: 0 });
    this.peer.on('error', (e) => onEvent({ t: 'error', err: String(e.type || e) }));
    this.peer.on('open', () => {
      const conn = this.peer.connect(PREFIX + code.toUpperCase(), { reliable: true, serialization: 'json' });
      this.conn = conn;
      conn.on('open', () => { conn.send({ t: 'hello', name, char }); onEvent({ t: 'connected' }); });
      conn.on('data', (d) => onEvent(d));
      conn.on('close', () => onEvent({ t: 'closed' }));
    });
  }
  send(msg) { if (this.conn && this.conn.open) this.conn.send(msg); }
  close() { try { this.peer.destroy(); } catch (e) { /* ignore */ } }
}

function blankInput() { return { mx: 0, mz: 0, jump: false, shield: false, charge: false, acts: [] }; }
