// Sample mode: one invented creator, invented viewers, and a scripted stand-in for the model.
// It runs the real rules and the real flow, and it really reads the information box.
import { Engine } from './engine.js';

const R = window.Rules;
const Flow = window.Flow;
const MIN = 60000;
const HOUR = 60 * MIN;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export const LEAD = 'one';
const NAME = 'Nora Ellis';
const ACCOUNT = { instagram: '@noraellisfilms', whatsapp: '+91 90000 00000', youtube: NAME };
const INFO = [
  { title: 'About me', text: `I make videos about filming and editing, and I teach a course on it.
I film on a Sony ZV-E10 with a 16 mm lens.
My microphone is a Rode Wireless GO II, clipped to my collar.
I edit in DaVinci Resolve. The free version is enough to start.
New videos go up every Tuesday and Friday, around 6 pm.
In a small room, put one light to your side, and sit a metre away from the wall.` },
  { title: 'Prices', text: 'The filming course is ₹4,999. You pay once and keep all 24 lessons.' },
  { title: 'Course', text: `A new group starts on the first Monday of every month.
The course is made for beginners. A phone is enough to follow along.
Each lesson is about 15 minutes long.` },
  { title: 'Collabs', text: 'For brand work, email hello@noraellis.example with your idea and dates.' },
];

// What a viewer may ask about, the line that answers it, and the reply that line gives. No `finds`: the creator is asked.
// Anything unclear matches nothing, so the creator is asked rather than given the wrong fact.
const FACTS = [
  { asks: /^(?!.*(how much|course)).*(camera|lens)/i, section: 'About me', question: 'Which camera do you use?', finds: /film on (.+)/i, say: (x) => up(x) },
  { asks: /^(?!.*how much).*(\bmic|audio)/i, section: 'About me', question: 'Which microphone do you use?', finds: /microphone is (.+)/i, say: (x) => `It's ${x}` },
  { asks: /(what|which)\b.*\bedit(?!ing course)|software/i, section: 'About me', question: 'What do you edit with?', finds: /edit in (.+)/i, say: (x) => up(x) },
  { asks: /upload|(new|next) videos?|which days/i, section: 'About me', question: 'When do new videos go up?', finds: /^(new videos .+)/i, say: (x) => up(x) },
  { asks: /\b(my|small|tiny) room|where\b.*light/i, section: 'About me', question: 'How do you film in a small room?', finds: /small room, (.+)/i, say: (x) => up(x) },
  { asks: /discount/i, section: 'Prices', question: 'Do you offer a student discount?' },
  { asks: /^(?!.*(camera|lens|\bmic|light|experience|time)).*(price|cost|how much)/i, section: 'Prices', question: 'What does the course cost?', finds: /course (?:is|costs) (\D{0,3}\d.+)/i, say: (x) => `It's ${x}` },
  { asks: /next (group|batch)|when (does|do|is|will)\b.*\b(start|begin)/i, section: 'Course', question: 'When does the next group start?', finds: /^(a new group .+)/i, say: (x) => up(x) },
  { asks: /^(?!.*(camera|lens)).*beginner|phone.*course|course.*phone/i, section: 'Course', question: 'Is the course right for a beginner?', finds: /course is (made .+)/i, say: (x) => `Yes, it's ${x}` },
  { asks: /how long.*lesson/i, section: 'Course', question: 'How long is each lesson?', finds: /^each lesson is (.+)/i, say: (x) => up(x) },
  { asks: /collab|brand|sponsor|work with you/i, section: 'Collabs', question: 'How should brands write to you?', finds: /brand work, (.+)/i, say: (x) => `Please ${x}` },
];
const up = (s) => s[0].toUpperCase() + s.slice(1);
// Only the first part of what was said.
const shorter = (s) => s.replace(/^(.+?)(?:[,.]| with) .*([.!?])$/, '$1$2');

// The queue shows the oldest first.
const QUEUE = [
  { id: LEAD, channel: 'instagram', kind: 'comment', name: 'Maya Reed', where: 'My filming setup', ago: 52, text: 'What camera do you use?' },
  { id: 's1', channel: 'youtube', kind: 'comment', name: 'Owen Clarke', where: 'Filming in a small room', ago: 47, text: 'My room is tiny and every shot looks flat. Where do you put the light?' },
  { id: 's2', channel: 'whatsapp', kind: 'dm', name: 'Grace Palmer', ago: 41, text: 'Hi! How much is the filming course?' },
  { id: 's3', channel: 'instagram', kind: 'dm', name: 'Fern & Field', ago: 36, text: 'We make travel bags and would love to work with you. Who should we write to?' },
  { id: 's4', channel: 'whatsapp', kind: 'dm', name: 'Tom Becker', ago: 29, text: 'When does the next group start?' },
  { id: 's5', channel: 'instagram', kind: 'dm', name: 'Lily Chen', ago: 24, text: 'Do you have a student discount?' },
  { id: 's6', channel: 'youtube', kind: 'comment', name: 'Daniel Ortiz', where: 'Five sound mistakes', ago: 18, text: 'The audio here is so clean. Which mic is that?' },
  { id: 's7', channel: 'whatsapp', kind: 'dm', name: 'Ruth Adler', ago: 12, text: 'I signed up twice by mistake. Can I get a refund for one?' },
  { id: 's8', channel: 'instagram', kind: 'comment', name: 'Ben Foster', where: 'One cut, three ways', ago: 7, text: 'What do you edit with? Thinking of switching.' },
  { id: 's9', channel: 'youtube', kind: 'comment', name: 'Isla Murray', where: 'Filming in a small room', ago: 3, text: 'Just found your channel. Which days do you upload?' },
];
const SENT = [
  { channel: 'whatsapp', kind: 'dm', name: 'Sam Doyle', ago: 75, text: "I've never filmed anything. Is the course okay for a beginner?" },
  { channel: 'youtube', kind: 'comment', name: 'Hannah Cole', where: 'My filming setup', ago: 120, text: 'What lens is that?' },
  { channel: 'whatsapp', kind: 'dm', name: 'Leo Martin', ago: 190, text: 'How long are the lessons?' },
];
const aged = ({ ago, ...item }, now) => Object.assign(item, { at: now - ago * MIN });

