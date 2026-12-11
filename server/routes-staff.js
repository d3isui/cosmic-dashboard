'use strict';
// GM permissions and guild management.

const S = require('./services');
const cfg = require('./config');
const { JOBS, jobClass } = require('./gamedata');
const BUNDLED_COMMANDS = require('./gm-commands.json');

// Labels are the community's usual names; Cosmic itself only knows the numbers 0-6.
const GM_LEVELS = [
  { level: 0, name: 'Player', summary: 'No GM powers. Only the @ player commands.' },
  { level: 1, name: 'Donor', summary: 'Lookup helpers such as who drops an item, plus GM buffs and going to towns.' },
  { level: 2, name: 'Junior GM', summary: 'The game treats the character as a GM from here on. Warping, spawning items, hiding, jailing and editing their own stats.' },
  { level: 3, name: 'GM', summary: 'Moderation and events: bans, notices, spawning monsters, starting events, killing and healing maps.' },
  { level: 4, name: 'Super GM', summary: 'Server-wide effects: changing rates, summoning bosses, item vac, player NPCs.' },
  { level: 5, name: 'Developer', summary: 'Debugging tools: packet logging, session lists, IP lists.' },
  { level: 6, name: 'Admin', summary: 'Full control, including shutdown, adding channels or worlds, and setting other GM levels.' },
];

class Bad extends Error { constructor(m) { super(m); this.status = 400; } }
const bad = (m) => new Bad(m);
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Who is online, and can we trust that answer?
async function liveState() {
  try {
    const players = await S.admin('GET', '/api/players');
    return { mode: 'api', players };
  } catch {
    const up = (await S.probe(cfg.game.host, cfg.game.loginPort)).ok;
    return { mode: up ? 'blind' : 'down', players: [] };
  }
}

// Guild edits go straight to the DB, so every member must be offline and the server must
// forget its cached copy afterwards. Throws a readable error when that isn't safe.
async function guildPreflight(gid, extraCharIds = []) {
  const st = await liveState();
  if (st.mode === 'blind') throw bad("The game server is running but its admin API isn't reachable, so the dashboard can't check who is online. Guild changes are blocked until it can.");
  const ids = new Set(extraCharIds.map(Number));
  const busy = st.players.filter((p) => (gid && p.guildId === gid) || ids.has(p.id));
  if (busy.length) throw bad(`${busy.map((p) => p.name).join(', ')} ${busy.length === 1 ? 'is' : 'are'} online. Guild changes need everyone involved to be offline, because the game saves guild data from memory.`);
  if (gid && st.mode === 'api') {
    const g = await S.admin('GET', `/api/guild?id=${gid}`).catch(() => null);
    if (g?.online?.length) throw bad(`${g.online.map((m) => m.name).join(', ')} ${g.online.length === 1 ? 'is' : 'are'} online in this guild. Try again once they log out.`);
  }
  return st;
}
async function guildRelease(gid, st) {
  if (st.mode === 'api') await S.admin('POST', '/api/guild/unload', { id: gid }).catch(() => {});
}

const nameOk = (n) => /^[A-Za-z]{3,12}$/.test(n);
const titleOk = (t) => typeof t === 'string' && t.trim().length >= 1 && t.trim().length <= 12;

