'use strict';
// Playerbots: settings, plan generation from the game index, and pushing the plan to the game server.

const fs = require('fs');
const path = require('path');
const cfg = require('./config');
const S = require('./services');
const search = require('./search');
const conf = require('./configfile');
const market = require('./market');

const FILE = path.join(cfg.dataDir, 'bots.json');

// Towns bots hang out in, with the level range of players you'd usually see there.
const TOWNS = [
  [100000000, 'Henesys', 1, 60, 10], [101000000, 'Ellinia', 1, 60, 6], [102000000, 'Perion', 1, 60, 6], [103000000, 'Kerning City', 1, 60, 6],
  [104000000, 'Lith Harbor', 1, 40, 5], [105040300, 'Sleepywood', 20, 80, 4], [120000000, 'Nautilus Harbor', 10, 70, 4],
  [200000000, 'Orbis', 30, 90, 6], [211000000, 'El Nath', 35, 120, 6], [220000000, 'Ludibrium', 30, 100, 7], [221000000, 'Omega Sector', 50, 90, 3],
  [222000000, 'Korean Folk Town', 30, 80, 3], [230000000, 'Aquarium', 45, 110, 4], [240000000, 'Leafre', 80, 200, 6], [250000000, 'Mu Lung', 50, 120, 4],
  [251000000, 'Herb Town', 50, 120, 3], [260000000, 'Ariant', 40, 90, 3], [261000000, 'Magatia', 60, 120, 3], [270000000, 'Temple of Time', 100, 200, 3],
  [910000000, 'Free Market', 10, 200, 12], [680000000, 'Amoria', 20, 80, 3], [600000000, 'New Leaf City', 30, 100, 4], [800000000, 'Mushroom Shrine', 20, 70, 3],
  [801000000, 'Showa Town', 30, 90, 3], [540000000, 'Singapore', 30, 100, 3], [1000000, 'Amherst', 1, 10, 3],
];
const REGIONS_DEFAULT = ['maple', 'victoria', 'ossyria', 'elin', 'weddingGL', 'MasteriaGL', 'jp', 'singapore'];
const SKIP_STREETS = /Premium Road|Party Quest|Construction Site|Mu Lung Dojo|Event|Hidden Street : .*(Room|Quest)/i;

