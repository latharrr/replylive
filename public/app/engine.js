// What the sample engine and the live engine share: listeners, the offline check, and
// example messages, which only ever live in this page and cannot be sent to anyone.
export class Engine {
  constructor() { this.fns = new Set(); this.items = new Map(); }
  on(fn) { this.fns.add(fn); return () => this.fns.delete(fn); }
  emit(type, id) { for (const fn of [...this.fns]) fn(type, id); }

  async act(id, name, payload) {
    const item = this.items.get(id);
    if (!item) return { ok: false, error: 'This message is no longer in the queue.' };
    if (item.example) return this.practise(item, name, payload || {});
    if (!navigator.onLine) return { ok: false, error: 'You are offline. Nothing was sent, and your text is kept here.' };
    return this.run(id, name, payload);
  }

  addExample(raw) {
    const item = Object.assign({ status: 'new', draft: null, sources: [], at: Date.now(), lang: window.Rules.detectLang(raw.text), example: true, where: 'Example' }, raw);
    this.items.set(item.id, item);
    this.practise(item, 'draft', {});
  }

  async practise(item, name, p) {
    const put = (fields) => { Object.assign(item, fields); this.emit('item', item.id); return { ok: true }; };
    if (name === 'approve') return put({ status: 'sent', sentText: p.text || item.draft, sentAt: Date.now() });
    if (name === 'undo' || name === 'restore') return put({ status: item.draft ? 'ready' : 'fact' });
    if (name === 'skip') return put({ status: 'skipped' });
    if (name === 'own') return put({ status: 'ready', own: true, draft: '' });
    if (name !== 'draft') return { ok: false, error: 'That is not available on an example.' };
    put({ status: 'drafting', draft: null });
    const r = await this.ask(item.text, p.fact);
    if (item.status !== 'drafting') return { ok: true };
    if (!r.ok) return put({ status: 'failed', errorAt: 'draft', error: r.error });
    return put({ status: r.status, topic: r.topic, draft: r.draft || null, sources: r.sources || [], question: r.question, section: r.section });
  }
}
