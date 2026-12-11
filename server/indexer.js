'use strict';
// Builds a compact, searchable JSON index from the server's WZ XML folder.
// Usage: node indexer.js <wzDir> <scriptsDir> <out.json>

const fs = require('fs');
const path = require('path');
const { parseFile } = require('./wzxml');
const { JOBS, WEAPON_TYPES, jobClassFromReq, consumeCategory, etcCategory, installCategory, cashCategory } = require('./gamedata');

const log = (...a) => console.log('[indexer]', ...a);

function listXml(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith('.xml')).map((f) => path.join(dir, f));
}
const n = (v) => (typeof v === 'number' && !Number.isNaN(v) ? v : 0);
const idOf = (file) => parseInt(path.basename(file).split('.')[0], 10);
const tidy = (s) => (typeof s === 'string' ? s.replace(/\\r\\n|\\n|\\r/g, '\n').trim() : '');

function buildStrings(wz) {
  const S = path.join(wz, 'String.wz');
  const read = (f) => parseFile(path.join(S, f));
  const out = { mob: {}, npc: {}, map: {}, skill: {}, jobBook: {}, eqp: {}, item: {} };

  for (const [id, v] of Object.entries(read('Mob.img.xml'))) out.mob[+id] = v.name ?? '';
  for (const [id, v] of Object.entries(read('Npc.img.xml'))) out.npc[+id] = { name: v.name ?? '', func: v.func ?? '' };

  for (const [region, maps] of Object.entries(read('Map.img.xml'))) {
    for (const [id, v] of Object.entries(maps)) {
      out.map[+id] = { name: v.mapName ?? '', street: v.streetName ?? '', region };
    }
  }
  for (const [id, v] of Object.entries(read('Skill.img.xml'))) {
    if (id.length <= 4 && v.bookName) out.jobBook[+id] = v.bookName;
    else out.skill[+id] = { name: v.name ?? '', desc: tidy(v.desc), h: tidy(v.h ?? v.h1 ?? '') };
  }
  const eqp = read('Eqp.img.xml').Eqp ?? {};
  for (const [cat, items] of Object.entries(eqp)) {
    for (const [id, v] of Object.entries(items)) out.eqp[+id] = { name: v.name ?? '', desc: tidy(v.desc), cat };
  }
  const flat = (obj, kind) => {
    for (const [id, v] of Object.entries(obj)) if (v && typeof v === 'object' && 'name' in v) out.item[+id] = { name: v.name ?? '', desc: tidy(v.desc), kind };
  };
  flat(read('Consume.img.xml'), 'Use');
  flat(read('Etc.img.xml').Etc ?? {}, 'Etc');
  flat(read('Ins.img.xml'), 'Setup');
  flat(read('Cash.img.xml'), 'Cash');
  flat(read('Pet.img.xml'), 'Pet');
  return out;
}

function buildMaps(wz, S) {
  const maps = [];
  const mobSpawns = {}; // mobId -> Set(mapId)
  const npcSpawns = {}; // npcId -> Set(mapId)
  const root = path.join(wz, 'Map.wz', 'Map');
  const keep = (p) => p[0] === 'info' || p[0] === 'life' || p[0] === 'portal';
  for (const sub of fs.readdirSync(root).filter((d) => /^Map\d$/.test(d))) {
    for (const file of listXml(path.join(root, sub))) {
      const id = idOf(file);
      let d;
      try { d = parseFile(file, (p) => keep(p)); } catch (e) { log('map parse failed', file, e.message); continue; }
      const info = d.info ?? {};
      const mobs = {};
      const npcs = new Set();
      for (const l of Object.values(d.life ?? {})) {
        const lid = parseInt(l.id, 10);
        if (!lid) continue;
        if (l.type === 'm') { mobs[lid] = (mobs[lid] ?? 0) + 1; (mobSpawns[lid] ??= new Set()).add(id); }
        else if (l.type === 'n') { npcs.add(lid); (npcSpawns[lid] ??= new Set()).add(id); }
      }
      const links = new Set();
      for (const p of Object.values(d.portal ?? {})) {
        const tm = n(p.tm);
        if (tm && tm !== 999999999 && tm !== id) links.add(tm);
      }
      const s = S.map[id] ?? {};
      maps.push({
        id,
        name: s.name || '',
        street: s.street || '',
        region: s.region || '',
        town: n(info.town) === 1,
        returnMap: n(info.returnMap),
        mobRate: info.mobRate ?? 1,
        bgm: info.bgm ?? '',
        fieldLimit: n(info.fieldLimit),
        timeLimit: n(info.timeLimit),
        lvLimit: n(info.lvLimit),
        mobs: Object.entries(mobs).map(([m, c]) => [+m, c]),
        npcs: [...npcs],
        portals: [...links],
      });
    }
  }
  return { maps, mobSpawns, npcSpawns };
}