export function sampleDraft(item, o) {
  const cut = /short/i.test(o.instruction || '') ? shorter : (s) => s;
  const lines = R.parseInfo(o.info).flatMap((s) => s.text.split('\n').map((line) => ({ section: s.title, line })));
  const hits = FACTS.filter((f) => f.asks.test(item.text));
  const sources = [];
  for (const f of hits.length ? hits : [{ question: 'What should this reply say?', section: 'About me' }]) {
    const line = f.finds && lines.find((l) => f.finds.test(l.line));
    const saved = lines.find((l) => l.line.startsWith(f.question + ' ')); // an answer they gave before and kept
    if (line) sources.push(Object.assign({ words: cut(f.say(f.finds.exec(line.line)[1])) }, line));
    else if (saved) sources.push(Object.assign({ words: saved.line.slice(f.question.length + 1) }, saved));
    else if (o.fact) sources.push({ section: 'Your answer', line: o.fact, words: o.fact });
    else return { grounded: false, question: f.question, section: f.section };
  }
  const reply = sources.map((s) => s.words).concat(/warm/i.test(o.instruction || '') ? 'Thanks for asking!' : []).join(' ');
  return { grounded: true, reply, sources, section: hits[0] ? hits[0].section : 'About me' };
}

export const sampleItems = (now) => QUEUE.map((i) => aged(i, now));

// What they sent earlier today, in the words the information box gives.
export const sampleHistory = (now) => SENT.map((raw, i) => {
  const { reply, sources } = sampleDraft(raw, { info: R.serializeInfo(INFO) });
  return Object.assign(aged(raw, now - 12 * MIN), { id: 'h' + i, status: 'sent', sentText: reply, draft: reply, sources, sentAt: now - raw.ago * MIN });
});

export function manyItems(n) {
  const now = Date.now();
  const base = sampleItems(now);
  return Array.from({ length: n }, (_, i) => Object.assign({}, base[i % base.length], { id: 'm' + i, name: base[i % base.length].name + ' ' + (i + 1), at: now - 3 * HOUR - (n - i) * 1000 }));
}

export class SampleEngine extends Engine {
  // seed: items to start with. first: nothing is connected yet and the information box is empty.
  constructor(seed, first) {
    super();
    this.sample = true;
    this.state = {
      loaded: true,
      online: true,
      onboarded: !first,
      user: { email: NAME + ', sample creator' },
      channels: Object.fromEntries(R.CHANNELS.map((c) => [c, { connected: !first, available: true, name: ACCOUNT[c] }])),
      settings: { automation: true, approvalFirst: true, blockedTopics: ['Refunds'], channels: {} },
      info: first ? R.parseInfo('') : INFO.map((s) => Object.assign({}, s)),
      live: null,
    };
    this.flow = new Flow({
      get: (id) => this.items.get(id),
      all: () => [...this.items.values()],
      patch: (id, fields) => { Object.assign(this.items.get(id), fields); this.emit('item', id); },
      settings: () => this.state.settings,
      info: () => R.serializeInfo(this.state.info),
      drafter: async (item, opts, onText) => {
        await wait(550);
        const out = sampleDraft(item, opts);
        if (!out.grounded) return out;
        const words = out.reply.split(/(?<= )/);
        for (let i = 2; i < words.length + 2; i += 2) { onText(words.slice(0, i).join('')); await wait(38); }
        return out;
      },
      deliver: () => wait(250),
    });
    seed.forEach((s) => this.add(s));
  }

  // Items that were already there when the page opened start with their draft written.
  add(raw) {
    const item = Object.assign({ status: 'new', draft: null, sources: [], lang: R.detectLang(raw.text) }, raw);
    this.items.set(item.id, item);
    if (item.status !== 'new') return;
    const topic = R.matchTopic(item.text, this.state.settings.blockedTopics);
    if (topic) { Object.assign(item, { status: 'blocked', topic }); return; }
    const out = sampleDraft(item, { info: this.flow.info() });
    if (!out.grounded) Object.assign(item, { status: 'fact', question: out.question, section: out.section });
    else Object.assign(item, { status: 'ready', draft: out.reply, sources: R.joinSources(out.reply, out.sources), section: out.section });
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
    if (topic) return { ok: true, status: 'blocked', topic };
    const info = this.flow.info();
    return Object.assign({ ok: true }, Flow.verdict(sampleDraft({ text: question }, { fact, info }), { text: question }, [info, fact], []));
  }

  async connect(channel) { await wait(400); this.state.channels[channel].connected = true; this.emit('channels'); return { ok: true }; }
  async disconnect(channel) { this.state.channels[channel].connected = false; this.emit('channels'); return { ok: true }; }
  async finish() { this.state.onboarded = true; return { ok: true }; }
}
