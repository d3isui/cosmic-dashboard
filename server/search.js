'use strict';
// In-memory search over the WZ index.

const fs = require('fs');
const path = require('path');
const { Worker } = require('worker_threads');
const cfg = require('./config');
const { JOBS, CLASSES, jobClass, jobBranch, REGIONS } = require('./gamedata');

const INDEX_FILE = path.join(cfg.dataDir, 'index.json');

let idx = null;
let byId = {};
let building = null;
let lastError = null;

function norm(s) { return String(s ?? '').toLowerCase(); }

function load(data) {
  idx = data;
  byId = {};
  for (const t of ['mobs', 'equips', 'items', 'npcs', 'maps', 'skills', 'quests', 'cosmetics']) {
    const m = new Map();
    for (const e of idx[t] ?? []) { e._n = norm(e.name); m.set(e.id, e); }
    byId[t] = m;
  }
  // skill class/branch, map region label
  for (const s of idx.skills) { s.class = jobClass(s.job); s.branch = jobBranch(s.job); }
  for (const m of idx.maps) { m.regionName = REGIONS[m.region] ?? m.region; m._n = norm(`${m.street} ${m.name}`); }
  // reverse lookups
  idx.questRefs = { items: new Map(), npcs: new Map(), mobs: new Map() };
  const add = (map, k, v) => { if (!k) return; if (!map.has(k)) map.set(k, []); map.get(k).push(v); };
  for (const qq of idx.quests) {
    for (const r of qq.rewards) add(idx.questRefs.items, r.id, { quest: qq.id, role: 'reward', count: r.count });
    for (const r of qq.startGives) add(idx.questRefs.items, r.id, { quest: qq.id, role: 'given', count: r.count });
    for (const r of qq.needItems) add(idx.questRefs.items, r.id, { quest: qq.id, role: 'required', count: r.count });
    for (const r of qq.needMobs) add(idx.questRefs.mobs, r.id, { quest: qq.id, count: r.count });
    add(idx.questRefs.npcs, qq.startNpc, { quest: qq.id, role: 'start' });
    if (qq.endNpc !== qq.startNpc) add(idx.questRefs.npcs, qq.endNpc, { quest: qq.id, role: 'end' });
  }
  lastError = null;
}

function ready() { return !!idx; }
function info() {
  if (!idx) return { ready: false, building: !!building, error: lastError };
  const counts = {};
  for (const t of ['mobs', 'equips', 'items', 'npcs', 'maps', 'skills', 'quests', 'cosmetics']) counts[t] = idx[t].length;
  return { ready: true, building: !!building, builtAt: idx.builtAt, buildMs: idx.buildMs, counts, error: lastError };
}

function rebuild() {
  if (building) return building;
  building = new Promise((resolve, reject) => {
    const w = new Worker(path.join(__dirname, 'indexer-worker.js'), { workerData: { wz: cfg.paths.wz, scripts: cfg.paths.scripts, out: INDEX_FILE } });
    w.once('message', (m) => {
      if (m.error) { lastError = m.error; reject(new Error(m.error)); return; }
      try { load(JSON.parse(fs.readFileSync(INDEX_FILE, 'utf8'))); resolve(info()); } catch (e) { lastError = e.message; reject(e); }
    });
    w.once('error', (e) => { lastError = e.message; reject(e); });
  }).finally(() => { building = null; });
  return building;
}

function init() {
  fs.mkdirSync(cfg.dataDir, { recursive: true });
  if (fs.existsSync(INDEX_FILE)) {
    try {
      load(JSON.parse(fs.readFileSync(INDEX_FILE, 'utf8')));
      console.log('[search] loaded index from', INDEX_FILE);
      return;
    } catch (e) { console.warn('[search] cached index unreadable, rebuilding', e.message); }
  }
  if (fs.existsSync(cfg.paths.wz)) rebuild().catch((e) => console.error('[search] index build failed', e));
  else lastError = `WZ folder not found at ${cfg.paths.wz}`;
}

