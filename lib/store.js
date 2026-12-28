'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function nowIso() {
  return new Date().toISOString();
}

function newId(prefix) {
  return prefix + '_' + crypto.randomBytes(9).toString('hex');
}

// Small JSON store with atomic writes. One process owns the file.
class Store {
  constructor(file) {
    this.file = file;
    this.data = {
      users: [],
      sessions: [],
      connections: [],
      waConnections: [],
      ytConnections: [],
      events: [],
      settings: {},
      knowledge: {},
      meta: {},
    };
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (fs.existsSync(file)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
        this.data = Object.assign(this.data, parsed);
      } catch (err) {
        const broken = file + '.broken-' + Date.now();
        fs.renameSync(file, broken);
        console.error('store: unreadable file moved to', broken, '-', err.message);
      }
    }
  }

  save() {
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, this.file);
  }

  // --- users / sessions
  findUserByEmail(email) {
    const e = String(email || '').trim().toLowerCase();
    return this.data.users.find((u) => u.email === e) || null;
  }

  createUser(email) {
    const user = { id: newId('usr'), email: String(email).trim().toLowerCase(), createdAt: nowIso() };
    this.data.users.push(user);
    this.data.settings[user.id] = { automation: true, approvalFirst: true, blockedTopics: [] };
    this.data.knowledge[user.id] = '';
    this.save();
    return user;
  }

  getUser(id) {
    return this.data.users.find((u) => u.id === id) || null;
  }

  createSession(userId) {
    const token = crypto.randomBytes(32).toString('hex');
    this.data.sessions.push({ token, userId, createdAt: nowIso() });
    // keep the file from growing forever
    if (this.data.sessions.length > 200) this.data.sessions = this.data.sessions.slice(-200);
    this.save();
    return token;
  }

  sessionUser(token) {
    if (!token) return null;
    const s = this.data.sessions.find((x) => x.token === token);
    if (!s) return null;
    return this.getUser(s.userId);
  }

  // Removes everything held for one account: the user, its sessions, its channel
  // connections and tokens, its events, its settings and its knowledge box.
  deleteUser(userId) {
    const uid = String(userId || '');
    if (!uid) return null;
    const counts = {
      users: this.data.users.length,
      sessions: this.data.sessions.length,
      connections: this.data.connections.length,
      waConnections: (this.data.waConnections || []).length,
      ytConnections: (this.data.ytConnections || []).length,
      events: this.data.events.length,
      waStatuses: ((this.data.meta && this.data.meta.lastWaStatuses) || []).length,
    };
    this.data.users = this.data.users.filter((u) => u.id !== uid);
    this.data.sessions = this.data.sessions.filter((x) => x.userId !== uid);
    this.data.connections = this.data.connections.filter((c) => c.userId !== uid);
    this.data.waConnections = (this.data.waConnections || []).filter((c) => c.userId !== uid);
    this.data.ytConnections = (this.data.ytConnections || []).filter((c) => c.userId !== uid);
    this.data.events = this.data.events.filter((e) => e.userId !== uid);
    // Delivery statuses carry the recipient's phone number, so they go too.
    if (this.data.meta && Array.isArray(this.data.meta.lastWaStatuses)) {
      this.data.meta.lastWaStatuses = this.data.meta.lastWaStatuses.filter((s) => s.userId !== uid);
    }
    delete this.data.settings[uid];
    delete this.data.knowledge[uid];
    this.save();
    return {
      users: counts.users - this.data.users.length,
      sessions: counts.sessions - this.data.sessions.length,
      connections: counts.connections - this.data.connections.length,
      waConnections: counts.waConnections - (this.data.waConnections || []).length,
      ytConnections: counts.ytConnections - (this.data.ytConnections || []).length,
      events: counts.events - this.data.events.length,
      waStatuses: counts.waStatuses - ((this.data.meta && this.data.meta.lastWaStatuses) || []).length,
    };
  }

  deleteSession(token) {
    const before = this.data.sessions.length;
    this.data.sessions = this.data.sessions.filter((x) => x.token !== token);
    if (this.data.sessions.length !== before) this.save();
  }

  // --- settings / knowledge
  settings(userId) {
    if (!this.data.settings[userId]) this.data.settings[userId] = { automation: true, approvalFirst: true, blockedTopics: [] };
    return this.data.settings[userId];
  }

  updateSettings(userId, patch) {
    const s = this.settings(userId);
    Object.assign(s, patch);
    this.save();
    return s;
  }

  knowledge(userId) {
    return this.data.knowledge[userId] || '';
  }

  setKnowledge(userId, text) {
    this.data.knowledge[userId] = String(text || '').slice(0, 20000);
    this.save();
    return this.data.knowledge[userId];
  }

  // --- connection (one Instagram account per creator in this demo)
  connection(userId) {
    return this.data.connections.find((c) => c.userId === userId && !c.disconnectedAt) || null;
  }

  anyConnection() {
    return this.data.connections.find((c) => !c.disconnectedAt) || null;
  }

  setConnection(conn) {
    const existing = this.data.connections.find((c) => c.userId === conn.userId && !c.disconnectedAt);
    if (existing) {
      Object.assign(existing, conn);
    } else {
      this.data.connections.push(Object.assign({ id: newId('con'), connectedAt: nowIso() }, conn));
    }
    this.save();
    return this.connection(conn.userId);
  }

  clearConnection(userId) {
    const c = this.connection(userId);
    if (!c) return null;
    c.disconnectedAt = nowIso();
    c.tokenEnc = null;
    c.tokenLast4 = null;
    c.subscribed = false;
    this.save();
    return c;
  }


  // --- whatsapp connection (one WhatsApp Business number per creator)
  waConnection(userId) {
    return (this.data.waConnections || []).find((c) => c.userId === userId && !c.disconnectedAt) || null;
  }

  waConnectionByPhoneNumberId(phoneNumberId) {
    return (
      (this.data.waConnections || []).find(
        (c) => !c.disconnectedAt && String(c.phoneNumberId) === String(phoneNumberId)
      ) || null
    );
  }

  setWaConnection(conn) {
    if (!Array.isArray(this.data.waConnections)) this.data.waConnections = [];
    const existing = this.data.waConnections.find((c) => c.userId === conn.userId && !c.disconnectedAt);
    if (existing) Object.assign(existing, conn);
    else this.data.waConnections.push(Object.assign({ id: newId('wac'), connectedAt: nowIso() }, conn));
    this.save();
    return this.waConnection(conn.userId);
  }

  clearWaConnection(userId) {
    const c = this.waConnection(userId);
    if (!c) return null;
    c.disconnectedAt = nowIso();
    c.tokenEnc = null;
    this.save();
    return c;
  }

  // --- youtube connection
  ytConnection(userId) {
    return (this.data.ytConnections || []).find((c) => c.userId === userId && !c.disconnectedAt) || null;
  }

  setYtConnection(conn) {
    if (!Array.isArray(this.data.ytConnections)) this.data.ytConnections = [];
    const existing = this.data.ytConnections.find((c) => c.userId === conn.userId && !c.disconnectedAt);
    if (existing) Object.assign(existing, conn);
    else this.data.ytConnections.push(Object.assign({ id: newId('ytc'), connectedAt: nowIso() }, conn));
    this.save();
    return this.ytConnection(conn.userId);
  }

  clearYtConnection(userId) {
    const c = this.ytConnection(userId);
    if (!c) return null;
    c.disconnectedAt = nowIso();
    c.refreshEnc = null;
    this.save();
    return c;
  }

  // --- events
  addEvent(ev) {
    const event = Object.assign(
      {
        id: newId('evt'),
        status: 'received',
        receivedAt: nowIso(),
        draft: null,
        replyText: null,
        result: null,
        error: null,
      },
      ev
    );
    this.data.events.unshift(event);
    // Finished messages go first, so one that still needs a reply is not lost to a busy day.
    if (this.data.events.length > 1000) {
      const done = this.data.events.findLastIndex((e) => /^(sent|skipped)$/.test(e.status));
      this.data.events.splice(done > 0 ? done : this.data.events.length - 1, 1);
    }
    this.save();
    return event;
  }

  findEventBySource(sourceId) {
    return this.data.events.find((e) => (e.sourceId && e.sourceId === sourceId) || (e.merged && e.merged.includes(sourceId))) || null;
  }

  getEvent(id, userId) {
    const e = this.data.events.find((x) => x.id === id);
    if (!e) return null;
    if (userId && e.userId !== userId) return null;
    return e;
  }

  updateEvent(id, patch) {
    const e = this.data.events.find((x) => x.id === id);
    if (!e) return null;
    Object.assign(e, patch);
    this.save();
    return e;
  }

  eventsFor(userId, limit) {
    return this.data.events.filter((e) => e.userId === userId).slice(0, limit || 50);
  }

  countsFor(userId) {
    const evs = this.data.events.filter(
      (e) => e.userId === userId && !/^outbound/.test(e.type)
    );
    const answered = evs.filter((e) => e.status === 'sent').length;
    const pending = evs.filter((e) => e.status === 'ready').length;
    const failed = evs.filter((e) => e.status === 'failed').length;
    return { asked: evs.length, answered, pending, failed };
  }
}

module.exports = { Store, newId, nowIso };