const DEFAULT_CHAT = {
  town: [
    'anyone selling pots?', 'lf party kpq', 'lol', 'gm pls', 'omg lag', 'selling ilbis 3m', 'buying wbs',
    'how do i get to sleepywood', 'where do i 2nd job', 'brb food', '^_^', 'nice hat', 'its so crowded here', 'any1 wanna trade',
    'free mesos? jk', 'gg', 'whats the best training spot for lv 30', 'cc pls', 'does anyone have a magic rock',
    'zakum run anyone?', 'hi', 'hello!', 'xD', 'anyone going to kerning?', 'selling brown work gloves 4 att',
    'buying elixirs in bulk', 'b> clean bathrobe', 'who wants to do lpq', 'lf 2 more for kpq lv 21-30', 'henesys pq anyone?',
    'omg i just got scammed', 'never trust a trade over 10m', 'how do i get out of here', 'where is the free market',
    'where do i buy arrows', 'whats a good lvl 50 training spot', 'ludi pq takes forever', 'first day on this server',
    'these rates are nice', 'brb mom says dinner', 'back', 'afk', 'who here plays sin', 'warriors op',
    'mages are so squishy early on', 'bowman life', 'thief gang', 'pirates are the best class', 'lf guild!!',
    'recruiting for guild, lv 30+', 'my guild needs members', 'anyone have spare mesos for a noob', 'can someone buff me pls',
    'hb pls', 'lf priest for hb', 'when is the next event', 'the bgm in this town is so good',
    'i could listen to this music all day', 'selling scrolls pm offers', 'buying 60% glove att', 'anyone selling zhelm?',
    'is zak hard?', 'lf zak expedition', 'horntail when', 'my pet is hungry', 'anyone have pet food', 'selling snail shells lol',
    'how much is a dex scroll', 'price check on ilbis', 'pc steelies', 'pc on a clean maple sword', 'hi everyone :D', 'yo',
    'sup', 'hey guys', 'good morning maplers', 'night all', 'lol nice outfit', 'where did you get that chair',
    'i want that chair so bad', 'gonna go train brb', 'need 2 more lvls for 2nd job', 'just got my 2nd job!!', 'finally lvl 30',
    '3rd job adv is so long', 'where do i get a dark crystal', 'how do you get to orbis', 'the ship to orbis takes forever',
    'crimson balrog scared me', 'my internet is so laggy', "dc'd again...", 'anyone want to duo', 'lf training partner lv 40s',
    'selling ores', 'buying power crystals', 'i love this game', 'nostalgia hitting hard', 'remember when this map was packed',
    'how do i put sp', 'what does luk do for warriors', 'dont add luk unless ur a thief', 'anyone know a good hp wash guide',
    'mw20 for sale?', 'monster book is so addicting', 'got 5 cards for blue snail', 'i miss maple island', 'boss runs later?',
    'any gm online?', 'gm can you do an event', 'ty', 'np', 'gg wp', 'nice', 'haha', ':)', 'T_T', 'zzz', 'kk', 'rofl',
    'wow so many people', 'ch 1 is always full', 'cc to ch 2, less lag', 'selling mushroom caps lmk',
  ],
  grind: [
    'ugh', 'almost lvl', 'nice drop', 'ks much', 'this map is good exp', 'pots running low', 'lag...', 'ding soon',
    'one more lvl', 'lol', 'so many mobs here', 'this spot is nice', 'anyone else training here?', 'pls dont ks', 'ks...',
    'stop ksing pls', 'sorry ks', 'whoops', 'out of mana', 'need mp pots', 'need hp pots', 'almost out of arrows',
    'inventory full again', 'my etc is full', 'so much loot', 'meso drop!', 'omg a scroll drop', 'got a card', 'no drops today',
    'drop rate sucks', 'this mob hits hard', 'ouch', 'lol almost died', 'died. exp loss T_T', '1 more kill', '50% to next lvl',
    'ding!', 'ding :D', 'grats', 'grats on lvl', 'ty', 'afk 5 min', 'brb pots', 'need to go sell', 'too many drops to pick up',
    'my hands hurt from spamming', 'need hb', 'anyone party here?', 'party exp is better', 'solo is slow', 'spawn is slow',
    'spawn rate is great here', 'wish this map had more platforms', 'ladders...', 'this map is a maze', 'got lost lol',
    'hp is low', 'mp is low', 'where did all the mobs go', 'respawn pls', 'anyone seen the boss spawn?', 'skill missed lol',
    'miss miss miss', 'need more acc', 'need a better weapon', 'my weapon is so weak', 'lucky drop!',
    'first dex scroll drop ever', 'drops on drops', 'mesos everywhere', '1 hour of grinding', 'been here for 2 hours',
    'this is so relaxing', 'grind grind grind', 'exp is slow', 'exp is good here', 'should i go to a better map',
    'think im overleveled for this map', 'underleveled lol', 'watch out for the ones up top', 'the mobs keep knocking me back',
    'knockback is annoying', 'stuck on a ladder', 'can i train here?', 'mind if i train here?', 'sure go ahead',
    'this map is mine jk', 'need 4% more', 'almost 2nd job', 'almost 3rd job', 'gonna quest after this',
    'quest drops are so rare', 'need 50 more of these for my quest', 'how many do you need?', 'taking a break soon',
    'back to grinding', 'ok back', 'lag spike', 'where is everyone', 'quiet map today', 'the music here is chill',
    'farming mesos', 'saving up for a new weapon', 'lol nice', 'xD', ':O', 'rip', 'phew', 'one more lvl then sleep',
    'my pots are almost gone',
  ],
};
const DEFAULT_BEHAVIOR = {
  fight: true, lootChance: 0.35, sitChance: 0.25, chatMinSec: 40, chatMaxSec: 180, respawnMinSec: 6, respawnMaxSec: 20,
  lifetimeMinMin: 20, lifetimeMaxMin: 90, spawnsPerCycle: 4,
};

