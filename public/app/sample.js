// Sample mode: invented creators, invented viewers, and a scripted stand-in for the model.
// It runs the real rules and the real flow, and it really reads the information box.
import { Engine } from './engine.js';
import { NICHES, SHARED, CLOSER, OPENER } from './niches.js';
import { LANGS } from './languages.js';

const R = window.Rules;
const Flow = window.Flow;
const MIN = 60000;
const HOUR = 60 * MIN;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export const LEAD = 'one';
// Their own sections in their own order, then the ones every new box starts with.
export const sampleInfo = (id) => [...new Set([...Object.keys(NICHES[id].info), ...R.SECTIONS])].map((title) => ({ title, text: (NICHES[id].info[title] || []).join('\n') }));
const factsOf = (id) => NICHES[id].facts.concat(SHARED);
const aged = ({ ago, ...item }, now) => Object.assign(item, { at: now - ago * MIN });

// Without its opening word, or else only its first clause.
const shorter = (s) => (OPENER.test(s) ? s.replace(OPENER, '').replace(/^./u, (c) => c.toUpperCase()) : s.replace(/^(.+?)[,.।] .*(.)$/u, '$1$2'));

export function sampleDraft(item, o) {
  const at = LANGS.indexOf(o.lang || R.detectLang(item.text));
  const i = at < 0 ? LANGS.indexOf('English') : at;
  const cut = /short/i.test(o.instruction || '') ? shorter : (s) => s;
  const lines = R.parseInfo(o.info).flatMap((s) => s.text.split('\n').map((line) => ({ section: s.title, line })));
  const hits = o.facts.filter((f, k) => f.asks.test(f.not ? item.text.replace(f.not, '') : item.text) && o.facts.findIndex((x) => x.question === f.question) === k);
  const sources = [];
  for (const f of hits.length ? hits : [{ question: 'What should this reply say?', section: 'About me' }]) {
    const line = lines.find((l) => f.finds && f.finds.test(l.line));
    const saved = lines.find((l) => l.line.startsWith(f.question + ' ')); // an answer they gave before and kept
    if (line) sources.push(Object.assign({ words: cut(f.say(...f.finds.exec(line.line).slice(1))[i]) }, line));
    else if (saved) sources.push(Object.assign({ words: saved.line.slice(f.question.length + 1) }, saved));
    else if (o.fact) sources.push({ section: 'Your answer', line: o.fact, words: o.fact });
    else return { grounded: false, question: f.question, section: f.section };
  }
  const reply = sources.map((s) => s.words).concat(/warm/i.test(o.instruction || '') ? CLOSER[i] : []).join(' ');
  return { grounded: true, reply, sources, section: hits[0] ? hits[0].section : 'About me' };
}

export function sampleItems(id, now) {
  const { channel, kind, where, viewer: name, ago, question: text, queue } = NICHES[id];
  return [{ id: LEAD, channel, kind, where, name, ago, text }, ...queue].map((i) => aged(i, now));
}

export class SampleEngine extends Engine {
  // seed: items to start with. Options: live (a live chat is on), arrivals, first (nothing connected yet)
  constructor(niche, seed, options) {
    super();
    this.sample = true;
    this.flow = new Flow({
      get: (id) => this.items.get(id),
      all: () => [...this.items.values()],
      patch: (id, fields) => { Object.assign(this.items.get(id), fields); this.emit('item', id); },
      settings: () => this.state.settings,
      info: () => R.serializeInfo(this.state.info),
      drafter: async (item, opts, onText) => {
        await wait(item.slow || 550);
        delete item.slow;
        const out = sampleDraft(item, Object.assign({ facts: this.facts }, opts));
        if (!out.grounded) return out;
        const words = out.reply.split(/(?<= )/);
        for (let i = 2; i < words.length + 2; i += 2) { onText(words.slice(0, i).join('')); await wait(38); }
        return out;
      },
      deliver: async (item) => {
        await wait(250);
        if (this.items.get(item.id) !== item) return new Promise(() => {}); // another creator took over while it was going out
        if (item.fail) { item.fail--; throw new Error('sample refusal'); }
      },
    });
    this.use(niche, seed, options);
    if (options && options.arrivals) NICHES[niche].arrivals.forEach((a, i) => setTimeout(() => this.arrive(Object.assign({}, a)), 6000 + i * 9000));
    setInterval(() => this.flow.expire(Date.now()), 30000);
  }

