'use strict';
// The sample creators, and changing from one to another. It loads the browser's own modules, so it needs Node 20.19 or later.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const R = require('../public/app/rules');
globalThis.window = { Rules: R, Flow: require('../public/app/flow') };

const open = (file) => fs.readFileSync(path.join(__dirname, '../public', file), 'utf8');
const modules = Promise.all([import('../public/app/niches.js'), import('../public/app/sample.js')]).then((m) => Object.assign({}, ...m));
// Timers and the clock are the test's own, or the engine's interval would keep the process alive.
const clock = (t) => t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: Date.now() });
const pass = async (t, ms) => { for (let i = 0; i < ms; i += 50) { t.mock.timers.tick(50); await new Promise(setImmediate); } };

const BRIEF = {
  teaching: ['Teaching', 'Hinglish', 'youtube', 'live', 'sir notes free hain ya paid?', 'Notes free hain, link description mein hai.'],
  food: ['Food', 'Hindi', 'youtube', 'comment', 'ओवन के बिना बन जाएगा क्या?', 'हाँ, कड़ाही में धीमी आँच पर 35 मिनट लगेंगे।'],
  travel: ['Travel', 'English', 'instagram', 'dm', 'Which month did you go to Spiti?', 'Late September. Open roads, cold nights.'],
  music: ['Music classes', 'Tamil', 'whatsapp', 'dm', 'ஆன்லைன் வகுப்பு எந்த நாள்?', 'சனிக்கிழமை மாலை 6 மணிக்கு.'],
  shop: ['Small shop', 'Hinglish', 'instagram', 'comment'],
};

test('there are five creators, in order, with the words that were asked for', async () => {
  const { NICHES } = await modules;
  assert.deepStrictEqual(Object.keys(NICHES), Object.keys(BRIEF));
  for (const [id, words] of Object.entries(BRIEF)) {
    const n = NICHES[id];
    const has = [n.tab, n.language, n.channel, n.kind, n.question, n.reply].map((s) => s.normalize('NFC'));
    words.forEach((w, i) => assert.strictEqual(has[i], w.normalize('NFC')));
  }
});

test('every creator has a full set of messages, and theirs comes first', async (t) => {
  clock(t);
  const { NICHES, SampleEngine, sampleItems, sampleHistory, LEAD } = await modules;
  const now = Date.now();
  for (const id of Object.keys(NICHES)) {
    const items = sampleItems(id, now);
    assert.ok(items.length >= (id === 'teaching' ? 14 : 8), `${id} has ${items.length}`);
    assert.strictEqual(new Set(items.map((i) => i.id)).size, items.length);
    assert.ok(items.some((i) => R.matchTopic(i.text, [NICHES[id].blocked])), `nobody asks ${id} about the blocked topic`);
    const engine = new SampleEngine(id, items);
    assert.strictEqual([...engine.items.values()].filter(R.inQueue).sort(R.byUrgency(now))[0].id, LEAD, id);
    assert.strictEqual(engine.items.get(LEAD).draft, NICHES[id].reply);
  }
  const all = new SampleEngine('teaching', sampleItems('teaching', now).concat(sampleHistory('teaching', now)));
  assert.deepStrictEqual([...new Set([...all.items.values()].map((i) => i.status))].sort(), ['blocked', 'drafting', 'fact', 'failed', 'new', 'ready', 'sent']);
  assert.match(open('app/states.js'), /status: 'sending'/); // the eighth state is on the states page
});

test('nothing goes out until someone approves it', async (t) => {
  clock(t);
  const { NICHES, SampleEngine, sampleItems, LEAD } = await modules;
  for (const id of Object.keys(NICHES)) {
    const engine = new SampleEngine(id, sampleItems(id, Date.now()));
    const out = () => [...engine.items.values()].filter((i) => i.status === 'sending' || i.status === 'sent').map((i) => i.id);
    assert.deepStrictEqual(out(), [], id);
    await pass(t, 20000);
    assert.deepStrictEqual(out(), [], id);
    await engine.run(LEAD, 'approve', { text: engine.items.get(LEAD).draft });
    assert.deepStrictEqual(out(), [LEAD], id);
  }
});

test('the five cards show five different waits', async () => {
  const { NICHES } = await modules;
  const waits = Object.values(NICHES).map((n) => R.why({ kind: n.kind, channel: n.channel, at: 0, lastAt: 0 }, n.ago * 60000).text);
  assert.strictEqual(new Set(waits).size, waits.length, waits.join());
});

test('every fact names a section that is in that creator’s box', async () => {
  const { NICHES, sampleInfo } = await modules;
  for (const [id, n] of Object.entries(NICHES)) {
    const titles = sampleInfo(id).map((s) => s.title);
    n.facts.forEach((f) => assert.ok(titles.includes(f.section), `${id}: ${f.section}`));
    n.facts.filter((f) => f.finds).forEach((f) => assert.ok(n.info[f.section].some((line) => f.finds.test(line)), `${id}: no line for "${f.question}" under ${f.section}`));
    assert.ok(n.info['About me'].every((line) => !/naraz|unhappy|नाराज़|class monday|batch|spiti|ओवन|வகுப்பு:/i.test(line)), id);
  }
});

