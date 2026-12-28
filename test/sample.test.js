'use strict';
// The sample creator. It loads the browser's own modules, so it needs Node 20.19 or later.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const R = require('../public/app/rules');
globalThis.window = { Rules: R, Flow: require('../public/app/flow') };

const open = (file) => fs.readFileSync(path.join(__dirname, '../public', file), 'utf8');
const sample = import('../public/app/sample.js');
// Timers and the clock are the test's own.
const clock = (t) => t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() });
const pass = async (t, ms) => { for (let i = 0; i < ms; i += 50) { t.mock.timers.tick(50); await new Promise(setImmediate); } };

test('the queue opens on the camera question, and most messages have a reply waiting', async () => {
  const { SampleEngine, sampleItems, LEAD } = await sample;
  const now = Date.now();
  const all = [...new SampleEngine(sampleItems(now)).items.values()].sort(R.byUrgency(now));
  assert.deepStrictEqual([all[0].id, all[0].text, all[0].draft], [LEAD, 'What camera do you use?', 'A Sony ZV-E10 with a 16 mm lens.']);
  assert.deepStrictEqual(all.filter((i) => i.status !== 'ready').map((i) => i.status), ['fact', 'blocked']);
  assert.strictEqual(all.length, 10);
});

test('every reply is written from a line in the information box', async () => {
  const { SampleEngine, sampleItems, sampleHistory } = await sample;
  const engine = new SampleEngine(sampleItems(Date.now()));
  const box = engine.state.info.flatMap((s) => s.text.split('\n').map((line) => s.title + line));
  const written = [...engine.items.values(), ...sampleHistory(Date.now())].filter((i) => i.draft);
  assert.strictEqual(written.length, 11);
  for (const i of written) {
    assert.ok(i.sources.length, i.text);
    i.sources.forEach((s) => { assert.ok(box.includes(s.section + s.line), s.line); assert.ok(i.draft.includes(s.words), i.draft); });
  }
});

test('changing a line changes the reply, and deleting it asks for the fact', async () => {
  const { SampleEngine, sampleItems } = await sample;
  const engine = new SampleEngine(sampleItems(Date.now()));
  const ask = async (change) => { await engine.saveInfo(engine.state.info.map((s) => ({ title: s.title, text: change(s.text) }))); return engine.ask('What camera do you use?'); };
  assert.strictEqual((await ask((s) => s.replace('ZV-E10', 'A7C'))).draft, 'A Sony A7C with a 16 mm lens.');
  const gone = await ask((s) => s.replace(/I film on .+\n/, ''));
  assert.deepStrictEqual([gone.status, gone.question], ['fact', 'Which camera do you use?']);
});

test('one message can ask two things, and a rewrite can be shorter or warmer', async () => {
  const { SampleEngine, sampleDraft } = await sample;
  const info = R.serializeInfo(new SampleEngine([]).state.info);
  const say = (text, instruction) => sampleDraft({ text }, { info, instruction }).reply;
  assert.strictEqual(say('How much is it, and when does it start?'), "It's ₹4,999. You pay once and keep all 24 lessons. A new group starts on the first Monday of every month.");
  assert.strictEqual(say('What camera do you use?', 'shorter'), 'A Sony ZV-E10.');
  assert.strictEqual(say('What camera do you use?', 'warmer'), 'A Sony ZV-E10 with a 16 mm lens. Thanks for asking!');
  // Shorter must still answer the question.
  assert.strictEqual(say('Which days do you upload?', 'shorter'), 'New videos go up every Tuesday and Friday.');
  assert.strictEqual(say('Where do you put the light?', 'shorter'), 'Put one light to your side.');
  assert.strictEqual(say('Who should we write to about a collab?', 'shorter'), 'Please email hello@noraellis.example.');
});

test('a question the box does not cover is asked back, never answered with another fact', async () => {
  const { SampleEngine, sampleDraft } = await sample;
  const info = R.serializeInfo(new SampleEngine([]).state.info);
  const say = (text) => sampleDraft({ text }, { info }).reply;
  for (const q of ['How much was your camera?', 'How much light do I need?', 'Do I need a camera for the course?', 'Can you edit my video?', 'What phone do you use?', 'How do I start making videos?', 'How long is the course?', 'Sounds good, thanks!']) assert.strictEqual(say(q), undefined, q);
  assert.strictEqual(say('How much is the editing course?'), "It's ₹4,999. You pay once and keep all 24 lessons.");
  assert.strictEqual(say('When is your next video?'), 'New videos go up every Tuesday and Friday, around 6 pm.');
});

test('nothing goes out until someone approves it', async (t) => {
  clock(t);
  const { SampleEngine, sampleItems, LEAD } = await sample;
  const engine = new SampleEngine(sampleItems(Date.now()));
  const out = () => [...engine.items.values()].filter((i) => i.status === 'sending' || i.status === 'sent').map((i) => i.id + ' ' + i.status);
  await pass(t, 20000);
  assert.deepStrictEqual(out(), []);
  await engine.run(LEAD, 'approve', { text: engine.items.get(LEAD).draft });
  assert.deepStrictEqual(out(), [LEAD + ' sending']);
  await pass(t, 6000);
  assert.deepStrictEqual(out(), [LEAD + ' sent']);
});

test('the landing page, the demo and the first run are in English', async () => {
  const { SampleEngine, sampleItems, sampleHistory } = await sample;
  const engine = new SampleEngine(sampleItems(Date.now()));
  const words = [...engine.items.values(), ...sampleHistory(Date.now())].flatMap((i) => [i.name, i.where || '', i.text, i.draft || '']).concat(engine.state.info.flatMap((s) => [s.title, ...s.text.split('\n')]));
  words.forEach((w) => assert.strictEqual(R.detectLang(w), 'English', w));
  const letters = /[\u0900-\u097F\u0B80-\u0BFF]/;
  for (const f of ['index.html', 'app/app.html', ...['landing', 'sample', 'app', 'queue', 'controls', 'info', 'first'].map((x) => `app/${x}.js`)]) assert.doesNotMatch(open(f), letters, f);
  // The one place other languages are named is the answer that says which ones it replies in.
  const page = open('index.html');
  assert.strictEqual((page.match(/Hinglish/g) || []).length, 1);
  assert.doesNotMatch(page.replace(/<dt>Which languages[\s\S]+?<\/dd>/, ''), /hinglish|hindi|tamil/i);
});