// ------------------------------------------------------------------ name helpers
function itemName(id) {
  const e = byId.equips?.get(id) ?? byId.items?.get(id) ?? byId.cosmetics?.get(id);
  return e ? e.name : null;
}
function itemRef(id) {
  const eq = byId.equips?.get(id);
  if (eq) return { kind: 'equips', id, name: eq.name, reqLevel: eq.reqLevel, type: eq.type };
  const it = byId.items?.get(id);
  if (it) return { kind: 'items', id, name: it.name, category: it.category, inv: it.inv };
  return { kind: null, id, name: `Unknown item ${id}` };
}
const mobRef = (id) => { const m = byId.mobs?.get(id); return m ? { kind: 'mobs', id, name: m.name, level: m.level, boss: m.boss } : { kind: null, id, name: `Unknown monster ${id}` }; };
const npcRef = (id) => { const m = byId.npcs?.get(id); return m ? { kind: 'npcs', id, name: m.name, func: m.func } : { kind: null, id, name: id ? `NPC ${id}` : '' }; };
const mapRef = (id) => { const m = byId.maps?.get(id); return m ? { kind: 'maps', id, name: m.name, street: m.street, region: m.regionName } : { kind: null, id, name: `Map ${id}` }; };
const questRef = (id) => { const m = byId.quests?.get(id); return m ? { kind: 'quests', id, name: m.name } : { kind: null, id, name: `Quest ${id}` }; };
const get = (type, id) => byId[type]?.get(id) ?? null;

// ------------------------------------------------------------------ query
const num = (v) => (v === undefined || v === '' || v === null ? null : Number(v));
const yn = (v) => (v === 'yes' ? true : v === 'no' ? false : null);

function matchText(e, terms, idq) {
  if (idq !== null && e.id === idq) return true;
  if (!terms.length) return true;
  const hay = e._n;
  return terms.every((t) => hay.includes(t));
}

