'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const M = require('../server/market');

// a tiny game-data index with a few of everything, including things shops must never sell
const eq = (id, name, cat, reqLevel, classes, extra = {}) => ({
  id, name, cat, reqLevel, reqJob: classes.length ? 1 : 0, classes, stats: {}, price: 5000, ...extra,
});
const it = (id, name, category, price, extra = {}) => ({ id, name, category, price, slotMax: 100, ...extra });

const equips = [];
for (let k = 0; k < 6; k++) {
  equips.push(eq(1302000 + k, `Sword ${k}`, 'Weapon', 35, ['Warrior'], { stats: { PAD: 40 + k } }));
  equips.push(eq(1040000 + k, `Shirt ${k}`, 'Coat', 35, ['Warrior']));
  equips.push(eq(1102000 + k, `Cape ${k}`, 'Cape', 55, []));
}
equips.push(eq(1302099, 'Cash Sword', 'Weapon', 35, ['Warrior'], { cash: true }));
equips.push(eq(1302098, 'Quest Sword', 'Weapon', 35, ['Warrior'], { quest: true }));
equips.push(eq(1302097, 'Bound Sword', 'Weapon', 35, ['Warrior'], { untradeable: true }));
equips.push(eq(1302096, 'Wizet Sword', 'Weapon', 35, ['Warrior']));

const items = [
  it(2000000, 'Red Potion', 'Potion', 25), it(2000002, 'White Potion', 'Potion', 160), it(2000004, 'Elixir', 'Potion', 1000),
  it(2000005, 'Power Elixir', 'Potion', 2500), it(2000099, 'Quest Potion', 'Potion', 50, { quest: true }),
  it(2060000, 'Arrow for Bow', 'Arrow', 0, { slotMax: 2000 }), it(2061000, 'Arrow for Crossbow', 'Arrow', 0, { slotMax: 2000 }),
  it(2070000, 'Subi Throwing-Stars', 'Throwing Star', 250, { slotMax: 500 }), it(2070006, 'Ilbi Throwing-Stars', 'Throwing Star', 20000, { slotMax: 800 }),
  it(2040804, 'Scroll for Gloves for ATT', 'Equip Scroll', 1, { scroll: { success: 60, PAD: 2 } }),
  it(2040805, 'Scroll for Gloves for ATT', 'Equip Scroll', 1, { scroll: { success: 10, PAD: 3 } }),
  it(2043001, 'Scroll for One-Handed Sword for ATT', 'Equip Scroll', 1, { scroll: { success: 60, STR: 1, PAD: 2 } }),
  it(2043002, 'Scroll for One-Handed Sword for ATT', 'Equip Scroll', 1, { scroll: { success: 10, STR: 3, PAD: 5 } }),
  it(2040001, 'Scroll for Helmet for DEF', 'Equip Scroll', 1, { scroll: { success: 60, PDD: 2, MDD: 1 } }),
  it(2040002, 'Scroll for Helmet for DEF', 'Equip Scroll', 1, { scroll: { success: 10, PDD: 5, MDD: 3 } }),
  it(2040006, 'Scroll for Helmet for DEF', 'Equip Scroll', 1, { scroll: { success: 100, PDD: 5, MDD: 3 } }),
  it(2049100, 'Chaos Scroll 60%', 'Equip Scroll', 1, { scroll: { success: 60 } }),
  it(4010000, 'Bronze Ore', 'Mineral Ore', 100), it(4010001, 'Steel Ore', 'Mineral Ore', 100), it(4020000, 'Garnet Ore', 'Jewel Ore', 150),
  it(4004000, 'Power Crystal Ore', 'Monster Drop', 2000),
  it(4000000, 'Blue Snail Shell', 'Monster Drop', 3, { slotMax: 200 }), it(4000001, 'Orange Mushroom Cap', 'Monster Drop', 5, { slotMax: 200 }),
  it(4000002, 'Pig Ribbon', 'Monster Drop', 4, { slotMax: 200 }), it(4000003, 'Tree Branch', 'Monster Drop', 3, { slotMax: 200 }),
  it(4031000, "Maria's Letter", 'Quest Item', 1, { quest: true }),
  it(5030000, 'Mushroom House Elf', 'Store Permit', 0, { cash: true }), it(5140000, 'Regular Store Permit', 'Personal Shop', 0, { cash: true }),
];
const idx = { equips, items };

const settings = (patch = {}) => ({ ...M.marketDefaults(), ...patch });
const allItems = (mk) => mk.themes.flatMap((t) => t.items);

