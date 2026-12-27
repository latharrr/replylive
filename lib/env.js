'use strict';
const fs = require('fs');
const path = require('path');

// Minimal .env loader. Values never get logged anywhere in this app.
function loadEnv(file) {
  const p = file || path.join(__dirname, '..', '.env');
  if (!fs.existsSync(p)) return;
  const text = fs.readFileSync(p, 'utf8');
  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = val;
  }
}

function env(name, fallback) {
  const v = process.env[name];
  if (v === undefined || v === '') return fallback;
  return v;
}

function required(name) {
  const v = env(name);
  if (!v) throw new Error('missing env ' + name);
  return v;
}

module.exports = { loadEnv, env, required };
