// Sample mode: an invented creator, invented viewers, and a scripted stand-in for the model.
// It runs the real rules and the real flow, and it really reads the information box.
import { Engine } from './engine.js';

const R = window.Rules;
const Flow = window.Flow;
const MIN = 60000;
const HOUR = 60 * MIN;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export const SAMPLE_INFO = [
  { title: 'About me', text: 'I make videos about editing on a small budget.\nI shoot on a Sony ZV-E10 with a 16 mm lens.\nThe course runs in batches. The next batch starts 12 January at 8 pm.' },
  { title: 'Prices', text: 'Zip hoodie: ₹1,299, sizes S to XXL.\nLightroom preset pack: ₹499. The presets work in Lightroom mobile and desktop.\nEditing course: ₹2,999.' },
  { title: 'Shipping', text: 'Delivery takes 4 to 6 working days, all over India.\nCash on delivery is available for ₹50 extra.' },
  { title: 'Collabs', text: 'For brand work, write to work@kabircuts.example with the brief and dates.' },
  { title: 'Links', text: '' },
];

const MONTHS = { January: ['जनवरी', 'ஜனவரி'], February: ['फ़रवरी', 'பிப்ரவரி'], March: ['मार्च', 'மார்ச்'] };
const month = (date, i) => date.replace(/[A-Z][a-z]+/, (m) => (MONTHS[m] ? MONTHS[m][i] : m));

// asks: what the viewer wrote. finds: the line it needs. say: Hinglish, Hindi, English, Tamil.
const FACTS = [
  {
    asks: /hoodie|हुडी|ஹூடி|^(?!.*(course|preset)).*(price|kitne ka)/i, finds: /hoodie[^₹\n]*(₹\d[\d,]*\d)/i, section: 'Prices', question: 'What is the price of the zip hoodie?',
    say: (p) => [`Zip hoodie ${p} ka hai.`, `ज़िप हुडी ${p} की है।`, `The zip hoodie is ${p}.`, `ஜிப் ஹூடியின் விலை ${p}.`],
  },
  {
    asks: /\bcod\b|cash on delivery/i, finds: /cash on delivery[^₹\n]*(₹\d[\d,]*\d)/i, section: 'Shipping', question: 'Do you offer cash on delivery?',
    say: (p) => [`Haan, COD mil jayega, ${p} extra lagega.`, `हाँ, कैश ऑन डिलीवरी है, ${p} अतिरिक्त लगेंगे।`, `Yes, cash on delivery is available for ${p} extra.`, `ஆம், கேஷ் ஆன் டெலிவரி உண்டு, கூடுதலாக ${p}.`],
  },
  {
    asks: /kitne din|deliver(?!y milega)|shipping|pahunch|डिलीवरी|டெலிவரி/i, not: /cash on delivery/i, finds: /(\d+ to \d+) working days/i, section: 'Shipping', question: 'How many days does delivery take?',
    say: (d) => { const n = d.replace(' to ', '-'); return [`Delivery mein ${n} working days lagte hain.`, `डिलीवरी में ${n} कार्य दिवस लगते हैं।`, `Delivery takes ${d} working days.`, `டெலிவரிக்கு ${n} வேலை நாட்கள் ஆகும்.`]; },
  },
  {
    asks: /preset/i, finds: /(presets? work in Lightroom mobile)/i, section: 'Prices', question: 'Does the preset pack work in Lightroom mobile?',
    say: () => ['Haan, preset pack Lightroom mobile mein chalega.', 'हाँ, प्रीसेट पैक Lightroom मोबाइल में चलता है।', 'Yes, the preset pack works in Lightroom mobile.', 'ஆம், ப்ரீசெட் பேக் Lightroom மொபைலில் வேலை செய்யும்.'],
  },
  {
    asks: /batch|बैच/i, finds: /next batch[^.\n]*?(\d+ [A-Z][a-z]+)/i, section: 'About me', question: 'When does the next batch start?',
    say: (d) => [`Agla batch ${d} se shuru hoga.`, `अगला बैच ${month(d, 0)} से शुरू होगा।`, `The next batch starts on ${d}.`, `அடுத்த பேட்ச் ${month(d, 1)} அன்று தொடங்கும்.`],
  },
  {
    asks: /(course|कोर्स).*(fee|kitn|price|cost|फीस)/i, finds: /course: (₹\d[\d,]*\d)/i, section: 'Prices', question: 'What does the editing course cost?',
    say: (p) => [`Editing course ${p} ka hai.`, `एडिटिंग कोर्स ${p} का है।`, `The editing course is ${p}.`, `எடிட்டிங் கோர்ஸின் விலை ${p}.`],
  },
  {
    asks: /collab|brand|barter|campaign/i, finds: /([\w.]+@[\w.]+\w)/, section: 'Collabs', question: 'Where should brands write to you?',
    say: (m) => [`Shukriya. Brief aur dates ${m} pe bhej dijiye.`, `शुक्रिया। ब्रीफ़ और तारीखें ${m} पर भेज दीजिए।`, `Thank you for writing. Please send the brief and dates to ${m}.`, `நன்றி. விவரங்களை ${m} முகவரிக்கு அனுப்புங்கள்.`],
  },
  {
    asks: /camera|lens|कैमरा|கேமரா/i, finds: /shoot on (?:an? )?([^.\n]+)/i, section: 'About me', question: 'Which camera do you use?',
    say: (c) => { const k = c.replace(' with a ', ' + '); return [`Main ${k} pe shoot karta hoon.`, `मैं ${k} पर शूट करता हूँ।`, `I shoot on a ${c}.`, `நான் ${k} பயன்படுத்துகிறேன்.`]; },
  },
  {
    asks: /\bmic\b|microphone|माइक/i, finds: /microphone do you use\? (.+)/i, section: 'About me', question: 'Which microphone do you use?',
    say: (m) => [`Main ${m} use karta hoon.`, `मैं ${m} इस्तेमाल करता हूँ।`, `I use the ${m}.`, `நான் ${m} பயன்படுத்துகிறேன்.`],
  },
];
const SORRY = ['Bura laga sunke. Kya theek nahi laga, bata do, main dekhta hoon.', 'सुनकर बुरा लगा। क्या ठीक नहीं लगा, बताइए, मैं देखता हूँ।', 'I am sorry it let you down. Tell me what did not work and I will look at it.', 'வருத்தமாக இருக்கிறது. எது சரியில்லை என்று சொல்லுங்கள், பார்க்கிறேன்.'];
const CLOSER = ['Aur kuch poochna ho toh bata dena.', 'और कुछ पूछना हो तो बताइए।', 'Happy to help if you have more questions.', 'வேறு கேள்வி இருந்தால் கேளுங்கள்.'];