test('defaults: Free Market rooms 1 to 20, fair prices, everything in stock', () => {
  const mk = M.buildMarket(idx, settings(), 1);
  assert.equal(mk.enabled, true);
  assert.deepEqual(mk.rooms, Array.from({ length: 20 }, (_, k) => 910000001 + k));
  assert.deepEqual(mk.merchantItems, [5030000]);
  assert.deepEqual(mk.shopItems, [5140000]);
  const keys = mk.themes.map((t) => t.key);
  for (const k of ['equip-Warrior-31', 'equip-any-51', 'scrolls-attack', 'scrolls-armor', 'potions', 'ammo', 'ores', 'etc', 'mixed']) {
    assert.ok(keys.includes(k), `missing theme ${k}`);
  }
});

test('never stocks cash, quest, untradeable or GM items', () => {
  const ids = new Set(allItems(M.buildMarket(idx, settings(), 1)).map((i) => i.id));
  for (const bad of [1302099, 1302098, 1302097, 1302096, 2000099, 4031000, 5030000, 5140000]) assert.ok(!ids.has(bad), `stocked ${bad}`);
});

test('every line is well formed: positive whole prices, stacks within limits, short shop signs', () => {
  const mk = M.buildMarket(idx, settings(), 1);
  for (const t of mk.themes) {
    assert.ok(t.titles.length > 0 && t.titles.every((x) => x.length <= 24), `${t.key} titles: ${t.titles}`);
    assert.ok(t.min >= 1 && t.max >= t.min && t.max <= 16, `${t.key} sizes`);
    for (const i of t.items) {
      assert.ok(Number.isInteger(i.price) && i.price > 0, `${i.id} price ${i.price}`);
      if (i.stack !== undefined) {
        assert.ok(i.stack >= 1 && i.stack * (i.bmax || 1) <= 2000, `${i.id} stack ${i.stack}x${i.bmax}`);
      }
    }
  }
});

test('fair prices make sense against each other', () => {
  const mk = M.buildMarket(idx, settings(), 1);
  const price = (id) => allItems(mk).find((i) => i.id === id).price;
  const each = (id) => { const i = allItems(mk).find((x) => x.id === id); return i.price / (i.stack || 1); };
  assert.ok(price(2040805) > price(2040804), '10% glove att beats 60%');
  assert.ok(price(2040804) > price(2043001), 'glove att beats weapon att at the same rate');
  assert.ok(price(2040001) < price(2040804), 'helmet def is cheap next to glove att');
  assert.ok(price(2040006) < price(2040002), '100% helmet scroll is cheap');
  assert.ok(price(2070006) > 100 * price(2070000), 'ilbis are a prize, subis are not');
  assert.ok(each(2000000) <= 60 && each(2000000) >= 25, `red potion ${each(2000000)} each`);
  assert.ok(price(2049100) >= 1_000_000, 'chaos scroll is expensive');
});

test('price levels scale: cheap < fair < steep, and steep marks prizes up more', () => {
  const at = (prices) => new Map(allItems(M.buildMarket(idx, settings({ prices }), 1)).map((i) => [i.id, i.price]));
  const cheap = at('cheap'); const fair = at('fair'); const steep = at('steep');
  for (const id of [2000002, 2043001, 4010000, 1302000]) {
    assert.ok(cheap.get(id) < fair.get(id) && fair.get(id) < steep.get(id), `${id}: ${cheap.get(id)} ${fair.get(id)} ${steep.get(id)}`);
  }
  assert.ok(steep.get(2040805) / fair.get(2040805) > steep.get(2000002) / fair.get(2000002), 'prize scrolls rise more than potions');
});

test('stock choices switch themes off, and changing them changes the stock key', () => {
  const only = M.buildMarket(idx, settings({ stock: { equipment: false, scrolls: true, potions: false, etc: false } }), 1);
  assert.ok(only.themes.every((t) => t.key.startsWith('scrolls') || t.key === 'mixed'));
  const none = M.buildMarket(idx, settings({ stock: { equipment: false, scrolls: false, potions: false, etc: false } }), 1);
  assert.equal(none.enabled, false);
  assert.notEqual(only.stockKey, M.buildMarket(idx, settings(), 1).stockKey);
  assert.notEqual(M.buildMarket(idx, settings({ prices: 'cheap' }), 1).stockKey, M.buildMarket(idx, settings(), 1).stockKey);
  assert.equal(M.buildMarket(idx, settings({ shopsPerRoom: 3 }), 1).stockKey, M.buildMarket(idx, settings(), 1).stockKey, 'shop count alone keeps the shops');
});

