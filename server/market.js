'use strict';
// Free Market seller bots: what the shops stock and what it costs.
// Pure functions over the game-data index, so they can be tested without a server.

const PRICE_LEVELS = { cheap: 0.4, fair: 1, steep: 3 };
const STOCK_KINDS = ['equipment', 'scrolls', 'potions', 'etc'];

const DEFAULT_MARKET_CHAT = [
  'come check my shop!', 'selling pots cheap', 'everything must go', 'selling scrolls, check my shop',
  'cheapest prices in the fm', 'accepting offers', 'need mesos, selling stuff', 'new stock!',
  'selling gear for all classes', 'w> lv 50 bow, check shop', 'lf buyer for my stuff', 'prices lowered!',
  'selling 60% scrolls', 'got ilbis in my shop', 'restocked :)', 'buy something pls lol',
  'shop open, come in', 'stars and arrows here', 'selling ores and plates', 'great deals in my shop',
];

const marketDefaults = () => ({
  enabled: true,
  roomFrom: 1, roomTo: 20,
  shopsPerRoom: 8,
  merchantShare: 0.6,
  prices: 'fair',
  stock: { equipment: true, scrolls: true, potions: true, etc: true },
  chat: DEFAULT_MARKET_CHAT,
  exclude: [],          // item ids bots never sell
  priceOverrides: {},   // item id -> price each (per set for throwing stars and bullets)
});

// ---------------------------------------------------------------- what may be sold

const SELL_SLOTS = new Set(['Weapon', 'Cap', 'Coat', 'Longcoat', 'Pants', 'Shoes', 'Glove', 'Cape', 'Shield', 'Accessory']);
const JUNK_NAME = /wizet|event|\bgm\b|test/i;

const sellableEquip = (e) => SELL_SLOTS.has(e.cat) && !e.cash && !e.quest && !e.untradeable && !e.timeLimited
  && !e.oneOfAKind && !e.expireOnLogout && e.reqLevel >= 8 && e.reqLevel <= 200 && e.price > 1 && !JUNK_NAME.test(e.name || '');
const sellableItem = (i) => !i.cash && !i.quest && !i.untradeable && !i.oneOfAKind && i.name && !JUNK_NAME.test(i.name);

// ---------------------------------------------------------------- what things are worth ("fair")

/** Equipment: grows with level; weapons and the sought-after slots cost more; strong base stats add on. */
function equipValue(e) {
  const lv = e.reqLevel;
  let v = 1500 + lv * lv * 55;
  if (e.cat === 'Weapon') v *= 1.6;
  else if (e.cat === 'Glove' || e.cat === 'Cape' || e.cat === 'Shoes' || e.cat === 'Accessory') v *= 1.25;
  const st = e.stats || {};
  const att = (st.PAD || 0) + (st.MAD || 0);
  const main = (st.STR || 0) + (st.DEX || 0) + (st.INT || 0) + (st.LUK || 0);
  v *= 1 + 0.012 * att + 0.03 * main;
  return Math.max(v, (e.price || 0) * 3);
}

const GLOVES = (id) => id >= 2040800 && id <= 2040899;
const WEAPON_SCROLL = (id) => id >= 2043000 && id <= 2048999;

/** Scrolls: by what they add, how likely they are to work, and which slot (glove and weapon attack are the prizes). */
function scrollValue(i) {
  const s = i.scroll || {};
  const stats = (k) => s[k] || 0;
  const points = 10 * (stats('PAD') + stats('MAD')) + 4 * (stats('STR') + stats('DEX') + stats('INT') + stats('LUK'))
    + stats('ACC') + stats('EVA') + 2 * stats('Speed') + 1.5 * stats('Jump') + 0.5 * (stats('PDD') + stats('MDD'))
    + (stats('MHP') + stats('MMP')) / 10;
  if (points <= 0) {
    if (/chaos/i.test(i.name)) return 2_500_000;
    if (/clean slate/i.test(i.name)) return 400_000;
    return 30_000;
  }
  const succ = s.success ?? 60;
  const successFactor = succ >= 100 ? 0.35 : succ >= 60 ? 1 : succ >= 30 ? 1.3 : 1.6;
  const slot = GLOVES(i.id) && (stats('PAD') || stats('MAD')) ? 2.5 : 1;
  return Math.max(5_000, 15_000 * points * successFactor * slot);
}

/** Is this one of the pricey items that "steep" pricing marks up extra? */
function isPrize(kind, it) {
  if (kind === 'scroll') {
    const s = it.scroll || {};
    return (s.success ?? 100) <= 70 && ((s.PAD || 0) + (s.MAD || 0) > 0 || (s.STR || s.DEX || s.INT || s.LUK));
  }
  if (kind === 'star') return it.price >= 5000;
  if (kind === 'equip') return it.reqLevel >= 70;
  return false;
}