const FILTERS = {
  mobs(e, f) {
    const lv = e.level;
    if (num(f.minLevel) !== null && lv < num(f.minLevel)) return false;
    if (num(f.maxLevel) !== null && lv > num(f.maxLevel)) return false;
    if (yn(f.boss) !== null && e.boss !== yn(f.boss)) return false;
    if (yn(f.undead) !== null && e.undead !== yn(f.undead)) return false;
    if (yn(f.aggressive) !== null && e.aggressive !== yn(f.aggressive)) return false;
    if (yn(f.spawns) !== null && (e.maps.length > 0) !== yn(f.spawns)) return false;
    if (f.weak && e.elem[f.weak] !== 3) return false;
    if (f.immune && !(e.elem[f.immune] === 1 || e.elem[f.immune] === 2)) return false;
    if (f.region) {
      if (!e.maps.some((m) => byId.maps.get(m)?.region === f.region)) return false;
    }
    return true;
  },
  equips(e, f) {
    if (num(f.minLevel) !== null && e.reqLevel < num(f.minLevel)) return false;
    if (num(f.maxLevel) !== null && e.reqLevel > num(f.maxLevel)) return false;
    if (f.class) {
      if (f.class === 'Beginner') { if (e.reqJob !== 0 && e.reqJob >= 0) return false; }
      else if (!e.classes.includes(f.class) || (f.strictClass === 'yes' && e.reqJob === 0)) return false;
    }
    if (f.type && e.type !== f.type) return false;
    if (yn(f.cash) !== null && e.cash !== yn(f.cash)) return false;
    if (f.stat && !e.stats[f.stat]) return false;
    if (num(f.minSlots) !== null && e.slots < num(f.minSlots)) return false;
    if (yn(f.tradeable) !== null && e.untradeable === yn(f.tradeable)) return false;
    return true;
  },
  items(e, f) {
    if (f.inv && e.inv !== f.inv) return false;
    if (f.category && e.category !== f.category) return false;
    if (yn(f.cash) !== null && e.cash !== yn(f.cash)) return false;
    if (yn(f.quest) !== null && e.quest !== yn(f.quest)) return false;
    if (yn(f.tradeable) !== null && e.untradeable === yn(f.tradeable)) return false;
    if (f.scrollStat && !(e.scroll && e.scroll[f.scrollStat])) return false;
    if (num(f.minSuccess) !== null && !(e.scroll && e.scroll.success >= num(f.minSuccess))) return false;
    return true;
  },
  npcs(e, f) {
    if (yn(f.scripted) !== null && !!e.hasScript !== yn(f.scripted)) return false;
    if (yn(f.placed) !== null && (e.maps.length > 0) !== yn(f.placed)) return false;
    if (f.region && !e.maps.some((m) => byId.maps.get(m)?.region === f.region)) return false;
    return true;
  },
  maps(e, f) {
    if (f.region && e.region !== f.region) return false;
    if (yn(f.town) !== null && e.town !== yn(f.town)) return false;
    if (yn(f.hasMobs) !== null && (e.mobs.length > 0) !== yn(f.hasMobs)) return false;
    if (num(f.mob) !== null && !e.mobs.some(([m]) => m === num(f.mob))) return false;
    if (num(f.minMobLevel) !== null || num(f.maxMobLevel) !== null) {
      const lvls = e.mobs.map(([m]) => byId.mobs.get(m)?.level ?? 0).filter(Boolean);
      if (!lvls.length) return false;
      const avg = lvls.reduce((a, b) => a + b, 0) / lvls.length;
      if (num(f.minMobLevel) !== null && avg < num(f.minMobLevel)) return false;
      if (num(f.maxMobLevel) !== null && avg > num(f.maxMobLevel)) return false;
    }
    return true;
  },
  skills(e, f) {
    if (f.class && e.class !== f.class) return false;
    if (f.branch && e.branch !== f.branch) return false;
    if (num(f.job) !== null && e.job !== num(f.job)) return false;
    if (num(f.advancement) !== null) {
      const adv = e.job % 100 === 0 ? (e.job % 1000 === 0 ? 0 : 1) : (e.job % 10) + 2;
      if (adv !== num(f.advancement)) return false;
    }
    return true;
  },
  quests(e, f) {
    if (num(f.minLevel) !== null && e.lvMin < num(f.minLevel)) return false;
    if (num(f.maxLevel) !== null && e.lvMin > num(f.maxLevel)) return false;
    if (yn(f.rewards) !== null && (e.rewards.length > 0 || e.exp > 0 || e.meso > 0) !== yn(f.rewards)) return false;
    if (yn(f.repeatable) !== null && e.repeatable !== yn(f.repeatable)) return false;
    if (yn(f.scripted) !== null && e.script !== yn(f.scripted)) return false;
    if (f.class) {
      if (!e.jobs.length) return true;
      if (!e.jobs.some((j) => jobClass(j) === f.class)) return false;
    }
    return true;
  },
  cosmetics(e, f) {
    if (f.cat && e.cat !== f.cat) return false;
    return true;
  },
};

const SORTS = {
  mobs: { name: 'name', level: 'level', hp: 'hp', exp: 'exp', id: 'id' },
  equips: { name: 'name', level: 'reqLevel', id: 'id', slots: 'slots', attack: (e) => e.stats.PAD ?? 0, magic: (e) => e.stats.MAD ?? 0 },
  items: { name: 'name', id: 'id', price: 'price' },
  npcs: { name: 'name', id: 'id' },
  maps: { name: 'name', id: 'id', mobs: (e) => e.mobs.length },
  skills: { name: 'name', id: 'id', job: 'job' },
  quests: { name: 'name', id: 'id', level: 'lvMin', exp: 'exp' },
  cosmetics: { name: 'name', id: 'id' },
};

