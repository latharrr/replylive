'use strict';
// The sample creators, and changing from one to another. It loads the browser's own modules, so it needs Node 20.19 or later.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const R = require('../public/app/rules');
globalThis.window = { Rules: R, Flow: require('../public/app/flow') };

const open = (file) => fs.readFileSync(path.join(__dirname, '../public', file), 'utf8');
const modules = Promise.all([import('../public/app/niches.js'), import('../public/app/sample.js'), import('../public/app/fate.js')]).then((m) => Object.assign({}, ...m));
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

test('the sentence beside the controls says what the engine then does', async (t) => {
  clock(t);
  const { NICHES, SampleEngine, sampleItems, LEAD, fate } = await modules;
  for (const id of Object.keys(NICHES)) {
    const lead = () => sampleItems(id, Date.now())[0];
    const [other] = R.CHANNELS.filter((c) => c !== NICHES[id].channel);
    const topic = lead().text.split(/[\s?]+/).sort((a, b) => b.length - a.length)[0];
    // What is changed, what the sentence says, what becomes of this message, and of the next one like it.
    const cases = [
      [{}, /waits here until you approve it/, 'ready', 'ready'],
      [{ automation: false }, /draft stays here, and nothing new is drafted/, 'ready', 'new'],
      [{ channels: { [NICHES[id].channel]: false } }, /draft stays here, but the next \w+ message will wait with no draft/, 'ready', 'new'],
      [{ channels: { [other]: false } }, /Nothing changes for this message/, 'ready', 'ready'],
      [{ approvalFirst: false }, /still waits for you, but the next one like it goes out 10 seconds after it is drafted, unless you press Undo/, 'ready', 'sending'],
      [{ automation: false, approvalFirst: false }, /nothing new is drafted/, 'ready', 'new'],
      [{ blockedTopics: [topic] }, /yours to write and there is no draft/, 'blocked', 'blocked'],
    ];
    for (const [patch, says, mine, next] of cases) {
      const engine = new SampleEngine(id, [lead()]);
      const item = engine.items.get(LEAD);
      await engine.set(patch);
      await pass(t, 2500);
      assert.strictEqual(item.status, mine, id + JSON.stringify(patch));
      assert.match(fate(item, engine.state.settings), says);
      const after = engine.items.get(engine.arrive(Object.assign(lead(), { id: 'next' })));
      await pass(t, 2500);
      assert.strictEqual(after.status, next, 'the next one: ' + id + JSON.stringify(patch));
      if (next === 'sending') assert.strictEqual(after.holdMs, 10000);
      await pass(t, 12000);
      assert.strictEqual(item.status, mine, 'later: ' + id + JSON.stringify(patch));
    }
    const engine = new SampleEngine(id, [lead()]);
    const item = engine.items.get(LEAD);
    const at = () => fate(item, engine.state.settings);
    await engine.set({ blockedTopics: [topic], automation: false });
    await engine.set({ blockedTopics: [] });
    assert.match(at(), /no draft until you turn Automation back on/);
    await engine.set({ automation: true });
    await pass(t, 2500);
    assert.match(at(), /waits here until you approve it/);
    await engine.run(LEAD, 'approve', { text: item.draft });
    assert.match(at(), /goes out in 5 seconds, unless you press Undo/);
    assert.strictEqual(item.holdMs, 5000);
    await pass(t, 6000);
    assert.strictEqual(item.status, 'sent');
    assert.match(at(), /would have it now/);
  }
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

test('before the script runs, the headline already speaks for Teaching', async () => {
  const { NICHES } = await modules;
  assert.strictEqual(Object.keys(NICHES)[0], 'teaching');
  const words = [...open('index.html').matchAll(/data-lang>([^<]+)/g)].map((m) => m[1]);
  assert.deepStrictEqual(words, [NICHES.teaching.language, NICHES.teaching.language]);
});

test('one switch hides Tamil, and no row goes missing', async (t) => {
  clock(t);
  const TAMIL = /\p{Script=Tamil}|tamil/iu;
  const on = await modules;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'no-tamil-'));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  for (const f of ['languages.js', 'niches.js', 'sample.js', 'engine.js']) fs.writeFileSync(path.join(dir, f), open('app/' + f).replace('TAMIL = true', 'TAMIL = false'));
  const load = (f) => import(pathToFileURL(path.join(dir, f)));
  const off = Object.assign({}, await load('languages.js'), await load('niches.js'), await load('sample.js'));

  assert.deepStrictEqual(Object.keys(off.NICHES), Object.keys(on.NICHES).filter((id) => id !== 'music'));
  assert.strictEqual(off.nicheIn('?for=music'), 'teaching');
  assert.deepStrictEqual(off.LANGS, R.LANGS.filter((l) => !TAMIL.test(l)));
  for (const [id, n] of Object.entries(off.NICHES)) {
    const engine = new off.SampleEngine(id, off.sampleItems(id, Date.now()));
    const seen = [...engine.items.values(), ...n.arrivals, ...off.sampleHistory(id, Date.now()), ...off.LANGS.flatMap((lang) => n.queue.map((i) => off.sampleDraft(i, { lang, facts: engine.facts, info: R.serializeInfo(engine.state.info) })))];
    assert.doesNotMatch(JSON.stringify([seen, engine.state, n.tab, n.language]), TAMIL, id);
    assert.ok(n.queue.length + 1 >= (id === 'teaching' ? 14 : 8), id);
    n.rows.forEach((i) => assert.ok(engine.items.has(i), `${id} ${i}`)); // the landing page's list
  }
  const { reply } = off.sampleDraft({ text: 'நோட்ஸ் எங்கே கிடைக்கும்?' }, { facts: off.NICHES.teaching.facts, info: R.serializeInfo(off.sampleInfo('teaching')) });
  assert.match(reply, /^The notes are free/); // a visitor can still type it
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

test('the words lit in a reply are the ones its source has, and none once they are changed', async () => {
  const { matches } = await import('../public/app/item.js');
  const src = { line: 'Notes free hain. Link har video ke description mein hai.', words: 'Notes free hain, link description mein hai.' };
  const lit = (reply, s) => (matches(reply, s) || []).map(([a, b, c, d]) => [reply.slice(a, b), s.line.slice(c, d)]);
  assert.deepStrictEqual(lit('Haan ji. ' + src.words, src), [['Notes free hain, link', 'Notes free hain. Link'], ['description mein hai', 'description mein hai']]);
  assert.deepStrictEqual(lit('Late September.', { line: 'स्पीति: सितंबर के अंत में।', words: 'Late September.' }), [['Late September.', 'स्पीति: सितंबर के अंत में।']], 'in two languages, all of it');
  assert.strictEqual(matches('Notes paid hain.', src), null);
});
