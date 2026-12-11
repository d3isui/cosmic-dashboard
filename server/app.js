'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');

const cfg = require('./config');
const S = require('./services');
const search = require('./search');
const conf = require('./configfile');
const { JOBS, jobClass, ELEMENTS } = require('./gamedata');

fs.mkdirSync(cfg.dataDir, { recursive: true });

if (!cfg.password) {
  console.error('DASHBOARD_PASSWORD is not set. Refusing to start without a password.');
  process.exit(1);
}

// ------------------------------------------------------------------ sessions (signed cookie, no deps)
const secretFile = path.join(cfg.dataDir, '.session-secret');
if (!fs.existsSync(secretFile)) fs.writeFileSync(secretFile, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
const SECRET = process.env.SESSION_SECRET || fs.readFileSync(secretFile, 'utf8').trim();
const COOKIE = 'mdash';
const SESSION_DAYS = 14;

const sign = (s) => crypto.createHmac('sha256', SECRET).update(s).digest('base64url');
function makeToken() {
  const payload = Buffer.from(JSON.stringify({ exp: Date.now() + SESSION_DAYS * 864e5, n: crypto.randomBytes(6).toString('hex') })).toString('base64url');
  return `${payload}.${sign(payload)}`;
}
function validToken(t) {
  if (!t || !t.includes('.')) return false;
  const [p, s] = t.split('.');
  const good = sign(p);
  if (s.length !== good.length || !crypto.timingSafeEqual(Buffer.from(s), Buffer.from(good))) return false;
  try { return JSON.parse(Buffer.from(p, 'base64url').toString()).exp > Date.now(); } catch { return false; }
}
function cookies(req) {
  return Object.fromEntries((req.headers.cookie || '').split(';').map((c) => c.trim().split('=')).filter((a) => a.length === 2));
}
const pwHash = crypto.createHash('sha256').update(cfg.password).digest();
function passwordOk(given) {
  return crypto.timingSafeEqual(crypto.createHash('sha256').update(String(given ?? '')).digest(), pwHash);
}
const attempts = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const a = (attempts.get(ip) || []).filter((t) => now - t < 60_000);
  attempts.set(ip, a);
  return a.length >= 6;
}

// ------------------------------------------------------------------ audit log
const AUDIT = path.join(cfg.dataDir, 'audit.jsonl');
function audit(req, action, detail = {}) {
  const line = JSON.stringify({ t: Date.now(), ip: req.ip, action, ...detail });
  fs.appendFile(AUDIT, line + '\n', () => {});
}

// ------------------------------------------------------------------ player-count history
const HIST = path.join(cfg.dataDir, 'history.json');
let history = [];
try { history = JSON.parse(fs.readFileSync(HIST, 'utf8')); } catch { history = []; }
let lastAdminStatus = null;
async function sample() {
  let players = null;
  let up = false;
  try { lastAdminStatus = await S.admin('GET', '/api/status'); players = lastAdminStatus.worlds.reduce((a, w) => a + w.players, 0); up = true; } catch {
    lastAdminStatus = null;
    up = (await S.probe(cfg.game.host, cfg.game.loginPort)).ok;
    if (up) { try { players = (await S.q('SELECT COUNT(*) n FROM accounts WHERE loggedin > 0'))[0].n; } catch { /* db down */ } }
  }
  history.push({ t: Date.now(), p: players, up });
  const cutoff = Date.now() - 14 * 864e5;
  while (history.length && history[0].t < cutoff) history.shift();
}
setInterval(() => sample().catch(() => {}), 60_000);
setInterval(() => fs.writeFile(HIST, JSON.stringify(history), () => {}), 5 * 60_000);
setTimeout(() => sample().catch(() => {}), 3000);

// ------------------------------------------------------------------ app
const app = express();
app.set('trust proxy', 'loopback');
app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));
app.use((req, res, next) => { res.set('X-Frame-Options', 'DENY'); res.set('X-Content-Type-Options', 'nosniff'); next(); });

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const bad = (msg) => new HttpError(400, msg);

app.post('/api/login', (req, res) => {
  if (rateLimited(req.ip)) return res.status(429).json({ error: 'Too many attempts. Wait a minute and try again.' });
  if (!passwordOk(req.body?.password)) {
    attempts.get(req.ip).push(Date.now());
    return res.status(401).json({ error: 'Wrong password.' });
  }
  res.set('Set-Cookie', `${COOKIE}=${makeToken()}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_DAYS * 86400}`);
  audit(req, 'login');
  res.json({ ok: true });
});
app.post('/api/logout', (req, res) => {
  res.set('Set-Cookie', `${COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`);
  res.json({ ok: true });
});

// everything below requires a session
app.use('/api', (req, res, next) => {
  if (!validToken(cookies(req)[COOKIE])) return res.status(401).json({ error: 'Not signed in.' });
  // JSON-only writes: blocks cross-site form posts (they can't set this content type without CORS)
  if (req.method !== 'GET' && !req.is('application/json')) return res.status(415).json({ error: 'JSON body required.' });
  next();
});