module.exports = function staffRoutes(app, audit) {
  // ---------------------------------------------------------------- GM levels
  app.get('/api/gm', wrap(async (req, res) => {
    let commands = BUNDLED_COMMANDS;
    let source = 'bundled';
    try { commands = await S.admin('GET', '/api/commands'); source = 'live'; } catch { /* server offline */ }
    const st = await liveState();
    const online = new Map(st.players.map((p) => [p.id, p]));
    const staff = await S.q(`SELECT c.id, c.name, c.level, c.job, c.gm, c.world, a.name account, a.lastlogin
      FROM characters c JOIN accounts a ON a.id = c.accountid WHERE c.gm > 0 ORDER BY c.gm DESC, c.name`);
    staff.forEach((s) => { s.jobName = JOBS[s.job] ?? s.job; s.online = online.has(s.id); });
    res.json({
      levels: GM_LEVELS.map((l) => ({ ...l, commands: commands.find((c) => c.level === l.level)?.commands ?? [] })),
      source,
      staff,
    });
  }));

  app.post('/api/characters/:id/gm', wrap(async (req, res) => {
    const id = +req.params.id;
    const level = Math.round(+req.body.level);
    if (!(level >= 0 && level <= 6)) throw bad('GM level must be between 0 and 6.');
    const [c] = await S.q('SELECT id, name, gm FROM characters WHERE id = ?', [id]);
    if (!c) throw bad('Character not found.');
    const st = await liveState();
    const isOnline = st.players.some((p) => p.id === id);
    let live = false;
    if (isOnline) {
      await S.admin('POST', '/api/gmlevel', { name: c.name, level }); // throws with a clear message if it fails
      live = true;
    } else if (st.mode === 'blind') {
      throw bad("The game server is running but its admin API isn't reachable, so the dashboard can't tell whether this character is online. Try again once it connects.");
    }
    await S.q('UPDATE characters SET gm = ? WHERE id = ?', [level, id]);
    audit(req, 'character.gm', { id, name: c.name, from: c.gm, to: level });
    res.json({ ok: true, live, name: c.name });
  }));

  // ---------------------------------------------------------------- guilds
  app.get('/api/guilds/:id', wrap(async (req, res) => {
    const id = +req.params.id;
    const [g] = await S.q(`SELECT guildid id, name, leader, GP gp, capacity, notice, allianceId,
      rank1title, rank2title, rank3title, rank4title, rank5title, logo, logoColor, logoBG, logoBGColor FROM guilds WHERE guildid = ?`, [id]);
    if (!g) { const e = new Error('Guild not found.'); e.status = 404; throw e; }
    const members = await S.q('SELECT id, name, level, job, world, guildrank, allianceRank FROM characters WHERE guildid = ? ORDER BY guildrank, level DESC', [id]);
    const st = await liveState();
    const online = new Set(st.players.map((p) => p.id));
    members.forEach((m) => { m.jobName = JOBS[m.job] ?? m.job; m.class = jobClass(m.job); m.online = online.has(m.id); });
    g.titles = [g.rank1title, g.rank2title, g.rank3title, g.rank4title, g.rank5title];
    res.json({ guild: g, members, serverMode: st.mode, editable: st.mode !== 'blind' && !members.some((m) => m.online) });
  }));

  app.post('/api/guilds', wrap(async (req, res) => {
    const name = String(req.body.name ?? '').trim();
    const leaderId = +req.body.leaderId;
    const memberIds = [...new Set((req.body.memberIds || []).map(Number))].filter((x) => x && x !== leaderId);
    const capacity = Math.round(+req.body.capacity || 10);
    const gp = Math.max(0, Math.round(+req.body.gp || 0));
    const notice = String(req.body.notice ?? '').slice(0, 100);
    if (!nameOk(name)) throw bad('Guild names are 3 to 12 letters, no spaces, digits or symbols (the game client rejects anything else).');
    if (!(capacity >= 1 && capacity <= 200)) throw bad('Capacity must be between 1 and 200.');
    if (memberIds.length + 1 > capacity) throw bad(`That's ${memberIds.length + 1} members but the capacity is ${capacity}.`);
    if ((await S.q('SELECT 1 FROM guilds WHERE LOWER(name) = LOWER(?)', [name])).length) throw bad(`A guild called ${name} already exists.`);
    const ids = [leaderId, ...memberIds];
    const chars = await S.q(`SELECT id, name, world, guildid FROM characters WHERE id IN (${ids.map(() => '?').join(',')})`, ids);
    if (chars.length !== ids.length) throw bad('One of the chosen characters no longer exists.');
    const leader = chars.find((c) => c.id === leaderId);
    const inGuild = chars.filter((c) => c.guildid);
    if (inGuild.length) throw bad(`${inGuild.map((c) => c.name).join(', ')} ${inGuild.length === 1 ? 'is' : 'are'} already in a guild. Remove them from it first.`);
    const otherWorld = chars.filter((c) => c.world !== leader.world);
    if (otherWorld.length) throw bad(`${otherWorld.map((c) => c.name).join(', ')} ${otherWorld.length === 1 ? 'is' : 'are'} in a different world from the leader.`);
    await guildPreflight(0, ids);

    const conn = await S.pool.getConnection();
    let gid;
    try {
      await conn.beginTransaction();
      const [r] = await conn.query('INSERT INTO guilds (leader, name, GP, capacity, notice, signature) VALUES (?, ?, ?, ?, ?, ?)', [leaderId, name, gp, capacity, notice || null, Math.floor(Date.now() / 1000)]);
      gid = r.insertId;
      await conn.query('UPDATE characters SET guildid = ?, guildrank = 1, allianceRank = 5 WHERE id = ?', [gid, leaderId]);
      if (memberIds.length) await conn.query(`UPDATE characters SET guildid = ?, guildrank = 5, allianceRank = 5 WHERE id IN (${memberIds.map(() => '?').join(',')})`, [gid, ...memberIds]);
      await conn.commit();
    } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
    audit(req, 'guild.create', { id: gid, name, leader: leader.name, members: memberIds.length });
    res.json({ ok: true, id: gid });
  }));

  app.post('/api/guilds/:id/edit', wrap(async (req, res) => {
    const id = +req.params.id;
    const [g] = await S.q('SELECT guildid, name, capacity FROM guilds WHERE guildid = ?', [id]);
    if (!g) throw bad('Guild not found.');
    const set = {};
    if (req.body.name !== undefined && req.body.name !== g.name) {
      const name = String(req.body.name).trim();
      if (!nameOk(name)) throw bad('Guild names are 3 to 12 letters, no spaces, digits or symbols.');
      if ((await S.q('SELECT 1 FROM guilds WHERE LOWER(name) = LOWER(?) AND guildid <> ?', [name, id])).length) throw bad(`A guild called ${name} already exists.`);
      set.name = name;
    }
    if (req.body.notice !== undefined) set.notice = String(req.body.notice).slice(0, 100) || null;
    if (req.body.gp !== undefined && req.body.gp !== '') { const v = Math.round(+req.body.gp); if (!(v >= 0 && v <= 2_000_000_000)) throw bad('GP is out of range.'); set.GP = v; }
    if (req.body.capacity !== undefined && req.body.capacity !== '') {
      const v = Math.round(+req.body.capacity);
      const [{ n }] = await S.q('SELECT COUNT(*) n FROM characters WHERE guildid = ?', [id]);
      if (!(v >= 1 && v <= 200)) throw bad('Capacity must be between 1 and 200.');
      if (v < n) throw bad(`The guild has ${n} members, so capacity can't go below that.`);
      set.capacity = v;
    }
    if (Array.isArray(req.body.titles)) {
      if (req.body.titles.length !== 5 || !req.body.titles.every(titleOk)) throw bad('Each of the 5 rank titles needs 1 to 12 characters.');
      req.body.titles.forEach((t, i) => { set[`rank${i + 1}title`] = t.trim(); });
    }
    if (!Object.keys(set).length) throw bad('Nothing to change.');
    const st = await guildPreflight(id);
    await S.q(`UPDATE guilds SET ${Object.keys(set).map((k) => `${k} = ?`).join(', ')} WHERE guildid = ?`, [...Object.values(set), id]);
    await guildRelease(id, st);
    audit(req, 'guild.edit', { id, keys: Object.keys(set) });
    res.json({ ok: true });
  }));

  app.post('/api/guilds/:id/members', wrap(async (req, res) => {
    const id = +req.params.id;
    const cid = +req.body.charId;
    const [g] = await S.q('SELECT guildid, name, leader, capacity, allianceId FROM guilds WHERE guildid = ?', [id]);
    if (!g) throw bad('Guild not found.');
    const [c] = await S.q('SELECT id, name, world, guildid FROM characters WHERE id = ?', [cid]);
    if (!c) throw bad('Character not found.');
    if (c.guildid) throw bad(`${c.name} is already in a guild.`);
    const [l] = await S.q('SELECT world FROM characters WHERE id = ?', [g.leader]);
    if (l && l.world !== c.world) throw bad(`${c.name} is in a different world from this guild.`);
    const [{ n }] = await S.q('SELECT COUNT(*) n FROM characters WHERE guildid = ?', [id]);
    if (n >= g.capacity) throw bad(`The guild is full (${n}/${g.capacity}). Raise its capacity first.`);
    const st = await guildPreflight(id, [cid]);
    await S.q('UPDATE characters SET guildid = ?, guildrank = 5, allianceRank = 5 WHERE id = ?', [id, cid]);
    await guildRelease(id, st);
    audit(req, 'guild.add-member', { id, guild: g.name, member: c.name });
    res.json({ ok: true });
  }));

  app.post('/api/guilds/:id/members/:cid/rank', wrap(async (req, res) => {
    const id = +req.params.id, cid = +req.params.cid, rank = Math.round(+req.body.rank);
    if (!(rank >= 2 && rank <= 5)) throw bad('Rank must be 2 to 5. Use "Make leader" for rank 1.');
    const [g] = await S.q('SELECT leader FROM guilds WHERE guildid = ?', [id]);
    if (!g) throw bad('Guild not found.');
    if (g.leader === cid) throw bad('That is the guild leader. Make someone else leader first.');
    const st = await guildPreflight(id);
    const r = await S.q('UPDATE characters SET guildrank = ? WHERE id = ? AND guildid = ?', [rank, cid, id]);
    if (!r.affectedRows) throw bad('That character is not in this guild.');
    await guildRelease(id, st);
    audit(req, 'guild.rank', { id, member: cid, rank });
    res.json({ ok: true });
  }));

  app.post('/api/guilds/:id/leader', wrap(async (req, res) => {
    const id = +req.params.id, cid = +req.body.charId;
    const [g] = await S.q('SELECT leader, allianceId FROM guilds WHERE guildid = ?', [id]);
    if (!g) throw bad('Guild not found.');
    if (g.allianceId) throw bad('This guild is in an alliance, where the guild leader also has an alliance role. Change the leader in game instead.');
    const [c] = await S.q('SELECT name FROM characters WHERE id = ? AND guildid = ?', [cid, id]);
    if (!c) throw bad('That character is not in this guild.');
    const st = await guildPreflight(id);
    await S.q('UPDATE characters SET guildrank = 2 WHERE id = ? AND guildid = ?', [g.leader, id]);
    await S.q('UPDATE characters SET guildrank = 1 WHERE id = ?', [cid]);
    await S.q('UPDATE guilds SET leader = ? WHERE guildid = ?', [cid, id]);
    await guildRelease(id, st);
    audit(req, 'guild.leader', { id, leader: c.name });
    res.json({ ok: true });
  }));

  app.delete('/api/guilds/:id/members/:cid', wrap(async (req, res) => {
    const id = +req.params.id, cid = +req.params.cid;
    const [g] = await S.q('SELECT leader FROM guilds WHERE guildid = ?', [id]);
    if (!g) throw bad('Guild not found.');
    if (g.leader === cid) throw bad('The leader can\'t be removed. Make someone else leader, or disband the guild.');
    const st = await guildPreflight(id);
    const r = await S.q('UPDATE characters SET guildid = 0, guildrank = 5, allianceRank = 5 WHERE id = ? AND guildid = ?', [cid, id]);
    if (!r.affectedRows) throw bad('That character is not in this guild.');
    await guildRelease(id, st);
    audit(req, 'guild.remove-member', { id, member: cid });
    res.json({ ok: true });
  }));

  app.delete('/api/guilds/:id', wrap(async (req, res) => {
    const id = +req.params.id;
    const [g] = await S.q('SELECT name, allianceId FROM guilds WHERE guildid = ?', [id]);
    if (!g) throw bad('Guild not found.');
    if (g.allianceId) throw bad('This guild is in an alliance. Have it leave the alliance in game before disbanding.');
    const st = await guildPreflight(id);
    const conn = await S.pool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.query('UPDATE characters SET guildid = 0, guildrank = 5, allianceRank = 5 WHERE guildid = ?', [id]);
      await conn.query('DELETE r FROM bbs_replies r JOIN bbs_threads t ON t.threadid = r.threadid WHERE t.guildid = ?', [id]).catch(() => {});
      await conn.query('DELETE FROM bbs_threads WHERE guildid = ?', [id]).catch(() => {});
      await conn.query('DELETE FROM guilds WHERE guildid = ?', [id]);
      await conn.commit();
    } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
    await guildRelease(id, st);
    audit(req, 'guild.disband', { id, name: g.name });
    res.json({ ok: true });
  }));
};