const scale = (kind, it, v, level) => {
  const mult = PRICE_LEVELS[level] ?? 1;
  return Math.max(1, Math.round(v * mult * (level === 'steep' && isPrize(kind, it) ? 2 : 1)));
};

// ---------------------------------------------------------------- shop themes

const CLASSES = [
  ['Warrior', ['Warrior', 'War', 'warrior']],
  ['Magician', ['Mage', 'Magician', 'mage']],
  ['Bowman', ['Bowman', 'Archer', 'bowman']],
  ['Thief', ['Thief', 'Thief', 'thief']],
  ['Pirate', ['Pirate', 'Pirate', 'pirate']],
];
const BANDS = [[8, 20], [21, 30], [31, 40], [41, 50], [51, 60], [61, 70], [71, 80], [81, 90], [91, 100], [101, 120], [121, 200]];
const bandWeight = ([a]) => (a < 21 ? 6 : a <= 70 ? 10 : a <= 100 ? 6 : 4);

const pick = (arr, k) => arr[k % arr.length];

function equipThemes(idx, level) {
  const themes = [];
  const eq = idx.equips.filter(sellableEquip);
  const item = (e) => ({ id: e.id, price: scale('equip', e, equipValue(e), level) });
  for (const [cls, [a, b, c]] of CLASSES) {
    for (const band of BANDS) {
      const [lo, hi] = band;
      const pool = eq.filter((e) => e.reqLevel >= lo && e.reqLevel <= hi && e.reqJob !== 0 && (e.classes || []).includes(cls));
      if (pool.length < 4) continue;
      const span = hi >= 200 ? `${lo}+` : `${lo}-${hi}`;
      themes.push({
        key: `equip-${cls}-${lo}`, weight: bandWeight(band),
        titles: [`${a} gear lv ${span}`, `${b} equips ${span}`, `cheap ${c} gear ${lo}+`, `lv ${span} ${c} gear`, `${a} weapons & armor`],
        items: pool.map(item), min: Math.min(4, pool.length), max: Math.min(12, pool.length),
      });
    }
  }
  for (const band of BANDS) {
    const [lo, hi] = band;
    const pool = eq.filter((e) => e.reqLevel >= lo && e.reqLevel <= hi && e.reqJob === 0);
    if (pool.length < 4) continue;
    const span = hi >= 200 ? `${lo}+` : `${lo}-${hi}`;
    themes.push({
      key: `equip-any-${lo}`, weight: Math.ceil(bandWeight(band) / 2),
      titles: [`gear for all lv ${span}`, `capes shoes gloves ${lo}+`, `all-class equips ${span}`],
      items: pool.map(item), min: Math.min(4, pool.length), max: Math.min(10, pool.length),
    });
  }
  return themes;
}

function scrollThemes(idx, level) {
  const scrolls = idx.items.filter((i) => i.category === 'Equip Scroll' && sellableItem(i) && i.scroll);
  const entry = (i) => ({ id: i.id, price: scale('scroll', i, scrollValue(i), level), stack: 1, bmin: 1, bmax: (i.scroll.success ?? 60) >= 100 ? 5 : 3 });
  const att = scrolls.filter((i) => (i.scroll.PAD || i.scroll.MAD) && (GLOVES(i.id) || WEAPON_SCROLL(i.id)));
  const rest = scrolls.filter((i) => !att.includes(i));
  const out = [];
  if (att.length >= 4) {
    out.push({
      key: 'scrolls-attack', weight: 8,
      titles: ['att scrolls inside', 'weapon & glove scrolls', '60% att scrolls!', 'selling att scrolls', '10% 60% att scrolls'],
      items: att.map(entry), min: 4, max: 12,
    });
  }
  if (rest.length >= 4) {
    out.push({
      key: 'scrolls-armor', weight: 10,
      titles: ['scrolls cheap', '10% 60% 100% scrolls', 'selling scrolls', 'armor scrolls here', 'stat scrolls!', 'dark scrolls 30/70'],
      items: rest.map(entry), min: 5, max: 14,
    });
  }
  return out;
}

