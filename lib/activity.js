'use strict';
// Stored events become the activity items the dashboard shows, and every draft and send runs
// through the same Flow the browser demo uses.
const R = require('../public/app/rules');
const Flow = require('../public/app/flow');
const { plainError } = require('./views');

const KIND = { comment: 'comment', yt_comment: 'comment', live_comment: 'live', yt_live: 'live', dm: 'dm', wa_message: 'dm' };
const PLACE = { comment: 'Instagram post', yt_comment: 'YouTube video', live_comment: 'Instagram Live', yt_live: 'YouTube stream', dm: 'Instagram DM', wa_message: 'WhatsApp chat' };
// Statuses written by versions before the living reply.
const OLD = { received: 'new', draft: 'ready', error: 'failed', rejected: 'skipped', auto_sent: 'sent' };
const FIELDS = ['text', 'status', 'draft', 'sources', 'question', 'section', 'topic', 'fact', 'lang', 'langPicked', 'asked', 'own', 'auto', 'viaDm', 'sentText', 'holdMs', 'holdUntil', 'people', 'about', 'was', 'stale', 'error', 'errorAt'];

const ms = (v) => (typeof v === 'number' ? (v < 1e12 ? v * 1000 : v) : Date.parse(v) || 0);

// What to ask him when a message carries no words of its own.
function wordlessQuestion(fields) {
  if (fields.storyReply) return 'This is a reply to your story with no words. What should the reply say?';
  const what = fields.attachment ? 'a ' + fields.attachment : 'a message with no words';
  return 'This is ' + what + ' with no words. What should the reply say?';
}
const inbound = (e) => !!KIND[e.type];
const person = (e) => e.waId || e.igsid;

// Simple praise is left alone. Short, no question, and nothing but praise words or emoji.
const PRAISE = new Set('cool nice awesome good great thanks thank you love loved superb amazing best wow super mast mastt badhiya badiya bdiya shandar zabardast op fire lit beautiful perfect excellent bro bhai sir ji very so much bahut bohot'.split(' '));
function isPraise(text) {
  const t = String(text || '').trim().toLowerCase();
  if (!t || t.length > 40 || t.includes('?')) return false;
  if (/^[\p{Extended_Pictographic}\p{Emoji_Modifier}\u200d\ufe0f\s]+$/u.test(t)) return true;
  const words = t.replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
  return words.length > 0 && words.every((w) => PRAISE.has(w));
}

class Activity {
  // draft(item, options, onText), deliver(user, event, text), push(userId, message), owner(userId, channel)
  constructor(deps) {
    Object.assign(this, deps);
    this.flows = new Map();
  }

  events(userId) {
    return this.store.data.events.filter((e) => e.userId === userId && inbound(e));
  }

  item(e) {
    const out = { id: e.id, channel: e.platform || 'instagram', kind: KIND[e.type], name: e.username || 'Someone', where: e.where || (e.storyReply ? 'Reply to your story' : PLACE[e.type]) };
    for (const f of FIELDS) if (e[f] !== undefined) out[f] = e[f];
    out.at = ms(e.rawTime) || ms(e.receivedAt);
    out.lastAt = e.lastAt || out.at;
    out.sources = e.sources || [];
    out.lang = e.lang || R.detectLang(e.text);
    if (e.sentAt) out.sentAt = ms(e.sentAt);
    if (!out.sentText && e.replyText) out.sentText = e.replyText;
    if (e.status === 'failed') out.reason = plainError(e.error) || (e.error === 'restarted while sending' ? 'ReplyLive restarted while this was going out. Check ' + R.CHANNEL_NAME[out.channel] + ' before you send it again.' : '');
    if (out.kind === 'dm') {
      // The 24 hours run from the person's newest message, not from this one.
      out.windowAt = Math.max(out.at, ...this.store.data.events.filter((x) => x.userId === e.userId && x.type === e.type && person(x) === person(e)).map((x) => ms(x.rawTime) || ms(x.receivedAt)));
    }
    return out;
  }

  items(userId) {
    return this.events(userId).map((e) => this.item(e));
  }

