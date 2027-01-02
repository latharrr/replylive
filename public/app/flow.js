// One activity item, from arrival to sent. Used by the server for real messages and by the
// browser for sample data, so both behave the same.
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(require('./rules'));
  else root.Flow = make(root.Rules);
})(typeof self !== 'undefined' ? self : this, function (R) {
  'use strict';

  const NOTHING = { draft: null, sources: [], question: null, error: null };

  class Flow {
    // get(id), all(), patch(id, fields), settings(), info(): the data
    // drafter(item, options, onText): writes a reply. deliver(item, text): sends it, throws if refused.
    constructor(deps) {
      Object.assign(this, deps);
      this.runs = new Map();
      this.timers = new Map();
    }

    stop(id) {
      this.runs.set(id, (this.runs.get(id) || 0) + 1);
      return this.runs.get(id);
    }

    block(id, topic) {
      this.stop(id);
      return this.patch(id, Object.assign({}, NOTHING, { status: 'blocked', topic }));
    }

    arrive(id) {
      const item = this.get(id);
      const topic = R.matchTopic(item.text, this.settings().blockedTopics);
      if (topic) return this.block(id, topic);
      const mode = R.mode(this.settings(), item.channel);
      if (mode === 'off') return this.patch(id, { status: 'new' });
      return this.draft(id, { auto: mode === 'send' });
    }

    async draft(id, options) {
      const o = options || {};
      const item = this.get(id);
      if (!item || item.status === 'sending' || item.status === 'sent') return;
      const topic = R.matchTopic(item.text, this.settings().blockedTopics);
      if (topic) return this.block(id, topic);

      const before = item.draft;
      const run = this.stop(id);
      const current = () => this.runs.get(id) === run;
      const lang = o.lang || item.lang || R.detectLang(item.text);
      this.patch(id, Object.assign({}, NOTHING, { status: 'drafting', draft: '', topic: null, asked: !!o.asked, lang, langPicked: !!o.lang || !!item.langPicked, own: false }));
      const fact = o.fact || item.fact || null;
      let out;
      try {
        out = await this.drafter(this.get(id), { lang, instruction: o.instruction, previous: before, fact, info: this.info(), topics: this.settings().blockedTopics }, (text) => {
          if (current()) this.patch(id, { draft: text });
        });
      } catch (err) {
        if (!current()) return;
        const error = err.message || String(err);
        if (before) return this.patch(id, { status: 'ready', draft: before, error, errorAt: 'draft' });
        return this.patch(id, { status: 'failed', draft: '', error, errorAt: 'draft' });
      }
      if (!current()) return;
      const v = Flow.verdict(out, item, [this.info(), item.where, fact, o.instruction], this.settings().blockedTopics);
      if (v.status === 'blocked') return this.block(id, v.topic);
      this.patch(id, Object.assign({}, NOTHING, v));
      if (v.status !== 'ready') return;
      this.patch(id, { fact, section: v.section || item.section || null });
      const win = R.replyWindow(item);
      // Approval first off means every grounded draft goes out on its own, whether or not it quotes the
      // information box. The source line stays on the card as information; it decides nothing here.
      if (o.auto && R.mode(this.settings(), item.channel) === 'send' && !R.limit(item, out.reply).over && !(win && win.closed)) {
        this.hold(id, out.reply, R.AUTO_HOLD, true);
      }
    }

    // What a written draft is allowed to become. Also used by "Try a question".
    static verdict(out, item, known, topics) {
      const topic = out.topic || R.matchTopic(item.text, topics);
      if (topic) return { status: 'blocked', topic };
      const section = out.section || 'About me';
      if (!out.grounded || !out.reply) return { status: 'fact', question: out.question || 'What should this reply say?', section };
      const odd = R.unsupportedNumbers(out.reply, known.concat(item.text).join('\n'));
      if (odd.length) return { status: 'fact', question: 'The draft used a number that is not in your information (' + odd[0] + '). What is the right answer?', section };
      return { status: 'ready', draft: out.reply, sources: R.joinSources(out.reply, out.sources), section: out.section };
    }

    // No wait: a reply is handed to the channel the moment it is written or approved.
    // With nothing held there is nothing to take back, so undo no longer applies to these.
    hold(id, text, ms, auto) {
      if (!(ms > 0)) {
        this.patch(id, { status: 'sending', sentText: text, holdMs: 0, holdUntil: null, auto, error: null });
        return this.fire(id, null);
      }
      const until = Date.now() + ms;
      this.patch(id, { status: 'sending', sentText: text, holdMs: ms, holdUntil: until, auto, error: null });
      clearTimeout(this.timers.get(id));
      this.timers.set(id, setTimeout(() => this.fire(id, until), ms));
    }

    async fire(id, until) {
      const item = this.get(id);
      if (!item || item.status !== 'sending' || item.holdUntil !== until) return;
      if (item.auto && R.mode(this.settings(), item.channel) !== 'send') return this.undo(id);
      this.patch(id, { holdUntil: null });
      try {
        await this.deliver(item, item.sentText);
        this.patch(id, { status: 'sent', sentAt: Date.now(), error: null });
      } catch (err) {
        this.patch(id, { status: 'failed', draft: item.sentText, error: err.message || String(err), errorAt: 'send' });
      }
    }

    approve(id, text) {
      const item = this.get(id);
      const t = String(text || '').trim();
      if (!item || !(R.needsYou(item) || item.status === 'new')) return { ok: false, error: 'This one is already on its way.' };
      if (!t) return { ok: false, error: 'The reply is empty. Nothing was sent.' };
      const lim = R.limit(item, t);
      if (lim.over) return { ok: false, error: R.CHANNEL_NAME[item.channel] + ' allows ' + lim.max + ' ' + lim.unit + ' here. This reply uses ' + lim.used + '.' };
      const win = R.replyWindow(item);
      if (win && win.closed) return { ok: false, error: R.CHANNEL_NAME[item.channel] + ' closed the 24 hour reply window. It opens again when they write back.' };
      this.stop(id);
      this.hold(id, t, R.APPROVED_HOLD, false);
      return { ok: true };
    }

    undo(id) {
      const item = this.get(id);
      if (!item || item.status !== 'sending' || !item.holdUntil) return { ok: false, error: 'Too late to undo. It has already gone.' };
      clearTimeout(this.timers.get(id));
      this.patch(id, { status: item.topic ? 'blocked' : 'ready', draft: item.sentText, holdUntil: null, sentText: null, auto: false });
      return { ok: true };
    }

    skip(id) {
      const item = this.get(id);
      if (!item || !R.inQueue(item)) return { ok: false };
      this.stop(id);
      this.patch(id, { status: 'skipped', was: item.status === 'drafting' ? 'new' : item.status });
      return { ok: true };
    }

    restore(id) {
      const item = this.get(id);
      if (!item || item.status !== 'skipped') return { ok: false };
      this.patch(id, { status: item.was || 'new', was: null });
      this.recheck();
      return { ok: true };
    }

    // The creator writes this one. Whatever ReplyLive was drafting is dropped.
    own(id) {
      const item = this.get(id);
      if (!item || !R.inQueue(item)) return { ok: false };
      this.stop(id);
      this.patch(id, Object.assign({}, NOTHING, { status: item.topic ? 'blocked' : 'ready', draft: '', own: true }));
      return { ok: true };
    }

    act(id, name, p) {
      const o = p || {};
      if (name === 'approve' || name === 'private') {
        const item = this.get(id);
        if (!item) return { ok: false, error: 'This message is no longer here.' };
        if (name === 'private' && !(item.channel === 'instagram' && item.kind === 'comment')) return { ok: false, error: 'A private DM can only answer an Instagram comment.' };
        if (!!item.viaDm !== (name === 'private')) this.patch(id, { viaDm: name === 'private' });
        return this.approve(id, o.text);
      }
      if (name === 'undo') return this.undo(id);
      if (name === 'skip') return this.skip(id);
      if (name === 'restore') return this.restore(id);
      if (name === 'own') return this.own(id);
      if (name === 'draft') this.draft(id, { asked: true, lang: o.lang, instruction: o.instruction, fact: o.fact });
      else return { ok: false, error: 'Unknown action.' };
      return { ok: true };
    }

    // Applied to every item the moment a switch or topic changes.
    recheck(wasOff) {
      const s = this.settings();
      for (const item of this.all()) {
        const mode = R.mode(s, item.channel);
        const topic = R.matchTopic(item.text, s.blockedTopics);
        if (item.status === 'sending' && item.holdUntil && (mode === 'off' || (item.auto && (mode !== 'send' || topic)))) {
          this.undo(item.id);
          if (topic) this.block(item.id, topic);
        } else if (!R.inQueue(item)) {
          continue;
        } else if (topic) {
          if (item.status !== 'blocked') this.block(item.id, topic);
          else if (item.topic !== topic) this.patch(item.id, { topic });
        } else if (item.status === 'blocked') {
          this.patch(item.id, { status: 'new', topic: null });
          if (mode !== 'off') this.draft(item.id);
        } else if (mode === 'off') {
          if (item.status === 'drafting' && !item.asked) {
            this.stop(item.id);
            this.patch(item.id, Object.assign({}, NOTHING, { status: 'new' }));
          }
        } else if (item.status === 'new' && wasOff && wasOff(item.channel)) {
          this.draft(item.id); // drafted, never sent: it arrived while ReplyLive was off
        }
      }
    }

    settingsChanged(previous) {
      this.recheck((channel) => R.mode(previous, channel) === 'off');
    }

    // After a restart nothing may be left half sent.
    recover() {
      for (const item of this.all()) {
        if (item.status === 'drafting') {
          this.patch(item.id, { status: 'new', draft: null });
          if (R.mode(this.settings(), item.channel) !== 'off') this.draft(item.id);
        } else if (item.status === 'sending' && !item.holdUntil) this.patch(item.id, { status: 'failed', draft: item.sentText, errorAt: 'send', error: 'restarted while sending' });
        else if (item.status === 'sending') this.patch(item.id, { status: 'ready', draft: item.sentText, holdUntil: null, auto: false });
      }
    }

    // Live chat questions stop mattering quickly. They leave the queue and stay in history.
    expire(now) {
      for (const item of this.all()) {
        if (item.kind === 'live' && R.inQueue(item) && now - (item.lastAt || item.at) > R.LIVE_STALE) {
          this.stop(item.id);
          this.patch(item.id, { status: 'skipped', was: item.status, stale: true });
        }
      }
    }
  }

  return Flow;
});