  // Seats one creator. Nothing the last one had waiting is drafted or sent afterwards.
  use(niche, seed, options) {
    const o = Object.assign({ live: false, first: false }, options);
    const n = NICHES[niche];
    for (const id of this.items.keys()) this.flow.stop(id);
    this.items.clear();
    this.facts = factsOf(niche);
    this.state = {
      loaded: true,
      online: true,
      onboarded: !o.first,
      user: { email: n.creator + ', sample creator' },
      channels: Object.fromEntries(R.CHANNELS.map((c) => [c, { connected: !o.first, available: true, name: { instagram: n.handle, whatsapp: '+91 90000 00000', youtube: n.creator }[c] }])),
      settings: { automation: true, approvalFirst: true, blockedTopics: [n.blocked], channels: {} },
      info: o.first ? R.parseInfo('') : sampleInfo(niche),
      live: o.live && n.live ? { title: n.live, startedAt: Date.now() - 47 * MIN } : null,
    };
    for (const s of seed || []) this.add(s, true);
    this.emit('niche');
  }

  // Items that were already there when the page opened start with their draft written, or where `start` says.
  add({ start, ...raw }, settled) {
    const item = Object.assign({ status: 'new', draft: null, sources: [], lang: R.detectLang(raw.text) }, raw);
    this.items.set(item.id, item);
    if (!settled || item.status !== 'new' || start === 'new') return item;
    if (start === 'drafting') { item.slow = 4000; this.flow.arrive(item.id); return item; }
    const s = this.state.settings;
    const topic = R.matchTopic(item.text, s.blockedTopics);
    if (topic) return Object.assign(item, { status: 'blocked', topic });
    const out = sampleDraft(item, { lang: item.lang, info: this.flow.info(), facts: this.facts });
    if (!out.grounded) return Object.assign(item, { status: 'fact', question: out.question, section: out.section });
    Object.assign(item, { status: 'ready', draft: out.reply, sources: R.joinSources(out.reply, out.sources), section: out.section });
    if (item.fail) Object.assign(item, { status: 'failed', fail: 0, error: 'sample refusal', errorAt: 'send' });
    return item;
  }

  arrive(raw) {
    const now = Date.now();
    const same = raw.kind === 'live' && raw.about && [...this.items.values()].find((i) => i.about === raw.about && R.inQueue(i));
    if (same) {
      same.people = [{ name: raw.name, text: raw.text }].concat(same.people || []);
      same.lastAt = now;
      this.emit('item', same.id);
      return;
    }
    const item = this.add(Object.assign({ id: 'a' + now + Math.random().toString(36).slice(2, 6), at: now, lastAt: now, where: raw.kind === 'live' ? this.state.live && this.state.live.title : '' }, raw));
    this.emit('item', item.id);
    this.flow.arrive(item.id);
    return item.id;
  }

  async run(id, name, payload) { return this.flow.act(id, name, payload); }

  async set(patch) {
    const before = Object.assign({}, this.state.settings, { channels: Object.assign({}, this.state.settings.channels) });
    Object.assign(this.state.settings, patch);
    this.emit('settings');
    this.flow.settingsChanged(before);
    return { ok: true };
  }

  async saveInfo(sections) { this.state.info = sections; this.emit('info'); return { ok: true }; }

  async ask(question, fact) {
    await wait(450);
    const topic = R.matchTopic(question, this.state.settings.blockedTopics);
    const lang = R.detectLang(question);
    if (topic) return { ok: true, status: 'blocked', topic };
    const info = this.flow.info();
    return Object.assign({ ok: true }, Flow.verdict(sampleDraft({ text: question }, { lang, fact, info, facts: this.facts }), { text: question }, [info, fact], []));
  }

  async connect(channel) { await wait(400); this.state.channels[channel].connected = true; this.emit('channels'); return { ok: true }; }
  async disconnect(channel) { this.state.channels[channel].connected = false; this.emit('channels'); return { ok: true }; }
  async finish() { this.state.onboarded = true; return { ok: true }; }
}

// What they sent earlier today, in the words the information box gives.
export function sampleHistory(id, now) {
  const o = { info: R.serializeInfo(sampleInfo(id)), facts: factsOf(id) };
  return NICHES[id].sent.map((raw, i) => {
    const { reply } = sampleDraft(raw, o);
    return Object.assign(aged(raw, now - 12 * MIN), { id: 'h' + i, status: 'sent', sentText: reply, draft: reply, sentAt: now - raw.ago * MIN });
  });
}

export function manyItems(id, n) {
  const now = Date.now();
  const base = sampleItems(id, now).filter((i) => i.kind !== 'live' && !i.start);
  return Array.from({ length: n }, (_, i) => Object.assign({}, base[i % base.length], { id: 'm' + i, name: base[i % base.length].name + ' ' + (i + 1), at: now - 3 * HOUR - (n - i) * 1000 }));
}
