// The rules ReplyLive lives by. The server and the browser load this same file, so the
// sentence in the controls panel and the code that sends can never disagree.
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.Rules = make();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const CHANNELS = ['instagram', 'whatsapp', 'youtube'];
  const CHANNEL_NAME = { instagram: 'Instagram', whatsapp: 'WhatsApp', youtube: 'YouTube' };
  const KIND_NAME = { comment: 'Comment', dm: 'DM', live: 'Live chat' };
  const LANGS = ['Hinglish', 'हिन्दी', 'English', 'தமிழ்'];
  const LABEL = {
    new: 'New',
    drafting: 'Drafting',
    ready: 'Needs you',
    fact: 'Needs a fact',
    blocked: 'Yours to answer',
    sending: 'Sending',
    sent: 'Sent',
    failed: 'Not sent',
    skipped: 'Skipped',
  };
  const NEEDS_YOU = ['ready', 'fact', 'blocked', 'failed'];
  const MIN = 60 * 1000;
  const HOUR = 60 * MIN;
  // No wait between deciding and sending: the reply goes the moment it is written or approved.
  // The undo that used to sit in this window is gone with it.
  const APPROVED_HOLD = 0;
  const AUTO_HOLD = 0;
  const LIVE_STALE = 10 * MIN;

  const needsYou = (item) => NEEDS_YOU.includes(item.status);
  const inQueue = (item) => needsYou(item) || item.status === 'new' || item.status === 'drafting';

  // ---------------------------------------------------------------- platform limits
  // Instagram DM: 1000 bytes of UTF-8 (Meta, Instagram messaging API). WhatsApp text: 4096
  // characters (Meta, Cloud API). YouTube live chat: 200 is what this app has always used;
  // Google's reference does not state the number.
  function limit(item, text) {
    const t = String(text || '');
    let max = 2000;
    let unit = 'characters';
    let used = t.length;
    if (item.kind === 'live' && item.channel === 'youtube') max = 200;
    else if (item.channel === 'whatsapp') max = 4096;
    else if (item.channel === 'instagram' && (item.kind === 'dm' || item.viaDm)) {
      max = 1000;
      unit = 'bytes';
      used = new TextEncoder().encode(t).length;
    }
    return { used, max, unit, over: used > max, near: used > max * 0.8 };
  }

  // Both Meta channels accept a free-form reply for 24 hours after the person's last message.
  function replyWindow(item, now) {
    if (item.kind !== 'dm') return null;
    const left = (item.windowAt || item.at) + 24 * HOUR - (now || Date.now());
    return { left, closed: left <= 0, soon: left > 0 && left <= 2 * HOUR };
  }

  // ---------------------------------------------------------------- language
  const HINGLISH =
    /(^|[^a-z])(kya|hai|hain|ka|ki|ke|ko|kab|kitn[aeiy]|kaise|kahan|kaun\w*|kyu|kyun|bhai|bhaiya|yaar|nahi|nhi|milega|mil|chahiye|hoga|karo|karu|karna|mein|aayega|aayegi|gaye|raha|rahe|wala|wale|se|tera|mera|aur|toh|bhi|din|paisa|paise|accha|acha|chalega|batao|bata)(?=$|[^a-z])/i;

  function detectLang(text) {
    const t = String(text || '');
    const count = (re) => (t.match(re) || []).length;
    const deva = count(/[\u0900-\u097F]/g);
    const tamil = count(/[\u0B80-\u0BFF]/g);
    const latin = count(/[A-Za-z]/g);
    if (tamil > latin) return 'தமிழ்';
    if (deva > latin) return 'हिन्दी';
    if (deva || HINGLISH.test(t)) return 'Hinglish';
    return 'English';
  }

  // ---------------------------------------------------------------- topics it must never answer
  const TOPIC_WORDS = {
    refunds: ['refund', 'money back', 'paise wapas', 'paisa wapas', 'paise vapas', 'return kar', 'रिफंड', 'पैसे वापस', 'ரீஃபண்ட்'],
    'health advice': ['medicine', 'doctor', 'pain', 'injury', 'diet', 'dard', 'dawai', 'bimar', 'दवा', 'दर्द', 'बीमार'],
    'personal address': ['your address', 'home address', 'where do you live', 'kahan rehte', 'kaha rehte', 'ghar kahan', 'ghar ka address', 'कहाँ रहते', 'कहां रहते'],
  };
  const SUGGESTED_TOPICS = Object.keys(TOPIC_WORDS).map((t) => t[0].toUpperCase() + t.slice(1));

  // shortcut: matches words and known phrasings only. The model also names a blocked topic
  // before it writes anything, which catches paraphrases on the live path.
  function matchTopic(text, topics) {
    const t = ' ' + String(text || '').toLowerCase() + ' ';
    for (const topic of topics || []) {
      const key = topic.trim().toLowerCase();
      if (!key) continue;
      const words = (TOPIC_WORDS[key] || TOPIC_WORDS[key + 's'] || []).concat(key.replace(/s$/, ''));
      for (const w of words) {
        const safe = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (new RegExp('(^|[^\\p{L}\\p{M}])' + safe, 'u').test(t)) return topic;
      }
    }
    return null;
  }

  // ---------------------------------------------------------------- what happens to a new message
  // 'off' nothing is drafted, 'draft' it waits for the creator, 'send' it goes after a hold.
  function mode(settings, channel) {
    if (!settings.automation) return 'off';
    if (settings.channels && settings.channels[channel] === false) return 'off';
    return settings.approvalFirst ? 'draft' : 'send';
  }

  const list = (names) => (names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1]);

  function sentence(settings) {
    const off = CHANNELS.filter((c) => mode(settings, c) === 'off');
    if (off.length === CHANNELS.length) return 'ReplyLive is off. Nothing is drafted or sent.';
    const main = settings.approvalFirst
      ? 'ReplyLive only drafts replies.'
      : (settings.blockedTopics || []).length
        ? 'ReplyLive sends for you, except on topics you blocked.'
        : 'ReplyLive sends for you. No topics are blocked.';
    if (!off.length) return main;
    return main + ' ' + list(off.map((c) => CHANNEL_NAME[c])) + (off.length > 1 ? ' are off.' : ' is off.');
  }

  function sentenceDetail(settings) {
    if (CHANNELS.every((c) => mode(settings, c) === 'off')) return 'You can still ask for a draft, or write a reply yourself.';
    if (settings.approvalFirst) return 'Nothing goes out until you approve it.';
    return 'Each reply goes the moment it is written. A reply that uses nothing from your information box says so on the card.';
  }

  // ---------------------------------------------------------------- queue order and words
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);

  function ago(ms) {
    if (ms < MIN) return 'now';
    if (ms < HOUR) return Math.floor(ms / MIN) + ' min';
    if (ms < 24 * HOUR) return Math.floor(ms / HOUR) + ' h';
    return Math.floor(ms / (24 * HOUR)) + ' d';
  }

  function left(ms) {
    const h = Math.floor(ms / HOUR);
    const m = Math.max(1, Math.floor((ms % HOUR) / MIN));
    return h ? h + ' h ' + m + ' min' : m + ' min';
  }

  const isSoon = (item, now) => {
    const w = replyWindow(item, now);
    return !!(w && w.soon);
  };

  function byUrgency(now) {
    const tier = (i) => (i.kind === 'live' ? 0 : isSoon(i, now) ? 1 : 2);
    return (a, b) => tier(a) - tier(b) || a.at - b.at || (a.id < b.id ? -1 : 1);
  }

  function why(item, now) {
    if (item.kind === 'live') return { text: 'Live now' };
    const w = replyWindow(item, now);
    if (w && w.closed) return { text: 'Reply window closed', caution: true };
    if (w && w.soon) return { text: 'Closes in ' + left(w.left), caution: true };
    return { text: ago(now - item.at) };
  }

  function queueSentence(items, settings, now) {
    const need = items.filter(needsYou);
    const soon = need.filter((i) => isSoon(i, now)).length;
    const idle = items.filter((i) => i.status === 'new').length;
    if (!need.length) {
      if (idle) return plural(idle, 'message is', 'messages are') + ' waiting.';
      return items.some(inQueue) ? 'Nothing needs you yet.' : 'All caught up.';
    }
    let out = settings && settings.approvalFirst
      ? plural(need.length, 'reply is', 'replies are') + ' waiting for your approval.'
      : plural(need.length, 'reply needs', 'replies need') + ' you.';
    if (soon) out += ' ' + soon + (soon === 1 ? ' is close to its time limit.' : ' are close to their time limit.');
    return out;
  }

  // ---------------------------------------------------------------- the information box
  // Stored as one text with "## Title" headings, so older plain text still loads.
  const SECTIONS = ['About me', 'Prices', 'Shipping', 'Collabs', 'Links'];

  function parseInfo(text) {
    const out = [];
    let cur = null;
    for (const line of String(text || '').split('\n')) {
      const h = /^##\s+(.+)$/.exec(line);
      if (h) {
        cur = { title: h[1].trim(), text: '' };
        out.push(cur);
      } else {
        if (!cur) {
          if (!line.trim()) continue;
          cur = { title: 'About me', text: '' };
          out.push(cur);
        }
        cur.text += (cur.text ? '\n' : '') + line;
      }
    }
    for (const s of out) s.text = s.text.trim();
    for (const title of SECTIONS) if (!out.some((s) => s.title === title)) out.push({ title, text: '' });
    return out;
  }

  const serializeInfo = (sections) =>
    sections
      .filter((s) => s.text.trim())
      .map((s) => '## ' + s.title + '\n' + s.text.trim().replace(/^##\s+/gm, ''))
      .join('\n\n');

  // A number the creator never wrote is the most damaging thing a draft can contain.
  function unsupportedNumbers(reply, known) {
    const digits = (s) =>
      String(s || '')
        .replace(/[\u0966-\u096F]/g, (d) => String(d.charCodeAt(0) - 0x0966))
        .replace(/(\d),(?=\d)/g, '$1')
        .match(/\d+(\.\d+)?/g) || [];
    const ok = new Set(digits(known));
    return digits(reply).filter((n) => !ok.has(n));
  }

  // ---------------------------------------------------------------- live chat
  const LIVE_INTENTS = {
    'the price': /price|cost|kitn[ae] ka|kitne|fees?\b|₹|rate\b|कीमत|कितने|விலை/i,
    delivery: /deliver|shipping|\bcod\b|डिलीवरी/i,
    timing: /\bwhen\b|kab|timing|कब/i,
    'the link': /\blink\b|लिंक/i,
  };
  const liveIntent = (text) => Object.keys(LIVE_INTENTS).find((k) => LIVE_INTENTS[k].test(text)) || null;

  // Two questions share one reply only when nothing but filler differs. "notes price?" and
  // "course price?" are both about the price, and one answer would be wrong for the other.
  const FILLER = new Set(('a an the is are was of for on in to at it this that what whats how much many does do did you u your i me my we can please pls plz tell sir mam ji bro bhai bhaiya yaar and aur '
    + 'hai hain h ka ki ke ko kya kitna kitne kitni kab mein me pe par se ye yeh wo woh wala wale wali batao bata do dena hoga hogi '
    + 'price prices cost rate rates fee fees delivery deliver shipping when timing link का की के को है हैं क्या कितना कितने कितनी कब में यह ये').split(' '));
  function liveKey(text) {
    const about = liveIntent(text);
    if (!about) return null;
    const words = String(text).toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) || [];
    return about + '|' + [...new Set(words.filter((w) => !FILLER.has(w)))].sort().join(' ');
  }

  // Neighbouring words that rest on the same line are one source, not two.
  function joinSources(reply, sources) {
    const out = [];
    for (const s of sources || []) {
      const last = out[out.length - 1];
      const a = last && last.line === s.line ? reply.indexOf(last.words) : -1;
      const b = a < 0 ? -1 : reply.indexOf(s.words, a + last.words.length);
      if (b >= 0) last.words = reply.slice(a, b + s.words.length);
      else out.push(Object.assign({}, s));
    }
    return out;
  }

  return {
    liveKey, joinSources,
    CHANNELS, CHANNEL_NAME, KIND_NAME, LANGS, LABEL, NEEDS_YOU, APPROVED_HOLD, AUTO_HOLD, LIVE_STALE, SUGGESTED_TOPICS, SECTIONS,
    needsYou, inQueue, limit, replyWindow, detectLang, matchTopic, mode, sentence, sentenceDetail, plural, ago, left,
    byUrgency, why, queueSentence, parseInfo, serializeInfo, unsupportedNumbers, liveIntent,
  };
});
