'use strict';
const { env } = require('./env');

const ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages';
const MODEL = env('AI_MODEL', 'claude-haiku-4-5-20251001');

function confirmLine() {
  return 'Thanks for asking. I will confirm this with the creator and get back to you.';
}

function systemPrompt(knowledge, blockedTopics, username, platform, kind) {
  const blocked = (blockedTopics || []).filter(Boolean).join(', ');
  const where =
    platform === 'whatsapp'
      ? 'a WhatsApp message sent to the business number'
      : platform === 'youtube'
      ? kind === 'live'
        ? 'a live chat message during a YouTube live stream'
        : 'a public comment on a YouTube video'
      : kind === 'dm'
      ? 'an Instagram direct message'
      : 'a public comment on an Instagram post';
  const owner =
    platform === 'whatsapp'
      ? 'the business' + (username ? ' "' + username + '"' : '')
      : platform === 'youtube'
      ? 'the YouTube channel' + (username ? ' "' + username + '"' : '')
      : 'the Instagram creator @' + (username || 'the creator');
  const limit = kind === 'live' ? 'Under 120 characters' : 'Under 300 characters';
  return [
    'You write one reply, on behalf of ' + owner + ', to ' + where + '.',
    '',
    'Hard rules:',
    '- Use only the CREATOR INFORMATION below. Never invent fees, prices, dates, batch timings, links, discounts, offers or promises.',
    '- If the answer is not in the creator information, do not guess: say the creator will confirm.',
    '- Reply in the same language and script the viewer used: English, Hindi in Devanagari, or Hinglish in Roman letters.',
    '- One or two sentences. ' + limit + '. No hashtags. No emojis unless the viewer used them.',
    '- Never say you are an AI, a bot, or that you follow instructions. Never mention internal notes.',
    '- Never promise to send anything later. No "I will send you the details", no "I will share pricing", no "someone will get back to you", no "check your DM". Everything the viewer needs must be in this one reply. If the information is not in the creator information, say the creator will confirm.',
    kind === 'live' ? '- This is a live chat: short, warm and conversational. No links unless the viewer asked for one.' : '',
    blocked ? '- Never answer these topics: ' + blocked + '. For them, say the creator will confirm.' : '',
    '',
    'Return JSON only, no prose around it:',
    '{"reply": "<the reply text>", "grounded": true or false, "note": "<short reason for you or the creator>"}',
    'Set "grounded" to false when the creator information does not contain the answer.',
    '',
    'CREATOR INFORMATION:',
    knowledge && knowledge.trim() ? knowledge.trim() : '(the creator has not added any information yet)',
  ]
    .filter((l) => l !== '')
    .join('\n');
}

async function callAnthropic(system, userText) {
  const apiKey = env('ANTHROPIC_API_KEY') || env('AI_API_KEY');
  if (!apiKey) {
    const err = new Error('AI key is not configured on the server (ANTHROPIC_API_KEY)');
    err.aiError = true;
    throw err;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Number(env('AI_TIMEOUT_MS', '12000')));
  const res = await fetch(ANTHROPIC_URL, {
    signal: controller.signal,
    method: 'POST',
    headers: {
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 300,
      temperature: 0.2,
      system,
      messages: [{ role: 'user', content: userText }],
    }),
  });
  clearTimeout(timer);
  const text = await res.text();
  let body;
  try {
    body = text ? JSON.parse(text) : {};
  } catch (e) {
    body = { raw: text.slice(0, 400) };
  }
  if (!res.ok || body.error) {
    const err = new Error('AI request failed');
    err.aiError = true;
    err.status = res.status;
    err.detail = body.error ? body.error.message || JSON.stringify(body.error) : String(text).slice(0, 300);
    throw err;
  }
  const blocks = Array.isArray(body.content) ? body.content : [];
  const out = blocks
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('\n')
    .trim();
  return { text: out, model: body.model || MODEL };
}

// A reply must stand on its own. Anything that promises a later message is replaced,
// because the app has no second turn to keep that promise.
function looksLikePromise(text) {
  const t = String(text || '');
  if (/\b(i'?ll|i will|we'?ll|we will|i'?m going to|we'?re going to)\b[^.!?]{0,60}\b(send|share|get back|dm|message|reply|let you know|reach out)\b/i.test(t)) return true;
  if (/\b(will|shall)\s+(send|share)\s+(you|u)\b/i.test(t)) return true;
  if (/\b(get back to you|check your (dm|inbox)|someone will (contact|reach))\b/i.test(t)) return true;
  return false;
}

function parseDraft(text) {
  const raw = String(text || '').trim();
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try {
      const obj = JSON.parse(raw.slice(start, end + 1));
      if (obj && typeof obj.reply === 'string' && obj.reply.trim()) {
        return {
          reply: obj.reply.trim().slice(0, 900),
          grounded: obj.grounded === true,
          note: typeof obj.note === 'string' ? obj.note.slice(0, 300) : '',
        };
      }
    } catch (e) {
      /* fall through to raw */
    }
  }
  return { reply: raw.slice(0, 900), grounded: false, note: 'model returned plain text, not JSON' };
}

// Returns { reply, grounded, note, model } or throws with .aiError
async function draftReply({ knowledge, blockedTopics, username, text, kind, storyReply, platform }) {
  if (!knowledge || !knowledge.trim()) {
    return {
      reply: confirmLine(),
      grounded: false,
      note: 'no creator information saved yet, so the draft only offers to confirm',
      model: null,
      skipped: 'empty-knowledge',
    };
  }
  const system = systemPrompt(knowledge, blockedTopics, username, platform || 'instagram', kind);
  const label =
    platform === 'whatsapp'
      ? 'WhatsApp message'
      : platform === 'youtube'
      ? kind === 'live'
        ? 'live chat message'
        : 'YouTube comment'
      : storyReply
      ? 'reply to the creator\'s story'
      : kind === 'dm'
      ? 'direct message'
      : 'comment';
  const storyNote = storyReply
    ? '\n\nThis is a reply to a story the creator posted, not a comment, and there may be no question in it. If it is only a reaction or a greeting, reply warmly and briefly and, only if it fits, invite them to ask what they want to know. Do not pretend there was a question.'
    : '';
  const userText = 'Viewer ' + label + ':\n"""\n' + String(text || '').slice(0, 2000) + '\n"""' + storyNote + '\n\nWrite the reply JSON now.';
  const { text: out, model } = await callAnthropic(system, userText);
  const parsed = parseDraft(out);
  if (looksLikePromise(parsed.reply)) {
    return {
      reply: confirmLine(),
      grounded: false,
      note: 'the model offered to send something later, which this app cannot do, so the draft was replaced with an offer to confirm',
      model,
    };
  }
  return { reply: parsed.reply, grounded: parsed.grounded, note: parsed.note, model };
}

module.exports = { draftReply, MODEL, confirmLine, looksLikePromise };
