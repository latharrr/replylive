'use strict';
// Loaded before server.js in tests. Stands in for the AI, Meta and Google, and logs every send.
const fs = require('fs');
const json = (body, status) => new Response(JSON.stringify(body), { status: status || 200, headers: { 'content-type': 'application/json' } });
const live = { on: true };
const iso = (ms) => new Date(Date.now() - ms).toISOString();

const ANSWERS = [
  [/hoodie|price/i, { topic: null, grounded: true, question: '', section: 'Prices', reply: 'Hoodie \u20b91,299 ka hai.', sources: [{ line: 'Hoodie: \u20b91,299', words: 'Hoodie \u20b91,299' }, { line: 'Made up line', words: 'ka hai' }] }],
  [/amount wapas/i, { topic: 'Refunds', grounded: true, question: '', section: '', reply: 'LEAK', sources: [] }],
  [/./, { topic: null, grounded: false, question: 'Which mic do you use?', section: 'About me', reply: '', sources: [] }],
];

function ai(init) {
  const said = JSON.parse(init.body).messages[0].content;
  const viewer = /<viewer_message>\n([^]*)\n<\/viewer_message>/.exec(said)[1];
  const out = JSON.stringify(ANSWERS.find(([r]) => r.test(viewer))[1]);
  const parts = out.match(/[^]{1,9}/g).map((text) => 'data: ' + JSON.stringify({ type: 'content_block_delta', delta: { type: 'text_delta', text } }) + '\n\n');
  const bytes = Buffer.from(parts.join(''));
  // cut at awkward places, including inside a rupee sign
  return new Response(new ReadableStream({ start(c) { for (let i = 0; i < bytes.length; i += 101) c.enqueue(bytes.subarray(i, i + 101)); c.close(); } }));
}

globalThis.fetch = async (url, init) => {
  const u = String(url);
  const post = init && init.method === 'POST';
  if (u.includes('api.anthropic.com')) return ai(init);
  if (u.includes('oauth2.googleapis.com')) return json({ access_token: 'yt-access' });
  if (u.includes('/message_templates')) {
    if (post) {
      fs.appendFileSync(process.env.SENT_LOG, JSON.stringify({ to: '/message_templates', body: JSON.parse(init.body) }) + '\n');
      return json({ id: 'tpl_new', status: 'PENDING', category: 'UTILITY' });
    }
    return json({ data: [{ id: 'tpl1', name: 'order_update', status: 'APPROVED', language: 'en_US', category: 'UTILITY', components: [{ type: 'BODY', text: 'Hi! We will get back to you shortly.' }] }] });
  }
  if (post) {
    const body = JSON.parse(init.body);
    if (JSON.stringify(body).includes('EXPIRED')) return json({ error: { message: 'Invalid OAuth access token', code: 190 } }, 400);
    fs.appendFileSync(process.env.SENT_LOG, JSON.stringify({ to: u.split('?')[0].replace(/^https:\/\/[^/]+/, ''), body }) + '\n');
    return json({ id: 'out1', message_id: 'mid1', messages: [{ id: 'wamid1' }] });
  }
  if (u.includes('googleapis.com/youtube')) {
    if (u.includes('/videos')) return json({ items: [{ snippet: { title: 'Colour in 10 minutes' } }] });
    if (u.includes('/commentThreads')) return json({ items: [{ snippet: { videoId: 'v1', topLevelComment: { id: 'c1', snippet: { authorDisplayName: 'Bikash', textDisplay: 'mic kaunsa hai?', publishedAt: iso(1000) } } } }] });
    if (u.includes('/liveBroadcasts')) return json({ items: live.on ? [{ status: { lifeCycleStatus: 'live' }, snippet: { title: 'Editing your clips', liveChatId: 'chat1', actualStartTime: iso(60000) } }] : [] });
    if (u.includes('/liveChat/messages')) {
      const say = (id, name, text, ago) => ({ id, snippet: { type: 'textMessageEvent', displayMessage: text, publishedAt: iso(ago) }, authorDetails: { displayName: name, channelId: name } });
      return json({ nextPageToken: 'p2', items: [say('l1', 'Aman', 'hoodie price?', 3000), say('l2', 'Ritika', 'hoodie ka price kya hai', 2000), say('l3', 'Joel', 'course price?', 1000), say('l4', 'Old', 'hoodie price', 3600000)] });
    }
  }
  if (/\/media\?/.test(u)) return json({ data: [] });
  if (/\/conversations\?/.test(u)) return json({ data: [] });
  if (/fields=caption/.test(u)) return json({ caption: 'Winter hoodie drop\nmore', media_product_type: 'REELS' });
  return json({ error: { message: 'not stubbed ' + u } }, 404);
};
