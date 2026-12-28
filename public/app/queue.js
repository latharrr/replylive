// The queue. Rows are placed by transform, so moving one never disturbs another, and only
// the rows near the screen exist in the page. One item is open. Sent items stay above it
// as single lines, oldest leaving first, so you can always see what just went out.
import { createItem, calm, MOVE } from './item.js';

const R = window.Rules;
const ROW = 68;
const LINE = 44;
const GAP = 14;
const TRAIL = 3;
const OVER = 400;

export class Queue {
  // options: root, scroller, engine, onChange, limit (landing), example
  constructor(options) {
    Object.assign(this, { over: OVER, arrivalsWait: true, onChange() {}, say() {} }, options);
    this.rows = new Map();
    this.order = [];
    this.trail = [];
    this.waiting = new Set();
    this.picked = new Set();
    this.picking = false;
    this.filter = 'all';
    this.openId = null;
    this.heights = new Map();
    this.root.classList.add('queue');
    this.root.setAttribute('role', 'list');
    this.ctx = Object.assign({
      edits: new Map(),
      facts: new Map(),
      now: () => Date.now(),
      act: (id, name, payload) => this.act(id, name, payload),
      toggle: (id) => this.toggle(id),
      pick: (id, on) => { this.picked[on ? 'add' : 'delete'](id); this.onChange(); },
      sections: () => this.engine.state.info.map((s) => s.title),
      saveFact: (section, fact) => this.saveFact(section, fact),
      resized: () => this.layout(),
      privateReply: !this.engine.sample,
    }, options.ctx);
    this.watch = new ResizeObserver(() => this.layout());
    let frame = 0;
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; this.layout(true); }); };
    (this.scroller || window).addEventListener('scroll', onScroll, { passive: true });
    addEventListener('resize', onScroll);
    this.off = this.engine.on((type, id) => { if (type === 'item') this.changed(id); else if (type === 'reset') this.reset(); else if (type === 'niche') this.clear(); });
    this.clock = setInterval(() => { this.rows.forEach((r) => r.tick()); this.onChange(); }, 15000);
    this.reset();
    this.swipes();
  }

  get(id) { return this.engine.items.get(id); }
  matches(id) { const i = this.get(id); return !!i && (this.filter === 'all' || i.channel === this.filter); }
  list() { return this.order.filter((id) => this.matches(id)); }

  reset() {
    this.order = [...this.engine.items.values()].filter(R.inQueue).sort(R.byUrgency(Date.now())).map((i) => i.id);
    this.waiting.clear();
    const list = this.list();
    if (!list.includes(this.openId)) this.openId = (this.order.length && this.openFirst !== false && list[0]) || null;
    this.layout();
    this.onChange();
  }

  // The sample changed hands: every message is another creator's, so nothing half done is carried over.
  clear() {
    clearTimeout(this.hold);
    this.hold = 0;
    this.jump = this.openId = this.lastUndo = this.returning = null;
    this.trail = [];
    this.rows.forEach((r) => this.watch.unobserve(r.body));
    [this.rows, this.heights, this.picked, this.ctx.edits, this.ctx.facts].forEach((x) => x.clear());
    this.root.replaceChildren();
    this.reset();
  }

  changed(id) {
    const item = this.get(id);
    if (!item) return;
    const inOrder = this.order.includes(id);
    const inTrail = this.trail.includes(id);
    if (R.inQueue(item)) {
      if (inTrail) {
        // Undone or refused: it comes back to where the eye already is.
        this.trail = this.trail.filter((x) => x !== id);
        const at = Math.max(0, this.order.indexOf(this.openId));
        this.order.splice(item.status === 'failed' ? at + (this.openId ? 1 : 0) : at, 0, id);
        if (item.status === 'failed') this.say(R.LABEL.failed + '. ' + item.name + '. Your text is saved.');
        else { this.openId = id; this.say('Sending stopped. The reply is back in your queue.'); }
      } else if (!inOrder && !this.waiting.has(id)) {
        if (this.returning === id || !this.order.length || !this.arrivalsWait) this.insert(id);
        else { this.waiting.add(id); this.announceSoon(); }
      }
    } else if (item.status === 'sending' || item.status === 'sent') {
      this.waiting.delete(id);
      if (inOrder) this.leave(id, true);
      else if (item.status === 'sent' && inTrail) this.say('Sent to ' + item.name + '.');
    } else {
      this.waiting.delete(id);
      if (inOrder) this.leave(id, false);
    }
    const row = this.rows.get(id);
    if (row) row.update(item);
    this.layout();
    this.onChange();
  }

  insert(id) {
    const at = this.returning === id ? Math.max(0, this.order.indexOf(this.openId)) : this.order.length;
    this.order.splice(at, 0, id);
    if (this.returning === id || (!this.openId && this.openFirst !== false)) this.openId = id;
    this.returning = null;
  }

  // The current item folds and the next opens as one movement. Input is never blocked:
  // the next item is already the open one while the eye is still following the first.
  leave(id, keep) {
    const list = this.list();
    const at = list.indexOf(id);
    this.order = this.order.filter((x) => x !== id);
    if (keep) {
      this.trail.push(id);
      if (this.trail.length > TRAIL) this.trail.splice(0, this.trail.length - TRAIL);
    }
    if (this.openId === id) {
      this.settle();
      this.openId = this.openFirst === false ? null : list[at + 1] || list[at - 1] || null;
      this.focusNext = this.root.contains(document.activeElement);
      // Everything but the reply fades first, then the reply moves. Any other input ends the wait at once.
      if (keep && !calm()) {
        const row = this.rows.get(id);
        if (row) row.node.classList.add('leaving');
        // With rows above it, sliding up would drag it across them. It fades out here and in at the top.
        if (row && at > 0) { this.jump = row.node; row.node.classList.add('jump'); }
        this.hold = setTimeout(() => this.flush(), 80);
      }
    }
    this.picked.delete(id);
  }

  flush() {
    if (!this.hold) return;
    clearTimeout(this.hold);
    this.hold = 0;
    this.layout();
    const node = this.jump;
    this.jump = null;
    if (!node) return;
    this.finish(node);
    node.classList.remove('jump');
    node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, delay: 80, fill: 'backwards' });
  }

  finish(node) { node.getAnimations({ subtree: true }).forEach((a) => { if (a.effect.getComputedTiming().endTime <= 400) a.finish(); }); }

  // A second action before the first has finished moving starts from rest, so texts never cross.
  settle() {
    this.flush();
    this.finish(this.root);
  }

  toggle(id) {
    this.settle();
    if (this.picking) {
      const on = !this.picked.has(id);
      this.ctx.pick(id, on);
      this.rows.get(id).picking(true, on);
      return;
    }
    const item = this.get(id);
    if (item.status === 'sending') return;
    this.openId = this.openId === id ? null : id;
    this.layout();
    this.reveal();
    this.focusOpen();
  }

  move(step) {
    this.settle();
    const list = this.list();
    if (!list.length) return;
    const at = list.indexOf(this.openId);
    this.openId = list[Math.min(list.length - 1, Math.max(0, at < 0 ? 0 : at + step))];
    this.layout();
    this.reveal();
    this.focusOpen();
  }

  focusOpen() { const r = this.rows.get(this.openId); if (r) r.node.focus({ preventScroll: true }); }

  reveal() {
    const y = this.tops && this.tops.get(this.openId);
    if (y === undefined || !this.scroller) return;
    const box = this.scroller.getBoundingClientRect();
    const top = this.root.getBoundingClientRect().top - box.top + y;
    const h = this.heights.get(this.openId) || ROW;
    if (top < 12) this.scroller.scrollBy({ top: top - 60 });
    else if (top + h > box.height - 24) this.scroller.scrollBy({ top: Math.min(top - 60, top + h - box.height + 40) });
  }

  async act(id, name, payload) {
    this.flush();
    const result = await this.engine.act(id, name, payload);
    if (result && result.ok) {
      if (name === 'approve' || name === 'private') this.ctx.edits.delete(id);
      if (name === 'skip') this.lastUndo = () => { this.returning = id; this.engine.act(id, 'restore'); };
      if (name === 'approve' || name === 'private') this.lastUndo = () => this.engine.act(id, 'undo');
      if (name === 'skip') this.toast('Skipped ' + this.get(id).name + '. Nothing was sent.', this.lastUndo);
      if (result.message) this.toast(result.message);
    } else if (result && result.error) this.toast(result.error);
    return result;
  }

  async undo() {
    this.flush();
    const f = this.lastUndo;
    this.lastUndo = null;
    if (!f) return this.toast('Nothing to undo.');
    const r = await f();
    if (r && r.error) this.toast(r.error);
  }

  toast(text, undo) { if (this.onToast) this.onToast(text, undo); }

  async saveFact(section, fact) {
    const info = this.engine.state.info.map((s) => Object.assign({}, s));
    const s = info.find((x) => x.title === section);
    s.text = (s.text ? s.text + '\n' : '') + fact.question + ' ' + fact.answer;
    const r = await this.engine.saveInfo(info);
    this.toast(r && r.ok === false ? r.error : 'Saved to ' + section + '.');
  }

  setFilter(channel) {
    this.flush();
    this.filter = channel;
    if (!this.matches(this.openId) || !this.order.includes(this.openId)) this.openId = this.list()[0] || null;
    if (this.scroller) this.scroller.scrollTop = 0;
    this.layout();
    this.onChange();
  }

  admit() {
    this.flush();
    this.order = this.order.concat([...this.waiting]).sort((a, b) => R.byUrgency(Date.now())(this.get(a), this.get(b)));
    this.waiting.clear();
    const typing = this.ctx.edits.has(this.openId);
    if (!typing) this.openId = this.list()[0] || null;
    if (this.scroller) this.scroller.scrollTop = 0;
    this.layout();
    this.onChange();
  }

  setPicking(on) {
    this.flush();
    this.picking = on;
    this.picked.clear();
    if (on) this.openId = null;
    else this.openId = this.list()[0] || null;
    this.rows.forEach((r) => r.picking(on, false));
    this.layout();
    this.onChange();
  }

  skipPicked() {
    const ids = [...this.picked];
    this.setPicking(false);
    ids.forEach((id) => this.engine.act(id, 'skip'));
    this.lastUndo = () => { ids.forEach((id) => { this.returning = id; this.engine.act(id, 'restore'); }); };
    this.toast('Skipped ' + R.plural(ids.length, 'message', 'messages') + '. Nothing was sent.', this.lastUndo);
  }

  announceSoon() {
    clearTimeout(this.telling);
    this.telling = setTimeout(() => { if (this.waiting.size) this.say(R.plural(this.waiting.size, 'new message', 'new messages') + ' waiting.'); }, 4000);
  }

  layout(scrolling) {
    if (this.busy || this.hold) return;
    this.busy = true;
    const list = this.trail.filter((id) => this.matches(id)).concat(this.list());
    const box = this.scroller ? this.scroller.getBoundingClientRect() : { top: 0, height: innerHeight };
    const offset = this.root.getBoundingClientRect().top - box.top;
    const inView = (y, h) => offset + y + h > -this.over && offset + y < box.height + this.over;

    // Open or fold first, because the open height has to be measured.
    if (!scrolling) {
      this.rows.forEach((row, id) => {
        const on = id === this.openId;
        if (row.open !== on) row.setOpen(on);
      });
      if (this.openId && list.includes(this.openId) && !this.rows.has(this.openId)) this.make(this.openId, true);
    }

    const tops = new Map();
    let y = 0;
    let previous = null;
    for (const id of list) {
      const open = id === this.openId;
      const status = this.get(id).status;
      const row = this.rows.get(id);
      let h = status === 'sent' || status === 'sending' ? LINE : ROW;
      if (open) h = row ? row.body.offsetHeight : this.heights.get(id) || 420;
      if (previous !== null && (open || previous === this.openId)) y += GAP;
      this.heights.set(id, h);
      tops.set(id, y);
      y += h;
      previous = id;
    }
    this.tops = tops;
    this.root.style.height = y + 'px';

    const wanted = new Set(list.filter((id) => id === this.openId || this.trail.includes(id) || inView(tops.get(id), this.heights.get(id))));
    this.rows.forEach((row, id) => {
      if (wanted.has(id)) return;
      if (row.node.contains(document.activeElement) && scrolling) return;
      this.rows.delete(id);
      this.watch.unobserve(row.body);
      if (scrolling || calm()) { row.node.remove(); return; }
      row.node.inert = true;
      row.node.classList.add('gone');
      row.node.style.height = 0; // it closes exactly as fast as the next row moves up
      setTimeout(() => row.node.remove(), MOVE + 20);
    });

    let last = null;
    for (const id of list) {
      if (!wanted.has(id)) continue;
      const fresh = !this.rows.has(id);
      const row = this.rows.get(id) || this.make(id, false);
      const node = row.node;
      const next = last ? last.nextElementSibling : this.root.firstElementChild;
      if (fresh || (next !== node && !(next && next.classList.contains('gone')))) this.place(node, last);
      last = node;
      node.style.transform = `translateY(${tops.get(id)}px)`;
      node.style.height = this.heights.get(id) + 'px';
      node.setAttribute('aria-setsize', list.length);
      node.setAttribute('aria-posinset', list.indexOf(id) + 1);
    }
    this.busy = false;
    if (this.focusNext) { this.focusNext = false; this.focusOpen(); this.reveal(); }
  }

  // moveBefore keeps focus and running animations when a row changes place.
  place(node, after) {
    const ref = after ? after.nextSibling : this.root.firstChild;
    if (ref === node) return;
    if (node.isConnected && this.root.moveBefore) this.root.moveBefore(node, ref);
    else {
      const focus = node.contains(document.activeElement) ? document.activeElement : null;
      this.root.insertBefore(node, ref);
      if (focus) focus.focus({ preventScroll: true });
    }
  }

  make(id, attach) {
    const row = createItem(this.get(id), this.ctx);
    this.rows.set(id, row);
    if (attach) this.root.append(row.node);
    if (id === this.openId) row.setOpen(true, { still: true });
    if (this.picking) row.picking(true, this.picked.has(id));
    this.watch.observe(row.body);
    return row;
  }

  // A sideways swipe can skip. It can never send.
  swipes() {
    let s = null;
    this.root.addEventListener('pointerdown', (e) => {
      const node = e.target.closest('.item');
      if (e.pointerType !== 'touch' || !node || node.classList.contains('open') || !R.inQueue(this.get(node.dataset.id))) return;
      s = { x: e.clientX, y: e.clientY, node, id: node.dataset.id, dx: 0 };
    });
    this.root.addEventListener('pointermove', (e) => {
      if (!s) return;
      s.dx = e.clientX - s.x;
      if (Math.abs(s.dx) < 10) return;
      s.node.classList.add('swiping');
      s.node.style.setProperty('--swipe', s.dx + 'px');
      s.node.classList.toggle('will-skip', Math.abs(s.dx) > 96);
    });
    const end = (e) => {
      if (!s) return;
      const { node, id, dx } = s;
      s = null;
      node.classList.remove('swiping', 'will-skip');
      node.style.removeProperty('--swipe');
      if (e.type === 'pointerup' && Math.abs(dx) > 96) this.act(id, 'skip');
      if (Math.abs(dx) > 10) node.addEventListener('click', (c) => { c.stopPropagation(); c.preventDefault(); }, { capture: true, once: true });
    };
    this.root.addEventListener('pointerup', end);
    this.root.addEventListener('pointercancel', end);
  }

  destroy() { clearTimeout(this.hold); this.off(); clearInterval(this.clock); this.watch.disconnect(); this.root.innerHTML = ''; }
}