  show(e) {
    this.push(e.userId, { kind: 'item', item: this.item(e) });
  }

  flow(userId) {
    if (this.flows.has(userId)) return this.flows.get(userId);
    const flow = new Flow({
      get: (id) => {
        const e = this.store.getEvent(id, userId);
        return e && inbound(e) ? this.item(e) : null;
      },
      all: () => this.items(userId),
      patch: (id, fields) => {
        const e = this.store.getEvent(id, userId);
        if (!e) return;
        const writing = Object.keys(fields).join() === 'draft'; // words arriving, not worth a disk write each
        if (writing) Object.assign(e, fields);
        else this.store.updateEvent(id, fields);
        this.show(e);
      },
      settings: () => this.store.settings(userId),
      info: () => this.store.knowledge(userId),
      drafter: async (item, o, onText) => {
        try {
          return await this.draft(item, Object.assign({ owner: this.owner(userId, item.channel) }, o), onText);
        } catch (err) {
          console.error('draft failed', item.id, err.message);
          throw err;
        }
      },
      deliver: async (item, text) => {
        try {
          const result = await this.deliver(this.store.getUser(userId), this.store.getEvent(item.id, userId), text);
          this.store.updateEvent(item.id, { result });
        } catch (err) {
          console.error('send failed', item.id, err.message);
          throw err;
        }
      },
    });
    this.flows.set(userId, flow);
    return flow;
  }

  // One new message from any channel.
  take(user, fields) {
    if (this.store.findEventBySource(fields.sourceId)) return null;
    const flow = this.flow(user.id);
    const now = Date.now();
    const key = KIND[fields.type] === 'live' ? R.liveKey(fields.text) : null;
    const same = key && this.events(user.id).find((e) => e.liveKey === key && e.liveChatId === fields.liveChatId && e.mediaId === fields.mediaId && R.inQueue(e));
    if (same) {
      const asker = { name: fields.username, text: fields.text };
      this.store.updateEvent(same.id, {
        merged: (same.merged || []).concat(fields.sourceId),
        people: [asker].concat(same.people || [{ name: same.username, text: same.text }]),
        about: key.split('|')[0],
        lastAt: now,
      });
      this.show(same);
      return same;
    }
    const praise = isPraise(fields.text);
    // A photo, a video or a voice note with no words cannot be answered from the information box,
    // so it is never drafted: it asks him what to say instead of inventing a greeting.
    const wordless = !String(fields.text || '').trim() || /^\(.*no text\)$/.test(String(fields.text).trim());
    const question = wordless ? wordlessQuestion(fields) : null;
    const event = this.store.addEvent(Object.assign({ tReceived: now, lastAt: now, lang: R.detectLang(fields.text), liveKey: key }, fields, {
      status: praise ? 'skipped' : wordless ? 'fact' : 'new',
      question,
      was: praise || wordless ? 'new' : null,
    }));
    this.show(event);
    // An older message from the same person may be answerable again.
    if (KIND[event.type] === 'dm') this.events(user.id).filter((e) => e !== event && e.type === event.type && person(e) === person(event) && R.inQueue(e)).forEach((e) => this.show(e));
    if (!praise && !wordless) flow.arrive(event.id);
    return event;
  }

  // A disconnected channel cannot send, so whatever was on hold comes back to the queue.
  release(userId, channel) {
    const flow = this.flow(userId);
    for (const item of this.items(userId)) if (item.channel === channel && item.status === 'sending') flow.undo(item.id);
  }

  start() {
    let old = false;
    for (const e of this.store.data.events) {
      if (!inbound(e) || !OLD[e.status]) continue;
      if (e.status === 'error') e.errorAt = e.draft || e.replyText ? 'send' : 'draft';
      if (e.status === 'error' && e.replyText) e.draft = e.replyText;
      e.status = OLD[e.status];
      old = true;
    }
    if (old) this.store.save();
    for (const u of this.store.data.users) this.flow(u.id).recover();
    setInterval(() => this.flows.forEach((f) => f.expire(Date.now())), 30000).unref();
  }
}

module.exports = { Activity, isPraise };