function elemAttr(s) {
  // e.g. "F2I3" -> {F:2, I:3}  (1 = immune, 2 = strong/resist, 3 = weak)
  const out = {};
  if (typeof s !== 'string') return out;
  for (const m of s.matchAll(/([FISHLDP])(\d)/g)) out[m[1]] = +m[2];
  return out;
}

function buildMobs(wz, S, mobSpawns) {
  const files = listXml(path.join(wz, 'Mob.wz'));
  const raw = {};
  for (const f of files) {
    try { raw[idOf(f)] = parseFile(f, (p) => p[0] === 'info' && p.length <= 3).info ?? {}; } catch (e) { log('mob parse failed', f); }
  }
  const mobs = [];
  for (const [ids, info0] of Object.entries(raw)) {
    const id = +ids;
    let info = info0;
    if (info.link && raw[+info.link] && info.level === undefined) info = { ...raw[+info.link], ...info0 };
    const name = S.mob[id];
    if (name === undefined) continue;
    mobs.push({
      id,
      name,
      level: n(info.level),
      hp: n(info.maxHP),
      mp: n(info.maxMP),
      exp: n(info.exp),
      boss: n(info.boss) === 1,
      undead: n(info.undead) === 1,
      aggressive: n(info.firstAttack) === 1,
      watk: n(info.PADamage),
      matk: n(info.MADamage),
      wdef: n(info.PDDamage),
      mdef: n(info.MDDamage),
      acc: n(info.acc),
      avoid: n(info.eva),
      speed: n(info.speed),
      elem: elemAttr(info.elemAttr),
      hpRecovery: n(info.hpRecovery),
      noFlip: n(info.noFlip) === 1,
      flies: !!(info.fly || info.flySpeed),
      invincible: n(info.invincible) === 1,
      explosive: n(info.explosiveReward) === 1,
      link: info0.link ? +info0.link : 0,
      maps: [...(mobSpawns[id] ?? [])],
    });
  }
  return mobs;
}

const EQ_STATS = ['incSTR', 'incDEX', 'incINT', 'incLUK', 'incMHP', 'incMMP', 'incPAD', 'incMAD', 'incPDD', 'incMDD', 'incACC', 'incEVA', 'incSpeed', 'incJump'];

function buildEquips(wz, S) {
  const C = path.join(wz, 'Character.wz');
  const skip = new Set(['Hair', 'Face', 'Afterimage']);
  const equips = [];
  for (const cat of fs.readdirSync(C)) {
    const dir = path.join(C, cat);
    if (skip.has(cat) || !fs.statSync(dir).isDirectory()) continue;
    for (const f of listXml(dir)) {
      const id = idOf(f);
      let info;
      try { info = parseFile(f, (p) => p[0] === 'info' && p.length <= 2).info ?? {}; } catch { continue; }
      const s = S.eqp[id];
      if (!s) continue;
      const stats = {};
      for (const k of EQ_STATS) if (n(info[k])) stats[k.slice(3)] = n(info[k]);
      const reqJob = n(info.reqJob);
      const e = {
        id,
        name: s.name,
        desc: s.desc,
        cat,
        type: cat === 'Weapon' ? (WEAPON_TYPES[Math.floor(id / 10000)] ?? 'Weapon') : cat,
        reqLevel: n(info.reqLevel),
        reqJob,
        classes: jobClassFromReq(reqJob),
        req: { STR: n(info.reqSTR), DEX: n(info.reqDEX), INT: n(info.reqINT), LUK: n(info.reqLUK), POP: n(info.reqPOP) },
        stats,
        slots: n(info.tuc),
        cash: n(info.cash) === 1,
        price: n(info.price),
        attackSpeed: info.attackSpeed !== undefined ? n(info.attackSpeed) : null,
        untradeable: n(info.tradeBlock) === 1,
        oneOfAKind: n(info.only) === 1,
        quest: n(info.quest) === 1,
        timeLimited: n(info.timeLimited) === 1,
        expireOnLogout: n(info.expireOnLogout) === 1,
        setItem: n(info.setItemID),
      };
      equips.push(e);
    }
  }
  // cosmetics (names only) for GM convenience
  const cosmetics = [];
  for (const [id, s] of Object.entries(S.eqp)) {
    if (s.cat === 'Hair' || s.cat === 'Face') cosmetics.push({ id: +id, name: s.name, cat: s.cat });
  }
  return { equips, cosmetics };
}