app.get('/api/me', (req, res) => res.json({ ok: true, iconBase: cfg.iconBase }));

// ------------------------------------------------------------------ overview / status
async function onlineMap() {
  try {
    const players = await S.admin('GET', '/api/players');
    return { source: 'live', players };
  } catch {
    return { source: 'none', players: [] };
  }
}

app.get('/api/status', wrap(async (req, res) => {
  const worldsCfg = safe(() => conf.getWorlds(), []);
  const ports = [cfg.game.loginPort];
  worldsCfg.forEach((w, wi) => { for (let c = 0; c < (w.channels || 0); c++) ports.push(7575 + wi * 100 + c); });
  const [container, probes, dbUp, adminStatus] = await Promise.all([
    S.containerState(),
    Promise.all(ports.map((p) => S.probe(cfg.game.host, p))),
    S.dbOk(),
    S.admin('GET', '/api/status').catch((e) => ({ error: e.message })),
  ]);
  if (!adminStatus.error) lastAdminStatus = adminStatus;
  const login = probes[0];
  let state = 'down';
  if (login.ok) state = 'up';
  else if (container.running) state = 'starting';
  if (adminStatus.shutdownAt) state = 'restarting-soon';
  res.json({
    state,
    container,
    login,
    channels: probes.slice(1),
    db: dbUp,
    admin: adminStatus.error ? { ok: false, error: adminStatus.error } : { ok: true, ...adminStatus },
    index: search.info(),
  });
}));

app.get('/api/overview', wrap(async (req, res) => {
  const out = { history: history.slice(-60 * 24 * 7) };
  try {
    const [[acc], [chr], [banned], [newAcc], [newChr], [mesos], classes, levels, [guilds]] = await Promise.all([
      S.q('SELECT COUNT(*) n FROM accounts'),
      S.q('SELECT COUNT(*) n FROM characters'),
      S.q('SELECT COUNT(*) n FROM accounts WHERE banned = 1'),
      S.q('SELECT COUNT(*) n FROM accounts WHERE createdat > NOW() - INTERVAL 7 DAY'),
      S.q('SELECT COUNT(*) n FROM characters WHERE createdate > NOW() - INTERVAL 7 DAY'),
      S.q('SELECT COALESCE(SUM(meso),0) n FROM characters WHERE gm = 0'),
      S.q('SELECT job, COUNT(*) n FROM characters WHERE gm = 0 GROUP BY job'),
      S.q('SELECT LEAST(FLOOR(level/10)*10, 200) b, COUNT(*) n FROM characters WHERE gm = 0 GROUP BY b ORDER BY b'),
      S.q('SELECT COUNT(*) n FROM guilds'),
    ]);
    const byClass = {};
    for (const r of classes) byClass[jobClass(r.job)] = (byClass[jobClass(r.job)] || 0) + r.n;
    Object.assign(out, {
      db: true,
      accounts: acc.n, characters: chr.n, banned: banned.n, newAccounts7d: newAcc.n, newCharacters7d: newChr.n,
      totalMesos: Number(mesos.n), guilds: guilds.n,
      classes: byClass, levels: levels.map((l) => ({ bucket: l.b, n: l.n })),
    });
    out.recent = await S.q('SELECT c.id, c.name, c.level, c.job, a.lastlogin FROM characters c JOIN accounts a ON a.id = c.accountid WHERE a.lastlogin IS NOT NULL ORDER BY a.lastlogin DESC LIMIT 8');
    out.recent.forEach((r) => { r.jobName = JOBS[r.job] ?? r.job; });
  } catch (e) {
    out.db = false;
    out.dbError = e.message;
  }
  res.json(out);
}));

// ------------------------------------------------------------------ server control
app.post('/api/server/:action', wrap(async (req, res, next) => {
  const a = req.params.action;
  if (!['start', 'stop', 'restart'].includes(a)) return next();
  if (a !== 'start') { try { await S.admin('POST', '/api/saveall', {}); } catch { /* best effort */ } }
  audit(req, `server.${a}`);
  await S.containerAction(a);
  res.json({ ok: true });
}));
app.post('/api/server/schedule', wrap(async (req, res) => {
  const minutes = Math.max(0, Math.min(120, +req.body.minutes || 0));
  const r = await S.admin('POST', '/api/shutdown', { minutes, message: req.body.message || '' });
  audit(req, 'server.schedule-restart', { minutes });
  res.json(r);
}));
app.post('/api/server/schedule/cancel', wrap(async (req, res) => {
  await S.admin('POST', '/api/shutdown/cancel', {});
  audit(req, 'server.cancel-restart');
  res.json({ ok: true });
}));
app.post('/api/server/saveall', wrap(async (req, res) => {
  const r = await S.admin('POST', '/api/saveall', {});
  audit(req, 'server.saveall', { saved: r.saved });
  res.json(r);
}));
app.get('/api/server/logs', wrap(async (req, res) => {
  const tail = Math.min(5000, +req.query.tail || 400);
  res.json({ lines: await S.containerLogs(tail, +req.query.since || 0) });
}));
app.get('/api/server/stats', wrap(async (req, res) => res.json((await S.containerStats().catch(() => null)) ?? {})));

