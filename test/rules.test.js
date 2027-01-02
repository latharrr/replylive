'use strict';
const test = require('node:test');
const assert = require('node:assert');
const R = require('../public/app/rules');
const Flow = require('../public/app/flow');

const tick = (ms) => new Promise((r) => setTimeout(r, ms || 0));

function rig(settings, drafter) {
  const items = new Map();
  const seen = [];
  const sent = [];
  const box = { s: Object.assign({ automation: true, approvalFirst: true, blockedTopics: [], channels: {} }, settings) };
  const flow = new Flow({
    get: (id) => items.get(id),
    all: () => [...items.values()],
    patch: (id, f) => { Object.assign(items.get(id), f); seen.push([id, items.get(id).status, items.get(id).draft]); },
    settings: () => box.s,
    info: () => '## Prices\nHoodie: ₹1,299',
    drafter: drafter || (async (i, o, onText) => { onText('Hoodie ₹1,299'); await tick(); return { grounded: true, reply: 'Hoodie ₹1,299 ka hai.', sources: [{ section: 'Prices', line: 'Hoodie: ₹1,299', words: 'Hoodie ₹1,299' }] }; }),
    deliver: async (i, t) => { if (i.refuse) throw new Error('refused'); sent.push([i.id, t]); },
  });
  const add = (id, text, extra) => items.set(id, Object.assign({ id, channel: 'instagram', kind: 'comment', text, at: Date.now(), status: 'new' }, extra));
  const change = (patch) => { const prev = box.s; box.s = Object.assign({}, prev, patch); flow.settingsChanged(prev); };
  return { flow, items, seen, sent, add, change };
}

test('no combination of switches makes the sentence untrue', async (t) => {
  t.mock.timers.enable({ apis: ['Date'] });
  for (let bits = 0; bits < 64; bits++) {
    const on = (n) => !!(bits & (1 << n));
    const settings = { automation: on(0), approvalFirst: on(1), blockedTopics: on(2) ? ['Refunds'] : [], channels: { instagram: on(3), whatsapp: on(4), youtube: on(5) } };
    const says = R.sentence(settings);
    for (const channel of R.CHANNELS) {
      for (const text of ['hoodie price?', 'refund kab aayega']) {
        const { flow, items, add } = rig(settings);
        add('x', text, { channel });
        await flow.arrive('x');
        flow.timers.forEach(clearTimeout);
        const status = items.get('x').status;
        const off = says.startsWith('ReplyLive is off') || new RegExp(R.CHANNEL_NAME[channel] + '.* (is|are) off').test(says);
        if (/refund/.test(text) && settings.blockedTopics.length) assert.equal(status, 'blocked', says);
        else if (off) assert.equal(status, 'new', says);
        else if (/only drafts/.test(says)) assert.equal(status, 'ready', says);
        else { assert.match(says, /sends for you/); assert.ok(status === 'sending' || status === 'sent', says + ' -> ' + status); }
      }
    }
  }
});

test('approval first off sends a draft that quotes nothing, and approval first on holds it', async () => {
  const bare = async (i, o, onText) => { onText('Hey! How can I help?'); await tick(); return { grounded: true, reply: 'Hey! How can I help?', sources: [] }; };
  const off = rig({ approvalFirst: false }, bare);
  off.add('x', 'hello');
  await off.flow.arrive('x');
  await tick(20);
  assert.equal(off.items.get('x').status, 'sent', 'auto mode must send a draft with no sources');
  off.flow.timers.forEach(clearTimeout);
  const on = rig({ approvalFirst: true }, bare);
  on.add('x', 'hello');
  await on.flow.arrive('x');
  assert.equal(on.items.get('x').status, 'ready', 'approval first on never sends by itself');
  on.flow.timers.forEach(clearTimeout);
});