function potionThemes(idx, level) {
  const out = [];
  const pots = idx.items.filter((i) => i.category === 'Potion' && sellableItem(i) && i.price > 0 && i.price <= 6000);
  if (pots.length >= 4) {
    out.push({
      key: 'potions', weight: 18,
      titles: ['pots cheap!', 'potions & elixirs', 'pots below npc price', 'HP/MP pots', 'elixirs here', 'stock up on pots'],
      items: pots.map((i) => {
        const unit = i.price * (i.price <= 400 ? 2 : 3.5);
        const stack = Math.min(i.slotMax || 100, i.price <= 400 ? 100 : i.price <= 1500 ? 50 : 20);
        return { id: i.id, price: scale('potion', i, unit * stack, level), stack, bmin: 1, bmax: Math.max(1, Math.min(5, Math.floor(500 / stack))) };
      }),
      min: 4, max: 10,
    });
  }
  const arrows = idx.items.filter((i) => i.category === 'Arrow' && sellableItem(i));
  const stars = idx.items.filter((i) => (i.category === 'Throwing Star' || i.category === 'Bullet') && sellableItem(i) && i.price > 0);
  const ammo = [
    ...arrows.map((i) => {
      const stack = Math.min(i.slotMax || 1000, 1000);
      return { id: i.id, price: scale('arrow', i, Math.max(1, i.price) * 2 * stack, level), stack, bmin: 1, bmax: Math.max(1, Math.min(3, Math.floor(2000 / stack))) };
    }),
    ...stars.map((i) => ({
      id: i.id, stack: i.slotMax || 500, bmin: 1, bmax: 1, set: true,
      price: scale('star', i, i.price * (i.price >= 5000 ? 120 : 3), level),
    })),
  ];
  if (ammo.length >= 4) {
    out.push({
      key: 'ammo', weight: 10,
      titles: ['stars & arrows', 'ilbis/steelies inside', 'arrows cheap', 'throwing stars!', 'bullets & stars'],
      items: ammo, min: 4, max: 10,
    });
  }
  return out;
}

function etcThemes(idx, level) {
  const out = [];
  const prefix = (i) => Math.floor(i.id / 10000);
  const ores = idx.items.filter((i) => sellableItem(i) && i.price > 0 && (i.category === 'Mineral Ore' || i.category === 'Jewel Ore'
    || prefix(i) === 400 && (Math.floor(i.id / 1000) === 4004 || Math.floor(i.id / 1000) === 4005)));
  if (ores.length >= 4) {
    out.push({
      key: 'ores', weight: 10,
      titles: ['ores & plates', 'selling ores', 'crystals and jewels', 'refined ores cheap', 'ores for making stuff'],
      items: ores.map((i) => {
        const stack = [5, 10, 20][i.id % 3];
        return { id: i.id, price: scale('ore', i, i.price * 4 * stack, level), stack, bmin: 1, bmax: 5 };
      }),
      min: 4, max: 12,
    });
  }
  const drops = idx.items.filter((i) => i.category === 'Monster Drop' && sellableItem(i) && i.price >= 1 && Math.floor(i.id / 1000) === 4000);
  if (drops.length >= 4) {
    out.push({
      key: 'etc', weight: 6,
      titles: ['etc for quests', 'monster drops cheap', 'quest etc items', 'need etc? come in', 'etc items 4 sale'],
      items: drops.map((i) => {
        const stack = [10, 20, 50, 100][i.id % 4];
        return { id: i.id, price: scale('etc', i, Math.max(10, i.price * 5) * stack, level), stack, bmin: 1, bmax: 3 };
      }),
      min: 5, max: 14,
    });
  }
  return out;
}

/** A theme drawn from everything the shops may sell: the "cleaning out my inventory" shop. */
function mixedTheme(themes) {
  const all = themes.flatMap((t) => t.items);
  if (all.length < 8) return [];
  const step = Math.max(1, Math.floor(all.length / 300));
  return [{
    key: 'mixed', weight: 8,
    titles: ['everything must go', 'random stuff cheap', 'cleaning my inventory', 'selling stuff!!', 'all kinds of items'],
    items: all.filter((_, k) => k % step === 0), min: 6, max: 14,
  }];
}

/** Shop themes from the game data at a price level, before your item rules. */
function baseThemes(idx, m) {
  const level = PRICE_LEVELS[m.prices] ? m.prices : 'fair';
  const stock = m.stock || {};
  const themes = [];
  if (stock.equipment) themes.push(...equipThemes(idx, level));
  if (stock.scrolls) themes.push(...scrollThemes(idx, level));
  if (stock.potions) themes.push(...potionThemes(idx, level));
  if (stock.etc) themes.push(...etcThemes(idx, level));
  return themes;
}

/** How many of an item one price covers: 1, or the whole set for throwing stars and bullets. */
const perPrice = (line) => (line.set || !line.stack ? 1 : line.stack);

/** Applies exclusions and fixed prices; themes left with nothing are dropped. */
function applyRules(themes, m) {
  const excluded = new Set((m.exclude || []).map(Number));
  const fixed = m.priceOverrides || {};
  const out = [];
  for (const t of themes) {
    const items = [];
    for (const line of t.items) {
      if (excluded.has(line.id)) continue;
      const each = fixed[line.id];
      items.push(each > 0 ? { ...line, price: Math.min(2_000_000_000, Math.round(each * perPrice(line))), fixed: true } : line);
    }
    if (!items.length) continue;
    out.push({ ...t, items, min: Math.min(t.min, items.length), max: Math.min(t.max, items.length) });
  }
  return out;
}