// ------------------------------------------------------------------ worlds, MotD, rates, notices
app.get('/api/worlds', wrap(async (req, res) => {
  const cfgWorlds = safe(() => conf.getWorlds(), []);
  let live = null;
  try { live = (await S.admin('GET', '/api/status')).worlds; } catch { /* offline */ }
  res.json(cfgWorlds.map((w) => ({ config: w, live: live?.find((l) => l.id === w.id) ?? null })));
}));

app.post('/api/worlds/:id/motd', wrap(async (req, res) => {
  const id = +req.params.id;
  const msg = String(req.body.message ?? '').slice(0, 200);
  const result = {};
  if (req.body.live !== false) result.live = await S.admin('POST', '/api/motd', { world: id, message: msg }).then(() => true, (e) => e.message);
  if (req.body.persist !== false) { conf.setWorldKeys(id, { server_message: msg }); result.saved = true; }
  audit(req, 'world.motd', { world: id, message: msg });
  res.json({ ok: true, ...result });
}));

app.post('/api/worlds/:id/rates', wrap(async (req, res) => {
  const id = +req.params.id;
  const map = { exp: 'exp_rate', meso: 'meso_rate', drop: 'drop_rate', bossDrop: 'boss_drop_rate', quest: 'quest_rate' };
  const vals = {};
  for (const k of Object.keys(map)) if (req.body[k] !== undefined && req.body[k] !== '') {
    const v = Math.round(+req.body[k]);
    if (!(v >= 1 && v <= 10000)) throw bad(`${k} rate must be between 1 and 10000`);
    vals[k] = v;
  }
  if (!Object.keys(vals).length) throw bad('no rates given');
  const result = {};
  if (req.body.live !== false) result.live = await S.admin('POST', '/api/rates', { world: id, announce: req.body.announce ? 1 : 0, ...vals }).then(() => true, (e) => e.message);
  if (req.body.persist !== false) {
    conf.setWorldKeys(id, Object.fromEntries(Object.entries(vals).map(([k, v]) => [map[k], v])));
    result.saved = true;
  }
  audit(req, 'world.rates', { world: id, ...vals });
  res.json({ ok: true, ...result });
}));

app.post('/api/worlds/:id/listing', wrap(async (req, res) => {
  const id = +req.params.id;
  const keys = {};
  if (req.body.flag !== undefined) { const f = +req.body.flag; if (![0, 1, 2, 3].includes(f)) throw bad('flag must be 0-3'); keys.flag = f; }
  if (req.body.eventMessage !== undefined) keys.event_message = String(req.body.eventMessage).slice(0, 100);
  if (req.body.recommended !== undefined) keys.why_am_i_recommended = String(req.body.recommended).slice(0, 100);
  const result = {};
  if (keys.flag !== undefined) result.live = await S.admin('POST', '/api/flag', { world: id, flag: keys.flag }).then(() => true, (e) => e.message);
  conf.setWorldKeys(id, keys);
  audit(req, 'world.listing', { world: id, ...keys });
  res.json({ ok: true, saved: true, ...result });
}));

app.post('/api/notice', wrap(async (req, res) => {
  const message = String(req.body.message ?? '').trim().slice(0, 300);
  if (!message) throw bad('message is empty');
  const type = +req.body.type || 6;
  await S.admin('POST', '/api/notice', { world: req.body.world ?? -1, type, message });
  audit(req, 'notice', { type, message });
  res.json({ ok: true });
}));

// ------------------------------------------------------------------ config.yaml
app.get('/api/config/settings', wrap(async (req, res) => res.json(conf.getServerSettings())));
app.post('/api/config/settings', wrap(async (req, res) => {
  const values = req.body.values || {};
  const backupName = conf.setServerKeys(values);
  audit(req, 'config.settings', { keys: Object.keys(values) });
  res.json({ ok: true, backup: backupName });
}));
app.get('/api/config/raw', wrap(async (req, res) => res.json({ text: conf.read(), backups: conf.listBackups() })));
app.put('/api/config/raw', wrap(async (req, res) => {
  try {
    const b = conf.write(String(req.body.text ?? ''));
    audit(req, 'config.raw');
    res.json({ ok: true, backup: b });
  } catch (e) { throw bad('Not saved, the YAML is invalid: ' + e.message); }
}));
app.get('/api/config/backups/:name', wrap(async (req, res) => res.json({ text: conf.readBackup(req.params.name) })));

// ------------------------------------------------------------------ online players
app.get('/api/online', wrap(async (req, res) => {
  const o = await onlineMap();
  for (const p of o.players) { p.jobName = JOBS[p.job] ?? `Job ${p.job}`; p.class = jobClass(p.job); }
  res.json(o);
}));
app.post('/api/online/:name/kick', wrap(async (req, res) => {
  await S.admin('POST', '/api/kick', { name: req.params.name });
  audit(req, 'player.kick', { name: req.params.name });
  res.json({ ok: true });
}));