test('a blocked topic never holds a draft, even for a moment', async () => {
  const a = rig({ blockedTopics: ['Refunds'] });
  a.add('x', 'refund kab aayega 5 din ho gaye');
  await a.flow.arrive('x');
  await a.flow.draft('x', { asked: true });
  assert.ok(a.seen.length && a.seen.every(([, st, d]) => st === 'blocked' && !d));

  // the topic is added while a draft is being written
  const b = rig({});
  b.add('x', 'refund milega?');
  const p = b.flow.arrive('x');
  b.change({ blockedTopics: ['Refunds'] });
  await p;
  assert.equal(b.items.get('x').status, 'blocked');
  assert.equal(b.items.get('x').draft, null);

  // the model spots it when the words do not
  const c = rig({ blockedTopics: ['Refunds'] }, async () => ({ topic: 'Refunds', reply: 'leak' }));
  c.add('x', 'mujhe apna amount chahiye');
  await c.flow.arrive('x');
  assert.ok(c.seen.every(([, , d]) => !d));
});

test('a reply goes out the moment it is written, and switching automation off afterwards does not pull it back', async () => {
  const r = rig({ approvalFirst: false });
  r.add('x', 'hoodie price?');
  await r.flow.arrive('x');
  await tick(20);
  assert.equal(r.items.get('x').holdUntil, null, 'nothing is held back');
  assert.equal(r.items.get('x').status, 'sent');
  assert.deepEqual(r.sent, [['x', 'Hoodie ₹1,299 ka hai.']]);
  r.change({ automation: false });
  assert.equal(r.items.get('x').status, 'sent', 'a sent reply is not taken back');
});

test('approve sends once, and a refusal keeps the text', async () => {
  const r = rig({});
  r.add('x', 'hoodie price?');
  r.add('y', 'hoodie price?', { refuse: true });
  await r.flow.arrive('x');
  await r.flow.arrive('y');
  for (const id of ['x', 'y']) {
    assert.ok(r.flow.approve(id, 'My own words').ok);
    assert.ok(!r.flow.approve(id, 'again').ok);
  }
  await tick(20);
  r.flow.timers.forEach(clearTimeout);
  assert.deepEqual(r.sent, [['x', 'My own words']]);
  assert.equal(r.items.get('x').status, 'sent');
  assert.equal(r.items.get('y').status, 'failed');
  assert.equal(r.items.get('y').draft, 'My own words');
});

test('messages from before a switch was turned on are never sent by themselves', async () => {
  const r = rig({ automation: false, approvalFirst: false });
  r.add('x', 'hoodie price?');
  await r.flow.arrive('x');
  r.change({ automation: true });
  await tick(20);
  assert.equal(r.items.get('x').status, 'ready');
});

test('a number that is not in the information box asks the creator', async () => {
  const r = rig({ approvalFirst: false }, async () => ({ grounded: true, reply: 'Hoodie ₹999 ka hai.', sources: [] }));
  r.add('x', 'hoodie price?');
  await r.flow.arrive('x');
  assert.equal(r.items.get('x').status, 'fact');
  assert.equal(r.items.get('x').draft, null);
});

test('language, limits and the information box', () => {
  assert.equal(R.detectLang('bhaiya ye wala hoodie kitne ka hai?'), 'Hinglish');
  assert.equal(R.detectLang('कोर्स का अगला बैच कब शुरू होगा?'), 'हिन्दी');
  assert.equal(R.detectLang('Is the preset pack compatible with Lightroom mobile?'), 'English');
  assert.equal(R.detectLang('இந்த ஹூடி விலை என்ன?'), 'தமிழ்');
  assert.ok(R.limit({ channel: 'instagram', kind: 'dm' }, 'क'.repeat(334)).over);
  assert.ok(!R.limit({ channel: 'instagram', kind: 'dm' }, 'k'.repeat(1000)).over);
  assert.equal(R.matchTopic('fund raising', ['Refunds']), null);
  const box = R.parseInfo('Just plain old text');
  assert.equal(box[0].text, 'Just plain old text');
  assert.equal(R.parseInfo(R.serializeInfo(box))[0].text, 'Just plain old text');
  assert.ok(!R.replyWindow({ kind: 'comment', at: 0 }));
});