// ---------------------------------------------------------------- candidates from the game index
function mapLevels(m) {
  const idx = search.idx();
  const mobs = m.mobs.map(([id, c]) => ({ mob: search.get('mobs', id), c })).filter((x) => x.mob);
  if (!mobs.length) return null;
  const levels = mobs.map((x) => x.mob.level);
  const spawns = mobs.reduce((a, x) => a + x.c, 0);
  return {
    min: Math.min(...levels), max: Math.max(...levels), spawns,
    avg: Math.round(mobs.reduce((a, x) => a + x.mob.level * x.c, 0) / spawns),
    boss: mobs.some((x) => x.mob.boss), idx,
  };
}

function grindCandidates(regions) {
  const idx = search.idx();
  if (!idx) return [];
  const ok = new Set(regions);
  const out = [];
  for (const m of idx.maps) {
    if (m.town || !m.mobs.length || !ok.has(m.region) || m.timeLimit) continue;
    if (SKIP_STREETS.test(`${m.street} : ${m.name}`)) continue;
    const L = mapLevels(m);
    if (!L || L.boss || L.max - L.min > 40 || L.spawns < 5 || L.avg >= 190) continue;
    const score = L.spawns * (m.street === 'Hidden Street' ? 0.4 : 1);
    out.push({ id: m.id, name: m.name, street: m.street, region: m.regionName, mobMin: L.min, mobMax: L.max, avg: L.avg, spawns: L.spawns, score });
  }
  return out;
}

/** The densest maps in each 10-level bracket, spread so every level range gets some. */
/** Why bot shops don't sell something, in a few words. */
function notSold(it, kind, m) {
  if (it.cash) return 'cash item';
  if (it.quest) return 'quest item';
  if (it.untradeable) return "can't be traded";
  if (it.oneOfAKind) return 'one of a kind';
  if (it.timeLimited || it.expireOnLogout) return 'expires';
  const kindOf = kind === 'equips' ? 'equipment'
    : it.category === 'Equip Scroll' ? 'scrolls'
      : ['Potion', 'Arrow', 'Throwing Star', 'Bullet'].includes(it.category) ? 'potions' : 'etc';
  if (!m.stock?.[kindOf]) return 'that stock is switched off';
  return 'not in any shop theme';
}

function autoPickGrind(regions, total) {
  const brackets = {};
  for (const c of grindCandidates(regions)) (brackets[Math.min(19, Math.floor((c.avg - 1) / 10))] ??= []).push(c);
  const keys = Object.keys(brackets).map(Number).sort((a, b) => a - b);
  if (!keys.length) return {};
  const per = Math.max(1, Math.ceil(total / keys.length));
  const picked = {};
  for (const k of keys) {
    for (const c of brackets[k].sort((a, b) => b.score - a.score).slice(0, per)) {
      picked[c.id] = { on: true, count: c.spawns >= 40 ? 3 : 2, min: Math.max(1, c.mobMin - 3), max: Math.min(200, c.mobMax + 5) };
    }
  }
  return picked;
}

function defaults() {
  const towns = {};
  for (const [id, , min, max, count] of TOWNS) towns[id] = { on: true, count, min, max };
  return {
    enabled: false, version: 0, regions: REGIONS_DEFAULT, huntingMaps: 60,
    channels: { 1: 1, 2: 0.3, 3: 0 },
    towns, grind: search.ready() ? autoPickGrind(REGIONS_DEFAULT, 60) : {},
    chat: DEFAULT_CHAT, behavior: DEFAULT_BEHAVIOR,
    market: market.marketDefaults(),
  };
}