export function sampleDraft(item, o) {
  const i = Math.max(0, R.LANGS.indexOf(o.lang || R.detectLang(item.text)));
  const text = item.text + (item.text.length < 14 ? ' ' + (item.where || '') : '');
  const sections = R.parseInfo(o.info);
  if (/faltu|bakwas|barbaad|worst|scam/i.test(text)) return { grounded: true, reply: SORRY[i], sources: [] };
  const hits = FACTS.filter((f) => f.asks.test(f.not ? text.replace(f.not, '') : text));
  const said = [];
  const sources = [];
  for (const f of hits) {
    let found = null;
    for (const s of sections) {
      const line = s.text.split('\n').find((l) => f.finds.test(l));
      if (line) { found = { section: s.title, line, value: f.finds.exec(line)[1] }; break; }
    }
    if (!found && o.fact) found = { section: 'Your answer', line: o.fact, value: o.fact };
    if (!found) return { grounded: false, question: f.question, section: f.section };
    let words = f.say(found.value)[i];
    if (/short/i.test(o.instruction || '')) words = words.replace(/^(Yes, the|Yes,|Haan,|हाँ,|ஆம்,) ?/, (m) => (m.startsWith('Yes, the') ? 'The' : '')).replace(/^./, (c) => c.toUpperCase());
    said.push(words);
    sources.push({ section: found.section, line: found.line, words });
  }
  if (!said.length) {
    if (!o.fact) return { grounded: false, question: 'What should this reply say?', section: 'About me' };
    said.push(o.fact);
    sources.push({ section: 'Your answer', line: o.fact, words: o.fact });
  }
  let reply = said.join(' ');
  if (/warm/i.test(o.instruction || '')) reply += ' ' + CLOSER[i];
  return { grounded: true, reply, sources, section: hits[0] ? hits[0].section : 'About me' };
}

const PRICE_ASKERS = ['Aman', 'Ritika S', 'joel.t', 'Farhan', 'Mitali', 'dev_08', 'Sana K', 'Harsh', 'Pooja', 'Imran', 'Nikhil R', 'Tanvi', 'vishnu', 'Esha', 'Lokesh', 'Zoya', 'Arnav', 'Bhavya', 'Gopal', 'Kriti', 'Manav', 'Neel', 'Omkar'];
const PRICE_WORDS = ['price kya hai hoodie ka?', 'hoodie price?', 'how much is the hoodie', 'hoodie kitne ka hai bhai', 'price pls', 'हुडी कितने की है?'];

