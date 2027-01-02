// The signed-in dashboard. The server owns every message; this shows the result of a tap at
// once and takes it back if the server says no.
import { Engine } from './engine.js';

const R = window.Rules;
const GUESS = {
  approve: (i, p) => ({ status: 'sending', sentText: (p.text || '').trim(), holdMs: R.APPROVED_HOLD, holdUntil: Date.now() + R.APPROVED_HOLD, auto: false, error: null }),
  skip: (i) => ({ status: 'skipped', was: i.status }),
  undo: (i) => ({ status: i.topic ? 'blocked' : 'ready', draft: i.sentText, holdUntil: null, auto: false }),
  own: (i) => ({ status: i.topic ? 'blocked' : 'ready', draft: '', own: true, sources: [], question: null, error: null }),
  restore: (i) => ({ status: i.was || 'new', was: null }),
};
GUESS.private = GUESS.approve;

const EMPTY = () => ({
  loaded: false, failed: false, onboarded: true, user: { email: '' }, live: null,
  channels: Object.fromEntries(R.CHANNELS.map((c) => [c, { connected: false }])),
  settings: { automation: true, approvalFirst: true, blockedTopics: [], channels: {} },
  info: R.parseInfo(''),
});

async function call(path, body) {
  let res;
  try {
    res = await fetch(path, body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  } catch (e) {
    return { ok: false, lost: true, error: 'ReplyLive could not be reached. Your text is kept here. Try again.' };
  }
  if (res.status === 401) { location.href = '/signin'; return { ok: false, error: 'You are signed out.' }; }
  try { return await res.json(); } catch (e) { return { ok: false, error: 'ReplyLive had a problem. Nothing was changed. Try again.' }; }
}

class LiveEngine extends Engine {
  constructor() { super(); this.state = EMPTY(); }

  // Server clocks and phone clocks disagree, and the hold must end when the server says so.
  put(item, now) {
    if (item.holdUntil) item.holdUntil += Date.now() - now;
    this.items.set(item.id, item);
  }

  async load() {
    const r = await call('/api/app');
    if (!r.ok) { this.state.failed = !this.state.loaded; return false; }
    const examples = [...this.items.values()].filter((i) => i.example);
    this.items = new Map();
    r.items.forEach((i) => this.put(i, r.now));
    examples.forEach((i) => this.items.set(i.id, i));
    this.state = Object.assign(r.state, { loaded: true, failed: false, stale: false });
    return true;
  }

  listen() {
    let opened = false;
    const source = new EventSource('/api/stream');
    source.onopen = async () => {
      if (opened || !this.state.loaded) { if (await this.load()) this.emit('reset'); }
      opened = true;
    };
    source.onerror = () => { this.state.stale = true; this.emit('notice'); };
    source.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.kind === 'item') { this.put(m.item, m.now); this.emit('item', m.item.id); return; }
      this.state[m.kind] = m.value;
      this.emit(m.kind);
    };
  }

  async run(id, name, payload) {
    const item = this.items.get(id);
    const guess = GUESS[name] && Object.assign({}, item, GUESS[name](item, payload || {}));
    if (guess) { this.items.set(id, guess); this.emit('item', id); }
    const r = await call('/api/app/item/' + id, Object.assign({}, payload, { name }));
    if (!r.ok && guess && this.items.get(id) === guess) { this.items.set(id, item); this.emit('item', id); }
    // The answer was lost, so ask what really happened rather than guess.
    if (r.lost && await this.load()) this.emit('reset');
    return r;
  }

  async set(patch) {
    const before = this.state.settings;
    this.state.settings = Object.assign({}, before, patch);
    this.emit('settings');
    const r = await call('/api/app/settings', patch);
    if (!r.ok) { this.state.settings = before; this.emit('settings'); }
    return r;
  }

  async saveInfo(sections) {
    const r = await call('/api/app/info', { sections });
    if (r.ok) { this.state.info = sections; this.emit('info'); }
    return r;
  }

  ask(question, fact) { return call('/api/app/try', { question, fact }); }
  templates() { return call('/api/app/templates', {}); }
  createTemplate(t) { return call('/api/app/template-create', t); }
  sendTemplate(t) { return call('/api/app/template-send', t); }
  connect(channel) { location.href = '/api/' + channel + '/connect'; return new Promise(() => {}); }
  disconnect(channel) { return call('/api/' + channel + '/disconnect', {}); }
  finish() { this.state.onboarded = true; return call('/api/app/done', {}); }
}

export async function connect() {
  const engine = new LiveEngine();
  await engine.load();
  engine.listen();
  return engine;
}
