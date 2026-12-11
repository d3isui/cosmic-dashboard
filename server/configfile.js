'use strict';
// Reads and surgically edits the server's config.yaml without disturbing comments or layout.

const fs = require('fs');
const path = require('path');
const YAML = require('yaml');
const cfg = require('./config');

const SECRET_KEYS = new Set(['DB_PASS']);

function read() { return fs.readFileSync(cfg.paths.config, 'utf8'); }

function backup(text) {
  const dir = path.join(cfg.dataDir, 'config-backups');
  fs.mkdirSync(dir, { recursive: true });
  const name = `config-${new Date().toISOString().replace(/[:.]/g, '-')}.yaml`;
  fs.writeFileSync(path.join(dir, name), text);
  const all = fs.readdirSync(dir).filter((f) => f.endsWith('.yaml')).sort();
  for (const f of all.slice(0, Math.max(0, all.length - 30))) fs.rmSync(path.join(dir, f), { force: true });
  return name;
}

function write(text) {
  YAML.parse(text); // throws on invalid YAML so we never save a broken config
  const old = read();
  if (old === text) return null;
  const b = backup(old);
  // write in place (the file is bind-mounted, so rename would break the mount)
  fs.writeFileSync(cfg.paths.config, text);
  return b;
}

function listBackups() {
  const dir = path.join(cfg.dataDir, 'config-backups');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith('.yaml')).sort().reverse();
}
function readBackup(name) {
  if (!/^config-[\w-]+\.yaml$/.test(name)) throw new Error('bad backup name');
  return fs.readFileSync(path.join(cfg.dataDir, 'config-backups', name), 'utf8');
}