const SPEC_KEYS = ['hp', 'mp', 'hpR', 'mpR', 'pad', 'mad', 'pdd', 'mdd', 'acc', 'eva', 'speed', 'jump', 'time', 'moveTo', 'exp', 'morph', 'prob', 'inc', 'cp'];

function buildItems(wz, S) {
  const I = path.join(wz, 'Item.wz');
  const items = [];
  const seen = new Set();
  const push = (id, d, folder) => {
    const s = S.item[id];
    if (!s || seen.has(id)) return;
    seen.add(id);
    const info = d.info ?? {};
    const spec = d.spec ?? {};
    const prefix = Math.floor(id / 10000);
    let kind = s.kind;
    let category;
    if (folder === 'Consume') category = consumeCategory(prefix);
    else if (folder === 'Etc') category = etcCategory(prefix);
    else if (folder === 'Install') category = installCategory(prefix);
    else if (folder === 'Cash') category = cashCategory(prefix);
    else if (folder === 'Pet') { category = 'Pet'; kind = 'Cash'; }
    const sp = {};
    for (const k of SPEC_KEYS) if (spec[k] !== undefined && typeof spec[k] !== 'object') sp[k] = spec[k];
    const scroll = {};
    if (info.success !== undefined) {
      scroll.success = n(info.success);
      scroll.cursed = n(info.cursed);
      for (const k of EQ_STATS) if (n(info[k])) scroll[k.slice(3)] = n(info[k]);
    }
    items.push({
      id,
      name: s.name,
      desc: s.desc,
      inv: kind,
      category,
      price: n(info.price),
      unitPrice: info.unitPrice ?? undefined,
      slotMax: n(info.slotMax) || (folder === 'Etc' || folder === 'Consume' ? 100 : 1),
      reqLevel: n(info.reqLevel) || n(info.lv),
      untradeable: n(info.tradeBlock) === 1,
      quest: n(info.quest) === 1,
      oneOfAKind: n(info.only) === 1,
      cash: n(info.cash) === 1 || folder === 'Cash' || folder === 'Pet',
      spec: Object.keys(sp).length ? sp : undefined,
      scroll: Object.keys(scroll).length ? scroll : undefined,
      skillBook: Array.isArray(info.skill) ? undefined : info.skill ? Object.values(info.skill).map(Number) : undefined,
    });
  };
  for (const folder of ['Consume', 'Etc', 'Install', 'Cash']) {
    for (const f of listXml(path.join(I, folder))) {
      let d;
      try { d = parseFile(f, (p) => p.length === 1 || p[1] === 'info' || p[1] === 'spec' || (p[1] === 'info' && p[2] === 'skill')); } catch { continue; }
      for (const [ids, item] of Object.entries(d)) push(parseInt(ids, 10), item, folder);
    }
  }
  for (const f of listXml(path.join(I, 'Pet'))) {
    let d;
    try { d = parseFile(f, (p) => p[0] === 'info' && p.length <= 2); } catch { continue; }
    push(idOf(f), d, 'Pet');
  }
  return items;
}

function buildNpcs(wz, S, npcSpawns, scriptsDir) {
  const scripted = new Set();
  const nd = path.join(scriptsDir, 'npc');
  if (fs.existsSync(nd)) for (const f of fs.readdirSync(nd)) if (f.endsWith('.js')) scripted.add(f.replace('.js', ''));
  const npcs = [];
  for (const f of listXml(path.join(wz, 'Npc.wz'))) {
    const id = idOf(f);
    const s = S.npc[id];
    if (!s) continue;
    let script = '';
    let shop = false;
    try {
      const info = parseFile(f, (p) => p[0] === 'info').info ?? {};
      const sc = info.script;
      if (sc && typeof sc === 'object') for (const v of Object.values(sc)) if (v && v.script) script = v.script;
      shop = n(info.shop) === 1;
    } catch { /* ignore */ }
    npcs.push({
      id,
      name: s.name,
      func: s.func,
      script: script || (scripted.has(String(id)) ? String(id) : ''),
      hasScript: scripted.has(String(id)) || (script && scripted.has(script)),
      maps: [...(npcSpawns[id] ?? [])],
    });
  }
  return npcs;
}

function buildSkills(wz, S) {
  const skills = [];
  for (const f of listXml(path.join(wz, 'Skill.wz'))) {
    const job = idOf(f);
    if (Number.isNaN(job)) continue;
    let d;
    try { d = parseFile(f, (p) => p[0] === 'skill' && (p.length <= 2 || (p.length <= 4 && p[2] === 'level') || (p.length === 3 && p[2] !== 'effect'))); } catch { continue; }
    for (const [ids, sk] of Object.entries(d.skill ?? {})) {
      const id = parseInt(ids, 10);
      const s = S.skill[id] ?? {};
      const levels = sk.level ? Object.keys(sk.level).length : 0;
      skills.push({
        id,
        name: s.name || `Skill ${id}`,
        desc: s.desc || '',
        h: s.h || '',
        job,
        jobName: JOBS[job] ?? S.jobBook[job] ?? `Job ${job}`,
        maxLevel: levels,
        masterLevel: n(sk.masterLevel),
        invisible: n(sk.invisible) === 1,
      });
    }
  }
  return skills;
}