// ------------------------------------------------------------------ accounts
const ACCOUNT_COLS = 'a.id, a.name, a.loggedin, a.lastlogin, a.createdat, a.banned, a.banreason, a.tempban, a.nxCredit, a.maplePoint, a.nxPrepaid, a.characterslots, a.email, a.mute, a.votepoints, a.rewardpoints';

app.get('/api/accounts', wrap(async (req, res) => {
  const where = [];
  const p = [];
  const qs = String(req.query.q ?? '').trim();
  if (qs) {
    where.push('(a.name LIKE ? OR a.id = ? OR a.id IN (SELECT accountid FROM characters WHERE name LIKE ?))');
    p.push(`%${qs}%`, /^\d+$/.test(qs) ? +qs : -1, `%${qs}%`);
  }
  if (req.query.filter === 'banned') where.push('a.banned = 1');
  if (req.query.filter === 'online') where.push('a.loggedin > 0');
  if (req.query.filter === 'gm') where.push('a.id IN (SELECT accountid FROM characters WHERE gm > 0)');
  const sort = { name: 'a.name', created: 'a.createdat', login: 'a.lastlogin', id: 'a.id' }[req.query.sort] ?? 'a.lastlogin';
  const dir = req.query.dir === 'asc' ? 'ASC' : 'DESC';
  const page = Math.max(1, +req.query.page || 1);
  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const [rows, [cnt]] = await Promise.all([
    S.q(`SELECT ${ACCOUNT_COLS}, (SELECT COUNT(*) FROM characters c WHERE c.accountid = a.id) chars,
         (SELECT MAX(gm) FROM characters c WHERE c.accountid = a.id) maxgm
         FROM accounts a ${w} ORDER BY ${sort} ${dir} LIMIT 50 OFFSET ?`, [...p, (page - 1) * 50]),
    S.q(`SELECT COUNT(*) n FROM accounts a ${w}`, p),
  ]);
  res.json({ total: cnt.n, page, rows });
}));

app.get('/api/accounts/:id', wrap(async (req, res) => {
  const id = +req.params.id;
  const [acc] = await S.q(`SELECT ${ACCOUNT_COLS}, a.ip, a.macs, a.hwid, a.birthday FROM accounts a WHERE a.id = ?`, [id]);
  if (!acc) throw new HttpError(404, 'Account not found.');
  const chars = await S.q('SELECT id, name, level, job, world, gm, map, meso, fame, createdate FROM characters WHERE accountid = ? ORDER BY level DESC', [id]);
  chars.forEach((c) => { c.jobName = JOBS[c.job] ?? c.job; c.mapName = search.mapRef(c.map).name; });
  const [bans] = await S.q('SELECT (SELECT COUNT(*) FROM ipbans WHERE aid = ?) ip, (SELECT COUNT(*) FROM macbans WHERE aid = ?) mac', [String(id), String(id)]);
  const online = (await onlineMap()).players.filter((p) => p.accountId === id);
  res.json({ account: acc, characters: chars, bans, online });
}));

async function accountOnline(id) {
  const o = await onlineMap();
  return o.players.find((p) => p.accountId === id) || null;
}
async function requireAccountOffline(id) {
  const on = await accountOnline(id);
  if (on) throw bad(`${on.name} is online right now. Kick them first; changes made while online get overwritten when the game saves.`);
}

app.post('/api/accounts', wrap(async (req, res) => {
  const name = String(req.body.name ?? '').trim();
  const pw = String(req.body.password ?? '');
  if (!/^[A-Za-z0-9]{4,12}$/.test(name)) throw bad('Account names are 4 to 12 letters or digits.');
  if (pw.length < 4) throw bad('Passwords need at least 4 characters.');
  const hash = bcrypt.hashSync(pw, 12).replace(/^\$2b\$/, '$2a$');
  try {
    const r = await S.q('INSERT INTO accounts (name, password, birthday, tempban, tos) VALUES (?, ?, ?, ?, 1)', [name, hash, '2005-05-11', '2005-05-11 00:00:00']);
    audit(req, 'account.create', { name });
    res.json({ ok: true, id: r.insertId });
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') throw bad('That account name is taken.');
    throw e;
  }
}));