function summary(type, e) {
  switch (type) {
    case 'mobs': return { id: e.id, name: e.name, level: e.level, hp: e.hp, exp: e.exp, boss: e.boss, undead: e.undead, aggressive: e.aggressive, elem: e.elem, spawnCount: e.maps.length };
    case 'equips': return { id: e.id, name: e.name, type: e.type, reqLevel: e.reqLevel, classes: e.classes, reqJob: e.reqJob, stats: e.stats, slots: e.slots, cash: e.cash };
    case 'items': return { id: e.id, name: e.name, inv: e.inv, category: e.category, price: e.price, cash: e.cash, scroll: e.scroll, spec: e.spec };
    case 'npcs': return { id: e.id, name: e.name, func: e.func, hasScript: e.hasScript, mapCount: e.maps.length, firstMap: e.maps[0] ? mapRef(e.maps[0]).name : '' };
    case 'maps': return { id: e.id, name: e.name, street: e.street, region: e.regionName, town: e.town, mobCount: e.mobs.length, npcCount: e.npcs.length, mobNames: e.mobs.slice(0, 4).map(([m]) => byId.mobs.get(m)?.name).filter(Boolean) };
    case 'skills': return { id: e.id, name: e.name, job: e.job, jobName: e.jobName, maxLevel: e.maxLevel, class: e.class };
    case 'quests': return { id: e.id, name: e.name, parent: e.parent, lvMin: e.lvMin, exp: e.exp, meso: e.meso, rewardCount: e.rewards.length, startNpc: e.startNpc ? npcRef(e.startNpc).name : '' };
    default: return { id: e.id, name: e.name, cat: e.cat };
  }
}

function search(type, f) {
  if (!idx) throw new Error('The game data index is not ready yet');
  const list = idx[type];
  if (!list) throw new Error('unknown type ' + type);
  const qs = norm(f.q).trim();
  const idq = /^\d+$/.test(qs) ? Number(qs) : null;
  const terms = idq !== null ? [] : qs.split(/\s+/).filter(Boolean);
  const filt = FILTERS[type];
  let rows = list.filter((e) => (idq !== null ? e.id === idq || String(e.id).startsWith(qs) : matchText(e, terms, null)) && filt(e, f));
  const sortKey = SORTS[type][f.sort] ?? (qs && idq === null ? null : SORTS[type].id ?? 'id');
  const dir = f.dir === 'desc' ? -1 : 1;
  if (sortKey) {
    const key = typeof sortKey === 'function' ? sortKey : (e) => e[sortKey];
    rows.sort((a, b) => { const x = key(a), y = key(b); return (x < y ? -1 : x > y ? 1 : a.id - b.id) * dir; });
  } else {
    // relevance: exact name, then prefix, then shorter names
    rows.sort((a, b) => rank(a) - rank(b) || a._n.length - b._n.length || a.id - b.id);
    function rank(e) { return (e._n === qs ? 0 : e._n.startsWith(qs) ? 1 : 2) + (type === 'mobs' && !e.maps.length ? 0.5 : 0) + (type === 'npcs' && !e.maps.length ? 0.5 : 0); }
  }
  const size = Math.min(200, Math.max(1, +f.size || 50));
  const page = Math.max(1, +f.page || 1);
  return { total: rows.length, page, size, rows: rows.slice((page - 1) * size, page * size).map((e) => summary(type, e)) };
}

function facets() {
  if (!idx) return null;
  const uniq = (arr) => [...new Set(arr)].filter(Boolean).sort();
  const regions = uniq(idx.maps.map((m) => m.region)).map((r) => ({ value: r, label: REGIONS[r] ?? r }));
  return {
    classes: CLASSES,
    equipTypes: uniq(idx.equips.map((e) => e.type)),
    equipStats: ['STR', 'DEX', 'INT', 'LUK', 'PAD', 'MAD', 'PDD', 'MDD', 'ACC', 'EVA', 'MHP', 'MMP', 'Speed', 'Jump'],
    itemInv: ['Use', 'Setup', 'Etc', 'Cash'],
    itemCategories: Object.fromEntries(Object.entries(idx.items.reduce((acc, e) => { (acc[e.inv] ??= new Set()).add(e.category); return acc; }, {})).map(([k, v]) => [k, [...v].sort()])),
    regions,
    jobs: Object.entries(JOBS).map(([id, name]) => ({ id: +id, name })),
    elements: [['F', 'Fire'], ['I', 'Ice'], ['L', 'Lightning'], ['S', 'Poison'], ['H', 'Holy'], ['D', 'Dark']],
  };
}

module.exports = { init, rebuild, info, ready, search, facets, get, itemName, itemRef, mobRef, npcRef, mapRef, questRef, idx: () => idx };