const rulesKey = (m) => {
  const ex = [...(m.exclude || [])].map(Number).sort((a, b) => a - b).join(',');
  const pr = Object.entries(m.priceOverrides || {}).map(([k, v]) => `${k}=${v}`).sort().join(',');
  let h = 0;
  for (const ch of `${ex}|${pr}`) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return (h >>> 0).toString(36);
};

/**
 * Everything the shops could sell at the current price level and stock choices, ignoring your item
 * rules: id -> { price each (or per set), unit, themes }. For the item rules panel.
 */
function catalog(idx, m) {
  const out = new Map();
  for (const t of baseThemes(idx, m)) {
    for (const line of t.items) {
      const per = perPrice(line);
      const cur = out.get(line.id);
      if (cur) { cur.themes.push(t.key); continue; }
      out.set(line.id, {
        id: line.id,
        price: Math.max(1, Math.round(line.price / per)),
        unit: line.set ? `per set of ${line.stack}` : 'each',
        themes: [t.key],
      });
    }
  }
  return out;
}

/** The market part of the bot plan sent to the game server. */
function buildMarket(idx, m, builtAt = 0) {
  const level = PRICE_LEVELS[m.prices] ? m.prices : 'fair';
  const stock = m.stock || {};
  let themes = applyRules(baseThemes(idx, m), m);
  themes = [...themes, ...mixedTheme(themes)];
  const from = Math.max(1, Math.min(22, m.roomFrom | 0));
  const to = Math.max(from, Math.min(22, m.roomTo | 0));
  const rooms = [];
  for (let r = from; r <= to; r++) rooms.push(910000000 + r);
  const ids = (p) => idx.items.filter((i) => Math.floor(i.id / 10000) === p).map((i) => i.id);
  return {
    enabled: !!m.enabled && themes.length > 0,
    rooms,
    shopsPerRoom: m.shopsPerRoom,
    merchantShare: m.merchantShare,
    chat: m.chat,
    merchantItems: ids(503),
    shopItems: ids(514),
    stockKey: `${level}|${STOCK_KINDS.filter((k) => stock[k]).join(',')}|${builtAt}|${rulesKey(m)}`,
    themes,
  };
}

/** Clean up market settings coming from the page. */
function sanitizeMarket(b, cur) {
  const out = { ...cur };
  if (b.enabled !== undefined) out.enabled = !!b.enabled;
  if (b.roomFrom !== undefined) out.roomFrom = Math.max(1, Math.min(22, Math.round(+b.roomFrom || 1)));
  if (b.roomTo !== undefined) out.roomTo = Math.max(1, Math.min(22, Math.round(+b.roomTo || 1)));
  if (out.roomTo < out.roomFrom) out.roomTo = out.roomFrom;
  if (b.shopsPerRoom !== undefined) out.shopsPerRoom = Math.max(0, Math.min(16, Math.round(+b.shopsPerRoom || 0)));
  if (b.merchantShare !== undefined) out.merchantShare = Math.max(0, Math.min(1, +b.merchantShare || 0));
  if (b.prices !== undefined && PRICE_LEVELS[b.prices]) out.prices = b.prices;
  if (b.stock) out.stock = Object.fromEntries(STOCK_KINDS.map((k) => [k, b.stock[k] !== undefined ? !!b.stock[k] : !!cur.stock?.[k]]));
  if (Array.isArray(b.chat)) out.chat = b.chat.map((x) => String(x).trim().slice(0, 70)).filter(Boolean).slice(0, 200);
  if (Array.isArray(b.exclude)) {
    out.exclude = [...new Set(b.exclude.map((x) => Math.trunc(+x)).filter((x) => x > 0 && x < 10_000_000))].slice(0, 5000);
  }
  if (b.priceOverrides && typeof b.priceOverrides === 'object') {
    const po = {};
    for (const [k, v] of Object.entries(b.priceOverrides).slice(0, 5000)) {
      const id = Math.trunc(+k);
      const price = Math.round(+v);
      if (id > 0 && id < 10_000_000 && price >= 1) po[id] = Math.min(2_000_000_000, price);
    }
    out.priceOverrides = po;
  }
  return out;
}

module.exports = {
  PRICE_LEVELS, STOCK_KINDS, DEFAULT_MARKET_CHAT, marketDefaults, buildMarket, sanitizeMarket, catalog,
  equipValue, scrollValue, sellableEquip, sellableItem,
};