app.post('/api/accounts/:id/ban', wrap(async (req, res) => {
  const id = +req.params.id;
  const reason = String(req.body.reason || 'Banned from dashboard').slice(0, 200);
  const on = await accountOnline(id);
  if (on) await S.admin('POST', '/api/ban', { name: on.name, reason });
  else await S.q('UPDATE accounts SET banned = 1, banreason = ? WHERE id = ?', [reason, id]);
  audit(req, 'account.ban', { id, reason });
  res.json({ ok: true, kicked: !!on });
}));
app.post('/api/accounts/:id/unban', wrap(async (req, res) => {
  const id = +req.params.id;
  await S.q("UPDATE accounts SET banned = 0, banreason = NULL, tempban = '2005-05-11 00:00:00' WHERE id = ?", [id]);
  await S.q('DELETE FROM ipbans WHERE aid = ?', [String(id)]);
  await S.q('DELETE FROM macbans WHERE aid = ?', [String(id)]);
  audit(req, 'account.unban', { id });
  res.json({ ok: true });
}));
app.post('/api/accounts/:id/unstick', wrap(async (req, res) => {
  const id = +req.params.id;
  await requireAccountOffline(id);
  await S.q('UPDATE accounts SET loggedin = 0 WHERE id = ?', [id]);
  audit(req, 'account.unstick', { id });
  res.json({ ok: true });
}));
app.post('/api/accounts/:id/password', wrap(async (req, res) => {
  const id = +req.params.id;
  const pw = String(req.body.password ?? '');
  if (pw.length < 4) throw bad('Passwords need at least 4 characters.');
  const hash = bcrypt.hashSync(pw, 12).replace(/^\$2b\$/, '$2a$');
  await S.q("UPDATE accounts SET password = ?, pin = '', pic = '' WHERE id = ?", [hash, id]);
  audit(req, 'account.password', { id });
  res.json({ ok: true });
}));
app.post('/api/accounts/:id/cash', wrap(async (req, res) => {
  const id = +req.params.id;
  await requireAccountOffline(id);
  const v = {};
  for (const k of ['nxCredit', 'maplePoint', 'nxPrepaid', 'votepoints', 'rewardpoints', 'characterslots']) {
    if (req.body[k] !== undefined && req.body[k] !== '') {
      const n = Math.round(+req.body[k]);
      if (!(n >= 0 && n <= 2_000_000_000)) throw bad(`${k} is out of range`);
      v[k] = n;
    }
  }
  if (!Object.keys(v).length) throw bad('nothing to change');
  await S.q(`UPDATE accounts SET ${Object.keys(v).map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, [...Object.values(v), id]);
  audit(req, 'account.cash', { id, ...v });
  res.json({ ok: true });
}));

// ------------------------------------------------------------------ characters
app.get('/api/characters', wrap(async (req, res) => {
  const where = [];
  const p = [];
  const qs = String(req.query.q ?? '').trim();
  if (qs) { where.push('(c.name LIKE ? OR c.id = ?)'); p.push(`%${qs}%`, /^\d+$/.test(qs) ? +qs : -1); }
  if (req.query.minLevel) { where.push('c.level >= ?'); p.push(+req.query.minLevel); }
  if (req.query.maxLevel) { where.push('c.level <= ?'); p.push(+req.query.maxLevel); }
  if (req.query.job) { where.push('c.job = ?'); p.push(+req.query.job); }
  if (req.query.class) {
    const jobs = Object.keys(JOBS).map(Number).filter((j) => jobClass(j) === req.query.class);
    where.push(`c.job IN (${jobs.map(() => '?').join(',')})`); p.push(...jobs);
  }
  if (req.query.gm === 'yes') where.push('c.gm > 0');
  if (req.query.gm === 'no') where.push('c.gm = 0');
  const sort = { level: 'c.level DESC, c.exp', name: 'c.name', fame: 'c.fame', meso: 'c.meso', created: 'c.createdate', id: 'c.id' }[req.query.sort] ?? 'c.level DESC, c.exp';
  const dir = req.query.dir === 'asc' ? 'ASC' : 'DESC';
  const page = Math.max(1, +req.query.page || 1);
  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const [rows, [cnt]] = await Promise.all([
    S.q(`SELECT c.id, c.name, c.level, c.job, c.world, c.gm, c.fame, c.meso, c.map, c.createdate, c.accountid, a.name account, a.loggedin, a.banned, g.name guild
         FROM characters c JOIN accounts a ON a.id = c.accountid LEFT JOIN guilds g ON g.guildid = c.guildid ${w}
         ORDER BY ${sort} ${dir} LIMIT 50 OFFSET ?`, [...p, (page - 1) * 50]),
    S.q(`SELECT COUNT(*) n FROM characters c ${w}`, p),
  ]);
  const online = new Set((await onlineMap()).players.map((x) => x.id));
  rows.forEach((r) => { r.jobName = JOBS[r.job] ?? r.job; r.class = jobClass(r.job); r.mapName = search.mapRef(r.map).name; r.online = online.has(r.id); });
  res.json({ total: cnt.n, page, rows });
}));

const INV_NAMES = { '-1': 'Equipped', 1: 'Equip', 2: 'Use', 3: 'Setup', 4: 'Etc', 5: 'Cash' };
app.get('/api/characters/:id', wrap(async (req, res) => {
  const id = +req.params.id;
  const [c] = await S.q(`SELECT c.*, a.name account, a.banned, g.name guild FROM characters c JOIN accounts a ON a.id = c.accountid
                         LEFT JOIN guilds g ON g.guildid = c.guildid WHERE c.id = ?`, [id]);
  if (!c) throw new HttpError(404, 'Character not found.');
  const items = await S.q(`SELECT i.inventoryitemid, i.itemid, i.inventorytype, i.position, i.quantity, i.owner, i.expiration,
      e.upgradeslots, e.level elevel, e.str, e.dex, e.int, e.luk, e.hp, e.mp, e.watk, e.matk, e.wdef, e.mdef, e.acc, e.avoid, e.speed, e.jump, e.vicious, e.itemlevel
      FROM inventoryitems i LEFT JOIN inventoryequipment e ON e.inventoryitemid = i.inventoryitemid
      WHERE i.characterid = ? AND i.type = 1 ORDER BY i.inventorytype, i.position`, [id]);
  const inv = {};
  for (const it of items) {
    const key = it.inventorytype === -1 || it.position < 0 ? 'Equipped' : INV_NAMES[it.inventorytype] ?? `Inv ${it.inventorytype}`;
    const ref = search.itemRef(it.itemid);
    (inv[key] ??= []).push({ ...it, name: ref.name, kind: ref.kind });
  }
  const skills = await S.q('SELECT skillid, skilllevel, masterlevel FROM skills WHERE characterid = ? AND skilllevel > 0 ORDER BY skillid', [id]).catch(() => []);
  skills.forEach((s) => { s.name = search.get('skills', s.skillid)?.name ?? `Skill ${s.skillid}`; });
  delete c.password;
  const live = (await onlineMap()).players.find((p) => p.id === id) || null;
  res.json({ character: { ...c, jobName: JOBS[c.job] ?? c.job, class: jobClass(c.job), mapName: search.mapRef(c.map).name }, inventory: inv, skills, online: live });
}));

async function requireCharOffline(id) {
  const live = (await onlineMap()).players.find((p) => p.id === id);
  if (live) throw bad(`${live.name} is online. Kick them first; the game would overwrite this change on its next save.`);
}
app.post('/api/characters/:id/edit', wrap(async (req, res) => {
  const id = +req.params.id;
  await requireCharOffline(id);
  const allowed = { level: [1, 200], meso: [0, 2147483647], fame: [-30000, 30000], map: [0, 999999999], job: [0, 2218], ap: [0, 32767], str: [4, 32767], dex: [4, 32767], int: [4, 32767], luk: [4, 32767] };
  const v = {};
  for (const [k, [lo, hi]] of Object.entries(allowed)) {
    if (req.body[k] === undefined || req.body[k] === '') continue;
    const n = Math.round(+req.body[k]);
    if (!(n >= lo && n <= hi)) throw bad(`${k} must be between ${lo} and ${hi}`);
    v[k] = n;
  }
  if (v.map !== undefined && !search.get('maps', v.map)) throw bad(`Map ${v.map} does not exist.`);
  if (v.job !== undefined && !JOBS[v.job]) throw bad(`Job ${v.job} does not exist.`);
  if (!Object.keys(v).length) throw bad('nothing to change');
  if (v.map !== undefined) v.spawnpoint = 0;
  await S.q(`UPDATE characters SET ${Object.keys(v).map((k) => `\`${k}\` = ?`).join(', ')} WHERE id = ?`, [...Object.values(v), id]);
  audit(req, 'character.edit', { id, ...v });
  res.json({ ok: true });
}));

// ------------------------------------------------------------------ rankings, guilds, reports
app.get('/api/rankings', wrap(async (req, res) => {
  const by = req.query.by || 'level';
  const where = ['c.gm = 0', 'a.banned = 0'];
  const p = [];
  if (req.query.class) {
    const jobs = Object.keys(JOBS).map(Number).filter((j) => jobClass(j) === req.query.class);
    where.push(`c.job IN (${jobs.map(() => '?').join(',')})`); p.push(...jobs);
  }
  const order = { level: 'c.level DESC, c.exp DESC', fame: 'c.fame DESC', meso: 'c.meso DESC', pq: 'c.PQPoints DESC', dojo: 'c.dojoPoints DESC', omok: 'c.omokwins DESC' }[by] ?? 'c.level DESC, c.exp DESC';
  const rows = await S.q(`SELECT c.id, c.name, c.level, c.exp, c.job, c.fame, c.meso, c.PQPoints pq, c.dojoPoints dojo, c.omokwins omok, g.name guild
    FROM characters c JOIN accounts a ON a.id = c.accountid LEFT JOIN guilds g ON g.guildid = c.guildid
    WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT 100`, p);
  rows.forEach((r) => { r.jobName = JOBS[r.job] ?? r.job; r.class = jobClass(r.job); });
  res.json(rows);
}));
app.get('/api/guilds', wrap(async (req, res) => {
  const rows = await S.q(`SELECT g.guildid id, g.name, g.GP gp, g.capacity, g.allianceId, g.notice, c.name leader, c.id leaderId, c.world,
     (SELECT COUNT(*) FROM characters m WHERE m.guildid = g.guildid) members,
     (SELECT ROUND(AVG(level)) FROM characters m WHERE m.guildid = g.guildid) avgLevel
     FROM guilds g LEFT JOIN characters c ON c.id = g.leader ORDER BY g.GP DESC LIMIT 500`);
  const online = (await onlineMap()).players;
  rows.forEach((r) => { r.online = online.filter((p) => p.guildId === r.id).length; });
  res.json(rows);
}));
app.get('/api/reports', wrap(async (req, res) => {
  res.json(await S.q(`SELECT r.id, r.reporttime, r.reason, r.description, r.chatlog, rc.name reporter, vc.name victim, vc.id victimId
     FROM reports r LEFT JOIN characters rc ON rc.id = r.reporterid LEFT JOIN characters vc ON vc.id = r.victimid
     ORDER BY r.reporttime DESC LIMIT 200`));
}));

// ------------------------------------------------------------------ GM levels and guild management
require('./routes-staff')(app, audit);
require('./routes-teleport')(app, audit);
require('./routes-connection')(app, audit);
require('./routes-bots')(app, audit);

// ------------------------------------------------------------------ game database search
const TYPES = new Set(['mobs', 'equips', 'items', 'npcs', 'maps', 'skills', 'quests', 'cosmetics']);
app.get('/api/db/meta', (req, res) => res.json({ index: search.info(), facets: search.facets(), elements: ELEMENTS }));
app.post('/api/db/rebuild', wrap(async (req, res) => {
  audit(req, 'index.rebuild');
  search.rebuild().catch(() => {});
  res.json({ ok: true, started: true });
}));
app.get('/api/db/:type', wrap(async (req, res) => {
  if (!TYPES.has(req.params.type)) throw new HttpError(404, 'unknown type');
  res.json(search.search(req.params.type, req.query));
}));

async function dropsForMob(id) {
  const rows = await S.q('SELECT id, itemid, minimum_quantity min, maximum_quantity max, questid, chance FROM drop_data WHERE dropperid = ? ORDER BY chance DESC', [id]);
  return rows.map((r) => ({ ...r, item: r.itemid === 0 ? { kind: 'meso', id: 0, name: 'Mesos' } : search.itemRef(r.itemid), quest: r.questid ? search.questRef(r.questid) : null }));
}

app.get('/api/db/:type/:id', wrap(async (req, res) => {
  const { type } = req.params;
  const id = +req.params.id;
  if (!TYPES.has(type)) throw new HttpError(404, 'unknown type');
  const e = search.get(type, id);
  if (!e) throw new HttpError(404, 'Not found in the game data.');
  const out = { type, entity: { ...e, _n: undefined } };
  const qr = search.idx().questRefs;
  const dbErr = (err) => { out.dbError = err.message; return []; };

  if (type === 'mobs') {
    out.drops = await dropsForMob(id).catch(dbErr);
    out.maps = e.maps.map(search.mapRef);
    out.quests = (qr.mobs.get(id) || []).map((r) => ({ ...search.questRef(r.quest), count: r.count }));
    if (e.link) out.link = search.mobRef(e.link);
  } else if (type === 'equips' || type === 'items') {
    out.droppedBy = (await S.q('SELECT id, dropperid, minimum_quantity min, maximum_quantity max, chance, questid FROM drop_data WHERE itemid = ? ORDER BY chance DESC', [id]).catch(dbErr))
      .map((r) => ({ ...r, mob: search.mobRef(r.dropperid) }));
    out.globalDrop = (await S.q('SELECT continent, chance, minimum_quantity min, maximum_quantity max FROM drop_data_global WHERE itemid = ?', [id]).catch(dbErr));
    out.soldBy = (await S.q('SELECT s.npcid, si.price, si.pitch FROM shopitems si JOIN shops s ON s.shopid = si.shopid WHERE si.itemid = ?', [id]).catch(dbErr))
      .map((r) => ({ ...r, npc: search.npcRef(r.npcid) }));
    out.reactors = await S.q('SELECT reactorid, chance FROM reactordrops WHERE itemid = ?', [id]).catch(dbErr);
    out.quests = (qr.items.get(id) || []).map((r) => ({ ...search.questRef(r.quest), role: r.role, count: r.count }));
    if (e.skillBook) out.skillBook = e.skillBook.map((s) => ({ id: s, name: search.get('skills', s)?.name ?? `Skill ${s}`, job: search.get('skills', s)?.jobName }));
    out.owners = (await S.q(`SELECT COUNT(DISTINCT characterid) chars, COALESCE(SUM(quantity),0) qty FROM inventoryitems WHERE itemid = ? AND type = 1`, [id]).catch(dbErr))[0] ?? null;
  } else if (type === 'npcs') {
    out.maps = e.maps.map(search.mapRef);
    out.shop = (await S.q('SELECT si.itemid, si.price, si.pitch, si.position FROM shopitems si JOIN shops s ON s.shopid = si.shopid WHERE s.npcid = ? ORDER BY si.position', [id]).catch(dbErr))
      .map((r) => ({ ...r, item: search.itemRef(r.itemid) }));
    out.quests = (qr.npcs.get(id) || []).map((r) => ({ ...search.questRef(r.quest), role: r.role }));
  } else if (type === 'maps') {
    out.mobs = e.mobs.map(([m, c]) => ({ ...search.mobRef(m), count: c }));
    out.npcs = e.npcs.map(search.npcRef);
    out.portals = e.portals.map(search.mapRef);
    out.returnMap = e.returnMap && e.returnMap !== 999999999 && e.returnMap !== id ? search.mapRef(e.returnMap) : null;
    out.players = (await S.q('SELECT COUNT(*) n FROM characters WHERE map = ?', [id]).catch(dbErr))[0]?.n ?? null;
  } else if (type === 'quests') {
    out.startNpc = e.startNpc ? search.npcRef(e.startNpc) : null;
    out.endNpc = e.endNpc ? search.npcRef(e.endNpc) : null;
    out.needItems = e.needItems.map((i) => ({ ...search.itemRef(i.id), count: i.count }));
    out.needMobs = e.needMobs.map((m) => ({ ...search.mobRef(m.id), count: m.count }));
    out.rewards = e.rewards.map((i) => ({ ...search.itemRef(i.id), count: i.count, job: i.job }));
    out.startGives = e.startGives.map((i) => ({ ...search.itemRef(i.id), count: i.count }));
    out.prereq = e.prereq.map((p) => ({ ...search.questRef(p.id), state: p.state }));
    out.next = e.nextQuest ? search.questRef(e.nextQuest) : null;
    out.jobNames = e.jobs.map((j) => JOBS[j] ?? j);
  } else if (type === 'skills') {
    out.books = search.idx().items.filter((i) => i.skillBook && i.skillBook.includes(id)).map((i) => search.itemRef(i.id));
  }
  res.json(out);
}));

// drop table editing
async function reloadDrops() {
  try { await S.admin('POST', '/api/reload/drops', {}); return true; } catch { return false; }
}
function dropBody(b) {
  const itemid = Math.round(+b.itemid);
  const min = Math.max(1, Math.round(+b.min || 1));
  const max = Math.max(min, Math.round(+b.max || min));
  const chance = Math.round(+b.chance);
  const questid = Math.max(0, Math.round(+b.questid || 0));
  if (!(chance >= 1 && chance <= 1_000_000)) throw bad('Chance is out of 1,000,000 and must be between 1 and 1000000.');
  if (itemid !== 0 && !search.itemName(itemid)) throw bad(`Item ${itemid} does not exist.`);
  return { itemid, min, max, chance, questid };
}
app.post('/api/drops', wrap(async (req, res) => {
  const mob = Math.round(+req.body.dropperid);
  if (!search.get('mobs', mob)) throw bad(`Monster ${mob} does not exist.`);
  const d = dropBody(req.body);
  const r = await S.q('INSERT INTO drop_data (dropperid, itemid, minimum_quantity, maximum_quantity, questid, chance) VALUES (?,?,?,?,?,?)', [mob, d.itemid, d.min, d.max, d.questid, d.chance]);
  audit(req, 'drops.add', { mob, ...d });
  res.json({ ok: true, id: r.insertId, reloaded: await reloadDrops() });
}));
app.put('/api/drops/:id', wrap(async (req, res) => {
  const d = dropBody(req.body);
  await S.q('UPDATE drop_data SET itemid = ?, minimum_quantity = ?, maximum_quantity = ?, questid = ?, chance = ? WHERE id = ?', [d.itemid, d.min, d.max, d.questid, d.chance, +req.params.id]);
  audit(req, 'drops.edit', { id: +req.params.id, ...d });
  res.json({ ok: true, reloaded: await reloadDrops() });
}));
app.delete('/api/drops/:id', wrap(async (req, res) => {
  const [row] = await S.q('SELECT * FROM drop_data WHERE id = ?', [+req.params.id]);
  await S.q('DELETE FROM drop_data WHERE id = ?', [+req.params.id]);
  audit(req, 'drops.delete', { row });
  res.json({ ok: true, reloaded: await reloadDrops() });
}));

// ------------------------------------------------------------------ audit
app.get('/api/audit', wrap(async (req, res) => {
  let lines = [];
  try { lines = fs.readFileSync(AUDIT, 'utf8').trim().split('\n').slice(-300).reverse().map((l) => JSON.parse(l)); } catch { /* none yet */ }
  res.json(lines);
}));

// ------------------------------------------------------------------ static frontend
app.use(express.static(path.join(__dirname, '..', 'public'), { index: 'index.html', maxAge: '1h' }));
app.get(/^\/(?!api\/).*/, (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'index.html')));

app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  const status = err.status || (err instanceof S.AdminError ? 503 : err.code && String(err.code).startsWith('ER_') ? 500 : err.code === 'ECONNREFUSED' ? 503 : 500);
  if (status >= 500 && !(err instanceof S.AdminError)) console.error('[api]', req.method, req.path, err);
  let msg = err.message;
  if (err.code === 'ECONNREFUSED' || err.code === 'ETIMEDOUT' || err.code === 'ENOTFOUND') msg = 'The database is not reachable.';
  res.status(status).json({ error: msg });
});

function safe(fn, dflt) { try { return fn(); } catch { return dflt; } }

search.init();
app.listen(cfg.port, () => console.log(`[dashboard] listening on :${cfg.port}`));