function buildQuests(wz, scriptsDir) {
  const Q = path.join(wz, 'Quest.wz');
  const qi = parseFile(path.join(Q, 'QuestInfo.img.xml'), (p) => p.length <= 2 && (p.length === 1 || ['name', 'parent', 'area', 'blocked', 'autoStart', 'autoComplete'].includes(p[1])));
  const check = parseFile(path.join(Q, 'Check.img.xml'));
  const act = parseFile(path.join(Q, 'Act.img.xml'));
  const scripted = new Set();
  const qd = path.join(scriptsDir, 'quest');
  if (fs.existsSync(qd)) for (const f of fs.readdirSync(qd)) if (f.endsWith('.js')) scripted.add(f.replace('.js', ''));
  const list = (o) => Object.values(o ?? {});
  const quests = [];
  for (const [ids, info] of Object.entries(qi)) {
    const id = +ids;
    const c0 = check[ids]?.['0'] ?? {};
    const c1 = check[ids]?.['1'] ?? {};
    const a1 = act[ids]?.['1'] ?? {};
    const a0 = act[ids]?.['0'] ?? {};
    const rewards = list(a1.item).filter((i) => n(i.count) > 0).map((i) => ({ id: n(i.id), count: n(i.count), job: i.job, gender: i.gender, prop: i.prop }));
    const startGives = list(a0.item).filter((i) => n(i.count) > 0).map((i) => ({ id: n(i.id), count: n(i.count) }));
    quests.push({
      id,
      name: info.name ?? `Quest ${id}`,
      parent: info.parent ?? '',
      area: n(info.area),
      autoStart: n(info.autoStart) === 1 || n(c0.normalAutoStart) === 1,
      startNpc: n(c0.npc),
      endNpc: n(c1.npc),
      lvMin: n(c0.lvmin),
      lvMax: n(c0.lvmax),
      jobs: list(c0.job).map(Number),
      prereq: list(c0.quest).map((q) => ({ id: n(q.id), state: n(q.state) })),
      needItems: list(c1.item).map((i) => ({ id: n(i.id), count: n(i.count) })),
      needMobs: list(c1.mob).map((m) => ({ id: n(m.id), count: n(m.count) })),
      exp: n(a1.exp),
      meso: n(a1.money),
      fame: n(a1.pop),
      rewards,
      startGives,
      nextQuest: n(a1.nextQuest),
      repeatable: n(c0.interval) > 0,
      script: scripted.has(ids),
      dateLimited: !!(c0.end),
    });
  }
  return quests;
}

function build(wzDir, scriptsDir) {
  const t0 = Date.now();
  const timed = (label, fn) => { const t = Date.now(); const r = fn(); log(`${label}: ${Date.now() - t} ms`); return r; };
  const S = timed('strings', () => buildStrings(wzDir));
  const { maps, mobSpawns, npcSpawns } = timed('maps', () => buildMaps(wzDir, S));
  const mobs = timed('mobs', () => buildMobs(wzDir, S, mobSpawns));
  const { equips, cosmetics } = timed('equips', () => buildEquips(wzDir, S));
  const items = timed('items', () => buildItems(wzDir, S));
  const npcs = timed('npcs', () => buildNpcs(wzDir, S, npcSpawns, scriptsDir));
  const skills = timed('skills', () => buildSkills(wzDir, S));
  const quests = timed('quests', () => buildQuests(wzDir, scriptsDir));
  const index = { version: 1, builtAt: Date.now(), buildMs: Date.now() - t0, mobs, equips, items, npcs, maps, skills, quests, cosmetics };
  log(`done in ${index.buildMs} ms`, Object.fromEntries(Object.entries(index).filter(([, v]) => Array.isArray(v)).map(([k, v]) => [k, v.length])));
  return index;
}

module.exports = { build };

if (require.main === module) {
  const [wz, scripts, out] = process.argv.slice(2);
  if (!wz || !out) { console.error('usage: node indexer.js <wzDir> <scriptsDir> <out.json>'); process.exit(1); }
  const idx = build(wz, scripts || path.join(wz, '..', 'scripts'));
  fs.writeFileSync(out, JSON.stringify(idx));
  log('wrote', out, (fs.statSync(out).size / 1e6).toFixed(1), 'MB');
}