test('room range and settings are clamped', () => {
  assert.deepEqual(M.buildMarket(idx, settings({ roomFrom: 21, roomTo: 40 }), 1).rooms, [910000021, 910000022]);
  const s = M.sanitizeMarket({ roomFrom: 9, roomTo: 3, shopsPerRoom: 99, merchantShare: 7, prices: 'free', stock: { scrolls: 0 }, chat: [' hi ', '', 'x'.repeat(90)] }, M.marketDefaults());
  assert.equal(s.roomFrom, 9);
  assert.equal(s.roomTo, 9);
  assert.equal(s.shopsPerRoom, 16);
  assert.equal(s.merchantShare, 1);
  assert.equal(s.prices, 'fair');
  assert.equal(s.stock.scrolls, false);
  assert.equal(s.stock.equipment, true);
  assert.deepEqual(s.chat.map((x) => x.length), [2, 70]);
});

test('item rules: excluded items disappear everywhere, fixed prices are exact and marked', () => {
  const mk = M.buildMarket(idx, settings({
    exclude: [2040804, 1302000],
    priceOverrides: { 2000002: 99, 2070006: 1_500_000, 1302001: 77_777, 4000000: 4 },
  }), 1);
  const lines = allItems(mk);
  assert.ok(!lines.some((i) => i.id === 2040804 || i.id === 1302000), 'excluded items are gone, mixed shop included');
  const one = (id) => lines.find((i) => i.id === id);
  const white = one(2000002);
  assert.equal(white.price, 99 * white.stack, 'potions: price each x stack');
  assert.equal(white.fixed, true);
  assert.equal(one(2070006).price, 1_500_000, 'stars: price per set');
  assert.equal(one(1302001).price, 77_777, 'equipment: exact');
  assert.equal(one(4000000).price, 4 * one(4000000).stack);
  assert.ok(!one(2000000).fixed, 'other items keep the usual pricing');
  // the same rules at another price level keep your prices
  const steep = allItems(M.buildMarket(idx, settings({ prices: 'steep', priceOverrides: { 1302001: 77_777 } }), 1));
  assert.equal(steep.find((i) => i.id === 1302001).price, 77_777);
});

test('item rules: a theme emptied by exclusions is dropped, others shrink their sizes', () => {
  const potions = [2000000, 2000002, 2000004, 2000005];
  const mk = M.buildMarket(idx, settings({ exclude: potions }), 1);
  assert.ok(!mk.themes.some((t) => t.key === 'potions'));
  const mk2 = M.buildMarket(idx, settings({ exclude: potions.slice(1) }), 1);
  const pots = mk2.themes.find((t) => t.key === 'potions');
  assert.equal(pots.items.length, 1);
  assert.ok(pots.min === 1 && pots.max === 1);
});

test('item rules change the stock key, so open shops are replaced', () => {
  const base = M.buildMarket(idx, settings(), 1).stockKey;
  assert.notEqual(M.buildMarket(idx, settings({ exclude: [2040804] }), 1).stockKey, base);
  assert.notEqual(M.buildMarket(idx, settings({ priceOverrides: { 2000002: 99 } }), 1).stockKey, base);
  assert.equal(M.buildMarket(idx, settings({ exclude: [2040804, 2000000] }), 1).stockKey,
    M.buildMarket(idx, settings({ exclude: [2000000, 2040804] }), 1).stockKey, 'order does not matter');
});

test('catalog: usual price each (per set for stars), whatever your rules say', () => {
  const cat = M.catalog(idx, settings({ exclude: [2000002], priceOverrides: { 2000004: 5 } }));
  const white = allItems(M.buildMarket(idx, settings(), 1)).find((i) => i.id === 2000002);
  assert.equal(cat.get(2000002).price, Math.round(white.price / white.stack));
  assert.equal(cat.get(2000002).unit, 'each');
  assert.ok(cat.get(2000004).price > 5);
  assert.match(cat.get(2070006).unit, /^per set of 800$/);
  assert.ok(!cat.has(2000099), 'quest potion is not in the catalog');
});

test('item rules are sanitized', () => {
  const s = M.sanitizeMarket({ exclude: ['2040804', 2040804, -1, 'x', 99999999], priceOverrides: { 2000002: '99.6', 2000004: 0, abc: 5, 2070006: 9e12 } }, M.marketDefaults());
  assert.deepEqual(s.exclude, [2040804]);
  assert.deepEqual(s.priceOverrides, { 2000002: 100, 2070006: 2_000_000_000 });
});