export function sampleItems(now) {
  const t = (ms) => now - ms;
  return [
    { id: 's1', channel: 'youtube', kind: 'live', name: 'Aman', at: t(4 * MIN), lastAt: t(20000), where: 'Live: editing your clips', text: 'price kya hai hoodie ka?', about: 'the price',
      people: PRICE_ASKERS.map((name, i) => ({ name, text: PRICE_WORDS[i % PRICE_WORDS.length] })) },
    { id: 's2', channel: 'youtube', kind: 'live', name: 'Rehan Q', at: t(3 * MIN), lastAt: t(3 * MIN), where: 'Live: editing your clips', text: 'which mic are you using rn' },
    { id: 's3', channel: 'whatsapp', kind: 'dm', name: 'Dipankar', at: t(23 * HOUR + 18 * MIN), where: 'WhatsApp chat', text: 'Bhai order kar diya hai, Guwahati mein delivery kitne din mein aayegi?' },
    { id: 's4', channel: 'instagram', kind: 'dm', name: 'mira.edits', at: t(22 * HOUR + 34 * MIN), where: 'reply to your story', text: 'Is the preset pack compatible with Lightroom mobile?' },
    { id: 's5', channel: 'whatsapp', kind: 'dm', name: 'Suresh', at: t(9 * HOUR), where: 'WhatsApp chat', text: 'refund kab aayega 5 din ho gaye' },
    { id: 's6', channel: 'instagram', kind: 'comment', name: 'rohit_1997', at: t(7 * HOUR), where: 'Reel: winter hoodie drop', text: 'bhaiya ye wala hoodie kitne ka hai? COD milega kya' },
    { id: 's7', channel: 'youtube', kind: 'comment', name: 'संगीता वर्मा', at: t(6 * HOUR), where: 'Video: colour in 10 minutes', text: 'कोर्स का अगला बैच कब शुरू होगा?' },
    { id: 's8', channel: 'instagram', kind: 'dm', name: 'Shreya Lakshminarayanan Venkataraghavan, Travel and Food', at: t(5 * HOUR), where: 'Instagram DM', text: 'hi!! loved the Spiti reel 🏔️ which camera do you shoot on?' },
    { id: 's9', channel: 'instagram', kind: 'comment', name: 'ig.tushar', at: t(4.5 * HOUR), where: 'Reel: winter hoodie drop', text: 'price' },
    { id: 's10', channel: 'whatsapp', kind: 'dm', name: 'Ananya, Loomcraft', at: t(4 * HOUR), where: 'WhatsApp chat',
      text: 'Hello! I handle creator partnerships for a small handloom label based in Kannur. We have been following your budget editing videos for a while and we think your audience would really enjoy seeing how our fabric is woven, dyed and finished. We would love to plan a campaign with you for February: two reels, one longer YouTube video and maybe a short live session from the workshop if travel works out. We can cover travel and stay, and we are open to either a paid collab or a mix of paid and product. Could you tell me the best way to take this forward, what you would need from us in a brief, and roughly how far in advance you plan your shoots?' },
    { id: 's11', channel: 'youtube', kind: 'comment', name: 'Bikash', at: t(3 * HOUR), where: 'Video: preset pack walkthrough', text: 'Bro ये preset Lightroom mobile में चलेगा kya?' },
    { id: 's12', channel: 'youtube', kind: 'comment', name: 'karan_x', at: t(2.5 * HOUR), where: 'Video: colour in 10 minutes', text: 'faltu course hai, paisa barbaad kar diya' },
    { id: 's13', channel: 'instagram', kind: 'comment', name: 'neha.films', at: t(2 * HOUR), where: 'Reel: 3 cuts I use daily', text: 'How long does delivery take to Pune?', fail: 1 },
    { id: 's14', channel: 'youtube', kind: 'comment', name: 'கவிதா', at: t(1.5 * HOUR), where: 'Video: winter hoodie drop', text: 'இந்த ஹூடி விலை என்ன?' },
    { id: 's15', channel: 'instagram', kind: 'dm', name: 'gymwithraj', at: t(50 * MIN), where: 'Instagram DM', text: 'yaar editing karte karte back pain ho raha hai, kaunsi exercise karu?' },
  ];
}