test('every reply is written from a line in that creator’s information box', async (t) => {
  clock(t);
  const { NICHES, SampleEngine, sampleItems, sampleDraft } = await modules;
  for (const [id, n] of Object.entries(NICHES)) {
    const engine = new SampleEngine(id, sampleItems(id, Date.now()));
    const box = Object.values(n.info).flat();
    const info = R.serializeInfo(engine.state.info);
    for (const item of [...engine.items.values(), ...n.arrivals, ...n.sent]) {
      const out = sampleDraft(item, { info, facts: engine.facts });
      if (!out.grounded) { assert.ok(out.question.endsWith('?')); continue; }
      assert.ok(out.sources.length, `${id}: no line behind "${out.reply}"`);
      out.sources.forEach((s) => assert.ok(box.includes(s.line), `${id}: "${s.line}" is not in the box`));
    }
  }
});

test('the hoodie belongs to the small shop only', async () => {
  const { NICHES } = await modules;
  const hood = /hoodie|हुडी|ஹூடி/i;
  for (const id of Object.keys(NICHES)) assert.strictEqual(hood.test(JSON.stringify(NICHES[id])), id === 'shop', id);
  const files = ['index.html', ...fs.readdirSync(path.join(__dirname, '../public/app')).filter((f) => /\.(js|css|html)$/.test(f) && f !== 'niches.js').map((f) => 'app/' + f)];
  files.forEach((f) => assert.ok(!hood.test(open(f)), f));
});

test('?for= names the creator, and anything else is Teaching', async () => {
  const { nicheIn } = await modules;
  assert.deepStrictEqual(['?for=food', '?x=1&for=shop', '', '?for=', '?for=cars', '?for=constructor'].map(nicheIn), ['food', 'shop', 'teaching', 'teaching', 'teaching', 'teaching']);
});

test('the page offers the same five, starting with Teaching', async () => {
  const { NICHES } = await modules;
  const html = open('index.html');
  const tabs = [...html.matchAll(/<input[^>]*name="for"[^>]*value="(\w+)"([^>]*)>\s*<span>([^<]+)/g)].map((m) => [m[1], m[3], /checked/.test(m[2])]);
  assert.deepStrictEqual(tabs, Object.entries(NICHES).map(([id, n]) => [id, n.tab, id === 'teaching']));
  assert.deepStrictEqual([...html.matchAll(/data-lang>([^<]+)/g)].map((m) => m[1]), ['Hinglish', 'Hinglish']);
});

test('changing creator in the middle of a send sends nothing', async (t) => {
  clock(t);
  const { NICHES, SampleEngine, sampleItems, LEAD } = await modules;
  // 1 s: the five seconds to undo are running. 5.1 s: the reply is on its way out.
  for (const after of [1000, 5100]) {
    const engine = new SampleEngine('teaching', sampleItems('teaching', Date.now()));
    const heard = [];
    engine.on((type) => heard.push(type));
    assert.ok((await engine.run(LEAD, 'approve', { text: engine.items.get(LEAD).draft })).ok);
    await pass(t, after);
    assert.strictEqual(engine.items.get(LEAD).status, 'sending');
    engine.use('food', sampleItems('food', Date.now()));
    assert.strictEqual(heard.at(-1), 'niche');
    await pass(t, 20000);
    const lead = engine.items.get(LEAD);
    assert.deepStrictEqual([lead.status, lead.draft, lead.name], ['ready', NICHES.food.reply, NICHES.food.viewer]);
    assert.ok(![...engine.items.values()].some((i) => i.status === 'sent' || /^t\d/.test(i.id)));
    assert.deepStrictEqual(engine.state.settings.blockedTopics, [NICHES.food.blocked]);
  }
});

test('changing a line changes the reply, and deleting it asks for the fact', async (t) => {
  clock(t);
  const { SampleEngine, sampleItems, sampleInfo, sampleDraft, LEAD } = await modules;
  for (const [id, from, to, says] of [['teaching', 'description', 'pinned comment', /pinned comment/], ['food', '35', '40', /40/], ['travel', 'September', 'June', /^Late June/], ['music', '6', '7', /7/], ['shop', '1,299', '999', /999/]]) {
    const engine = new SampleEngine(id, sampleItems(id, Date.now()));
    const { sources: [{ line }], text } = engine.items.get(LEAD);
    const reply = (change) => sampleDraft({ text }, { facts: engine.facts, info: R.serializeInfo(sampleInfo(id).map((s) => ({ title: s.title, text: change(s.text) }))) });
    assert.match(reply((s) => s.replace(line, line.replace(from, to))).reply, says);
    assert.strictEqual(reply((s) => s.replace(line, '')).grounded, false, id);
  }
});