function load() {
  try {
    const s = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    const md = market.marketDefaults();
    return {
      ...defaults(), ...s,
      behavior: { ...DEFAULT_BEHAVIOR, ...(s.behavior || {}) },
      market: { ...md, ...(s.market || {}), stock: { ...md.stock, ...(s.market?.stock || {}) } },
    };
  } catch {
    return defaults();
  }
}
function save(s) {
  fs.mkdirSync(cfg.dataDir, { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(s, null, 1));
}

// ---------------------------------------------------------------- the plan sent to the server
const SLOT_BY_TYPE = { Cap: 'cap', Coat: 'top', Longcoat: 'overall', Pants: 'pants', Shoes: 'shoes', Glove: 'glove', Cape: 'cape', Shield: 'shield' };
const CLASS_BITS = { Beginner: 1, Warrior: 2, Magician: 4, Bowman: 8, Thief: 16, Pirate: 32 };

function gearPool() {
  const idx = search.idx();
  const out = [];
  for (const e of idx.equips) {
    if (e.cash || e.quest || e.timeLimited || e.expireOnLogout || e.reqLevel > 200 || !e.name) continue;
    const slot = e.cat === 'Weapon' ? 'weapon' : SLOT_BY_TYPE[e.cat];
    if (!slot) continue;
    const wt = Math.floor(e.id / 10000);
    if (slot === 'weapon' && (wt < 130 || wt > 149 || wt === 134 || wt === 135 || wt === 136 || wt === 139)) continue;
    const cls = e.reqJob === 0 ? 63 : e.classes.reduce((a, c) => a | (CLASS_BITS[c] || 0), 0);
    out.push({ id: e.id, slot, lv: e.reqLevel, cls, wt: slot === 'weapon' ? wt : 0 });
  }
  return out;
}

function looks() {
  const idx = search.idx();
  const hair = { m: [], f: [] };
  const face = { m: [], f: [] };
  for (const c of idx.cosmetics) {
    const g = Math.floor(c.id / 1000);
    if (c.cat === 'Hair' && g === 30) hair.m.push(c.id);
    else if (c.cat === 'Hair' && g === 31) hair.f.push(c.id);
    else if (c.cat === 'Face' && g === 20) face.m.push(c.id);
    else if (c.cat === 'Face' && g === 21) face.f.push(c.id);
  }
  const chairs = idx.items.filter((i) => i.category === 'Chair' && !i.cash).map((i) => i.id).slice(0, 60);
  return { hair, face, chairs };
}

function buildPlan(s) {
  const maps = [];
  for (const [id, t] of Object.entries(s.towns)) if (t.on && t.count > 0) maps.push({ id: +id, kind: 'town', count: t.count, min: t.min, max: t.max });
  for (const [id, g] of Object.entries(s.grind)) if (g.on && g.count > 0) maps.push({ id: +id, kind: 'grind', count: g.count, min: g.min, max: g.max });
  const { hair, face, chairs } = looks();
  return {
    version: s.version, enabled: s.enabled, channels: s.channels, maps,
    equips: gearPool(), hair, face, chairs,
    chat: s.chat, behavior: s.behavior,
    market: market.buildMarket(search.idx(), s.market, search.idx().builtAt || 0),
  };
}

async function push(s) {
  const plan = buildPlan(s);
  return S.adminJson('/api/bots/config', plan);
}

function summary(s) {
  const per = {};
  const towns = Object.values(s.towns).filter((t) => t.on);
  const grind = Object.values(s.grind).filter((g) => g.on);
  for (const [ch, d] of Object.entries(s.channels)) {
    per[ch] = [...towns, ...grind].reduce((a, m) => a + Math.round(m.count * d), 0);
  }
  const m = s.market || market.marketDefaults();
  const rooms = Math.max(0, (m.roomTo || 0) - (m.roomFrom || 0) + 1);
  const shops = {};
  for (const [ch, d] of Object.entries(s.channels)) shops[ch] = m.enabled ? rooms * Math.round(m.shopsPerRoom * Math.min(1, d)) : 0;
  return { towns: towns.length, grindMaps: grind.length, perChannel: per, shopsPerChannel: shops };
}

// keep the server in sync: after a game-server restart its bot plan is empty, so push ours again
let lastPushError = '';
async function syncLoop() {
  const s = load();
  if (!s.enabled || !search.ready()) return;
  try {
    const st = await S.admin('GET', '/api/bots');
    if (st.version !== s.version || !st.enabled) { await push(s); lastPushError = ''; }
  } catch (e) { lastPushError = e.message; }
}
setInterval(() => syncLoop().catch(() => {}), 30_000);

module.exports = function botRoutes(app, audit) {
  app.get('/api/bots', async (req, res, next) => {
    try {
      const s = load();
      let live = null;
      try { live = await S.admin('GET', '/api/bots'); } catch (e) { live = { error: e.message }; }
      let channelCount = 3;
      try { channelCount = Math.max(1, ...conf.getWorlds().map((w) => w.channels || 0)); } catch { /* config unreadable */ }
      res.json({ settings: s, summary: summary(s), live, lastPushError, channelCount });
    } catch (e) { next(e); }
  });

  app.get('/api/bots/maps', (req, res) => {
    const s = load();
    const regions = req.query.regions ? String(req.query.regions).split(',') : s.regions;
    const rows = grindCandidates(regions).map((c) => ({ ...c, setting: s.grind[c.id] || null }));
    const towns = TOWNS.map(([id, label]) => ({ id, label, ...search.mapRef(id), setting: s.towns[id] || null }));
    res.json({ grind: rows, towns, regions: (search.facets()?.regions || []) });
  });

  // save settings (and push them live if bots are on)
  // Free Market item rules: find items (by name or id) and show what bot shops would charge for them
  let cat = { key: '', map: new Map() };
  const catalogFor = (m) => {
    const idx = search.idx();
    const key = `${m.prices}|${JSON.stringify(m.stock)}|${idx.builtAt || 0}`;
    if (cat.key !== key) cat = { key, map: market.catalog(idx, m) };
    return cat.map;
  };
  app.get('/api/bots/market/items', (req, res) => {
    const idx = search.idx();
    const s = load();
    // the page may be showing a price level it hasn't saved yet
    const m = market.PRICE_LEVELS[req.query.prices] ? { ...s.market, prices: req.query.prices } : s.market;
    const pool = catalogFor(m);
    const excluded = new Set(m.exclude || []);
    const row = (it, kind) => {
      const c = pool.get(it.id);
      return {
        id: it.id, name: it.name, kind, level: it.reqLevel || 0,
        sold: !!c, price: c ? c.price : null, unit: c ? c.unit : (it.category === 'Throwing Star' || it.category === 'Bullet' ? 'per set' : 'each'),
        excluded: excluded.has(it.id), override: m.priceOverrides?.[it.id] ?? null,
        why: c ? null : notSold(it, kind, m),
      };
    };
    const all = [...idx.equips.map((e) => [e, 'equips']), ...idx.items.map((i) => [i, 'items'])];
    if (req.query.ids !== undefined) {
      const want = new Set(String(req.query.ids).split(',').map(Number).filter(Boolean));
      return res.json({ rows: all.filter(([it]) => want.has(it.id)).map(([it, k]) => row(it, k)) });
    }
    const q = String(req.query.q || '').trim().toLowerCase();
    if (q.length < 2) return res.json({ rows: [] });
    const asId = /^\d+$/.test(q) ? +q : null;
    const hits = all.filter(([it]) => (asId ? String(it.id).startsWith(q) : (it.name || '').toLowerCase().includes(q)));
    hits.sort(([a], [b]) => (pool.has(b.id) - pool.has(a.id)) || (a.name || '').localeCompare(b.name || ''));
    res.json({ rows: hits.slice(0, 30).map(([it, k]) => row(it, k)), total: hits.length });
  });

  app.put('/api/bots/settings', async (req, res, next) => {
    try {
      const cur = load();
      const b = req.body || {};
      const s = { ...cur };
      if (b.channels) s.channels = Object.fromEntries(Object.entries(b.channels).map(([k, v]) => [String(+k), Math.max(0, Math.min(5, +v || 0))]).filter(([k]) => +k > 0));
      if (b.towns) s.towns = sanitizeMaps(b.towns);
      if (b.grind) s.grind = sanitizeMaps(b.grind);
      if (b.chat) s.chat = { town: lines(b.chat.town, cur.chat.town), grind: lines(b.chat.grind, cur.chat.grind) };
      if (b.behavior) s.behavior = { ...cur.behavior, ...pickNumbers(b.behavior) };
      if (b.market) s.market = market.sanitizeMarket(b.market, cur.market);
      if (Array.isArray(b.regions)) s.regions = b.regions.map(String);
      if (b.huntingMaps !== undefined) s.huntingMaps = Math.max(0, Math.min(400, Math.round(+b.huntingMaps || 0)));
      s.version = Date.now();
      save(s);
      audit(req, 'bots.settings');
      let pushed = false;
      if (s.enabled) { await push(s); pushed = true; }
      res.json({ ok: true, pushed, summary: summary(s) });
    } catch (e) { next(e); }
  });

  app.post('/api/bots/autopick', (req, res) => {
    const s = load();
    const n = Math.max(0, Math.min(400, Math.round(+req.body.count || s.huntingMaps || 60)));
    const regions = Array.isArray(req.body.regions) ? req.body.regions : s.regions;
    res.json({ grind: autoPickGrind(regions, n) });
  });

  app.post('/api/bots/start', async (req, res, next) => {
    try {
      const s = load();
      s.enabled = true;
      s.version = Date.now();
      save(s);
      const live = await push(s);
      audit(req, 'bots.start', summary(s).perChannel);
      res.json({ ok: true, live });
    } catch (e) { next(e); }
  });

  app.post('/api/bots/stop', async (req, res, next) => {
    try {
      const s = load();
      s.enabled = false;
      s.version = Date.now();
      save(s);
      await S.admin('POST', '/api/bots/stop', {}).catch((e) => { if (!/not reachable/.test(e.message)) throw e; });
      audit(req, 'bots.stop');
      res.json({ ok: true });
    } catch (e) { next(e); }
  });

  app.post('/api/bots/respawn', async (req, res, next) => {
    try {
      await S.admin('POST', '/api/bots/respawn', {});
      audit(req, 'bots.respawn');
      res.json({ ok: true });
    } catch (e) { next(e); }
  });

  app.post('/api/bots/reset', (req, res) => {
    const s = { ...defaults(), enabled: load().enabled, version: Date.now() };
    save(s);
    audit(req, 'bots.reset');
    res.json({ ok: true });
  });
};

function sanitizeMaps(m) {
  const out = {};
  for (const [id, v] of Object.entries(m || {})) {
    if (!search.get('maps', +id)) continue;
    const min = Math.max(1, Math.min(200, Math.round(+v.min || 1)));
    out[+id] = { on: !!v.on, count: Math.max(0, Math.min(60, Math.round(+v.count || 0))), min, max: Math.max(min, Math.min(200, Math.round(+v.max || min))) };
  }
  return out;
}
function lines(v, def) {
  if (!Array.isArray(v)) return def;
  return v.map((x) => String(x).trim().slice(0, 70)).filter(Boolean).slice(0, 200);
}
function pickNumbers(b) {
  const out = {};
  for (const k of Object.keys(DEFAULT_BEHAVIOR)) {
    if (b[k] === undefined) continue;
    out[k] = typeof DEFAULT_BEHAVIOR[k] === 'boolean' ? !!b[k] : Number(b[k]);
    if (typeof out[k] === 'number' && Number.isNaN(out[k])) delete out[k];
  }
  return out;
}

module.exports.buildPlan = buildPlan;
module.exports.autoPickGrind = autoPickGrind;
module.exports.defaults = defaults;