const SENT = [
  ['instagram', 'comment', 'priyanka.k', 'Reel: winter hoodie drop', 'COD available hai kya?', 'Haan, COD mil jayega, ₹50 extra lagega.', 26],
  ['whatsapp', 'dm', 'Joseph', 'WhatsApp chat', 'What does the course cost?', 'The editing course is ₹2,999.', 74],
  ['youtube', 'comment', 'अमित', 'Video: colour in 10 minutes', 'डिलीवरी कितने दिन में होगी?', 'डिलीवरी में 4-6 कार्य दिवस लगते हैं।', 190],
];

const ARRIVALS = [
  { channel: 'youtube', kind: 'live', name: 'Ira', text: 'hoodie price?', about: 'the price' },
  { channel: 'youtube', kind: 'live', name: 'Sagar', text: 'next batch kab hai?' },
  { channel: 'instagram', kind: 'dm', name: 'tara.jpg', where: 'Instagram DM', text: 'do you use a prime lens or a zoom?' },
  { channel: 'youtube', kind: 'live', name: 'Kunal', text: 'COD hai kya hoodie pe' },
  { channel: 'instagram', kind: 'comment', name: 'vikas.raw', where: 'Reel: winter hoodie drop', text: 'delivery kitne din?' },
];

export class SampleEngine extends Engine {
  // seed: items to start with. Options: arrivals (bool), speed for tests, first (first run)
  constructor(seed, options) {
    super();
    const o = Object.assign({ arrivals: false, live: false, first: false }, options);
    const now = Date.now();
    this.sample = true;
    this.items = new Map();
    this.state = {
      loaded: true,
      online: true,
      onboarded: !o.first,
      user: { email: 'Kabir Cuts, sample creator' },
      channels: Object.fromEntries(R.CHANNELS.map((c) => [c, { connected: !o.first, available: true, name: { instagram: '@kabircuts', whatsapp: '+91 90000 00000', youtube: 'Kabir Cuts' }[c] }])),
      settings: { automation: true, approvalFirst: true, blockedTopics: ['Refunds', 'Health advice'], channels: {} },
      info: o.first ? R.parseInfo('') : SAMPLE_INFO.map((s) => Object.assign({}, s)),
      live: o.live ? { title: 'Live: editing your clips', startedAt: now - 47 * MIN } : null,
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
      deliver: async (item) => {
        await wait(250);
        if (item.fail) { item.fail--; throw new Error('sample refusal'); }
      },
    });
    for (const s of seed || []) this.add(s, true);
    if (o.arrivals) this.schedule();
    setInterval(() => this.flow.expire(Date.now()), 30000);
  }

  // Items that were already there when the page opened start with their draft written.
  add(raw, settled) {
    const item = Object.assign({ status: 'new', draft: null, sources: [], lang: R.detectLang(raw.text) }, raw);
    this.items.set(item.id, item);
    if (!settled || item.status !== 'new') return item;
    const s = this.state.settings;
    const topic = R.matchTopic(item.text, s.blockedTopics);
    if (topic) return Object.assign(item, { status: 'blocked', topic });
    if (R.mode(s, item.channel) === 'off') return item;
    const out = sampleDraft(item, { lang: item.lang, info: this.flow.info() });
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

  schedule() {
    ARRIVALS.forEach((a, i) => setTimeout(() => this.arrive(Object.assign({}, a)), 6000 + i * 9000));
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
    return Object.assign({ ok: true }, Flow.verdict(sampleDraft({ text: question }, { lang, fact, info }), { text: question }, [info, fact], []));
  }

  async connect(channel) { await wait(400); this.state.channels[channel].connected = true; this.emit('channels'); return { ok: true }; }
  async disconnect(channel) { this.state.channels[channel].connected = false; this.emit('channels'); return { ok: true }; }
  async finish() { this.state.onboarded = true; return { ok: true }; }
}

export function sampleHistory(now) {
  return SENT.map(([channel, kind, name, where, text, reply, min], i) => ({ id: 'h' + i, channel, kind, name, where, text, status: 'sent', sentText: reply, draft: reply, at: now - (min + 12) * MIN, sentAt: now - min * MIN }));
}

export function manyItems(n) {
  const now = Date.now();
  const base = sampleItems(now).filter((i) => i.kind !== 'live');
  return Array.from({ length: n }, (_, i) => Object.assign({}, base[i % base.length], { id: 'm' + i, name: base[i % base.length].name + ' ' + (i + 1), at: now - 3 * HOUR - (n - i) * 1000 }));
}