// ---------------------------------------------------------------- scalar helpers
function formatScalar(v) {
  if (typeof v === 'boolean' || typeof v === 'number') return String(v);
  const s = String(v);
  const plainSafe = /^[A-Za-z][A-Za-z0-9 _.,!?'()/-]*$/.test(s) && !/^(true|false|yes|no|on|off|null|~)$/i.test(s) && !/\s$/.test(s) && !s.includes(': ') && !s.includes(' #');
  return plainSafe ? s : JSON.stringify(s);
}

// Split "key: value   # comment" into its parts.
const KEY_LINE = /^(\s*(?:-\s+)?)([A-Za-z_][A-Za-z0-9_]*):(\s*)(.*)$/;
function splitLine(line) {
  const m = KEY_LINE.exec(line);
  if (!m) return null;
  const [, indent, key, gap, rest] = m;
  let valEnd = rest.length;
  if (rest.startsWith('"')) {
    let i = 1;
    while (i < rest.length && !(rest[i] === '"' && rest[i - 1] !== '\\')) i++;
    valEnd = i + 1;
  } else if (rest.startsWith("'")) {
    let i = 1;
    while (i < rest.length) { if (rest[i] === "'" && rest[i + 1] === "'") { i += 2; continue; } if (rest[i] === "'") break; i++; }
    valEnd = i + 1;
  } else {
    const c = /\s+#/.exec(rest);
    if (c) valEnd = c.index;
    else if (rest.startsWith('#')) valEnd = 0;
  }
  const raw = rest.slice(0, valEnd).trimEnd();
  const tail = rest.slice(valEnd);
  const comment = (/#(.*)$/.exec(tail) || [])[1]?.trim() ?? '';
  const commentCol = tail.includes('#') ? indent.length + key.length + 1 + gap.length + valEnd + tail.indexOf('#') : -1;
  return { indent, key, gap, raw, comment, commentCol };
}

function rebuildLine(p, value) {
  let line = `${p.indent}${p.key}:${p.gap || ' '}${formatScalar(value)}`;
  if (p.commentCol >= 0) {
    line = line.padEnd(Math.max(p.commentCol, line.length + 1), ' ') + '#' + (p.comment ? p.comment : '');
  }
  return line;
}

function parseRaw(raw) {
  if (raw === '') return '';
  try { return YAML.parse(raw); } catch { return raw; }
}

// ---------------------------------------------------------------- worlds
function worldRanges(lines) {
  const start = lines.findIndex((l) => /^worlds:\s*(#.*)?$/.test(l));
  if (start < 0) return [];
  const items = [];
  for (let i = start + 1; i < lines.length; i++) {
    const l = lines[i];
    if (/^\S/.test(l) && !l.startsWith('#')) break; // next top-level key
    if (/^\s*-\s+\S/.test(l)) items.push({ start: i, end: i });
    if (items.length && l.trim() && !l.trim().startsWith('#')) items[items.length - 1].end = i;
  }
  return items;
}

function getWorlds() {
  const doc = YAML.parse(read());
  return (doc.worlds ?? []).map((w, i) => ({ id: i, ...w }));
}

function setWorldKeys(worldId, values) {
  const lines = read().split('\n');
  const ranges = worldRanges(lines);
  const r = ranges[worldId];
  if (!r) throw new Error(`world ${worldId} is not defined in config.yaml`);
  let keyIndent = null;
  for (const [key, value] of Object.entries(values)) {
    let found = false;
    for (let i = r.start; i <= r.end; i++) {
      const p = splitLine(lines[i]);
      if (!p) continue;
      if (keyIndent === null && !p.indent.includes('-')) keyIndent = p.indent;
      if (p.key === key) { lines[i] = rebuildLine(p, value); found = true; break; }
    }
    if (!found) {
      const ind = keyIndent ?? '    ';
      lines.splice(r.end + 1, 0, `${ind}${key}: ${formatScalar(value)}`);
      r.end++;
    }
  }
  return write(lines.join('\n'));
}

// ---------------------------------------------------------------- server settings
function serverRange(lines) {
  const start = lines.findIndex((l) => /^server:\s*(#.*)?$/.test(l));
  if (start < 0) return null;
  let end = lines.length - 1;
  for (let i = start + 1; i < lines.length; i++) if (/^\S/.test(lines[i]) && !lines[i].startsWith('#')) { end = i - 1; break; }
  return { start, end };
}

function getServerSettings() {
  const lines = read().split('\n');
  const r = serverRange(lines);
  if (!r) return [];
  const groups = [];
  let cur = { name: 'General', settings: [] };
  groups.push(cur);
  for (let i = r.start + 1; i <= r.end; i++) {
    const t = lines[i].trim();
    if (!t) continue;
    if (t.startsWith('#')) {
      const h = t.replace(/^#\s*/, '');
      if (/configuration|flags/i.test(h) && h.length < 60) { cur = { name: h, settings: [] }; groups.push(cur); }
      continue;
    }
    const p = splitLine(lines[i]);
    if (!p) continue;
    const value = parseRaw(p.raw);
    if (value !== null && typeof value === 'object') continue;
    cur.settings.push({ key: p.key, value: SECRET_KEYS.has(p.key) ? '••••••' : value, type: typeof value, comment: p.comment, secret: SECRET_KEYS.has(p.key) });
  }
  return groups.filter((g) => g.settings.length);
}

function setServerKeys(values) {
  const lines = read().split('\n');
  const r = serverRange(lines);
  if (!r) throw new Error('no server: section in config.yaml');
  for (const [key, value] of Object.entries(values)) {
    if (SECRET_KEYS.has(key)) throw new Error(`${key} can only be edited in the raw editor`);
    let done = false;
    for (let i = r.start + 1; i <= r.end; i++) {
      const p = splitLine(lines[i]);
      if (p && p.key === key) {
        const old = parseRaw(p.raw);
        let v = value;
        if (typeof old === 'boolean') v = value === true || value === 'true';
        else if (typeof old === 'number') { v = Number(value); if (Number.isNaN(v)) throw new Error(`${key} must be a number`); }
        lines[i] = rebuildLine(p, v);
        done = true;
        break;
      }
    }
    if (!done) throw new Error(`unknown setting ${key}`);
  }
  return write(lines.join('\n'));
}

module.exports = { read, write, listBackups, readBackup, getWorlds, setWorldKeys, getServerSettings, setServerKeys, _splitLine: splitLine, _formatScalar: formatScalar };
