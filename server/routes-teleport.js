'use strict';
// Teleporting characters by map name. Online characters move instantly via the admin API;
// offline characters get their saved map changed so they log in there.

const S = require('./services');
const cfg = require('./config');
const search = require('./search');

const QUICK = [
  ['Victoria Island', [[100000000, 'Henesys'], [101000000, 'Ellinia'], [102000000, 'Perion'], [103000000, 'Kerning City'], [104000000, 'Lith Harbor'], [105040300, 'Sleepywood'], [120000000, 'Nautilus Harbor'], [110000000, 'Florina Beach']]],
  ['Ossyria', [[200000000, 'Orbis'], [211000000, 'El Nath'], [220000000, 'Ludibrium'], [221000000, 'Omega Sector'], [222000000, 'Korean Folk Town'], [230000000, 'Aquarium'], [240000000, 'Leafre'], [250000000, 'Mu Lung'], [251000000, 'Herb Town'], [260000000, 'Ariant'], [261000000, 'Magatia'], [270000000, 'Temple of Time']]],
  ['Elsewhere', [[910000000, 'Free Market'], [680000000, 'Amoria'], [600000000, 'New Leaf City'], [800000000, 'Mushroom Shrine'], [801000000, 'Showa Town'], [540000000, 'Singapore'], [551000000, 'Kampung Village'], [130000000, 'Ereve'], [140000000, 'Rien'], [1000000, 'Amherst'], [925020000, 'Mu Lung Dojo'], [180000000, 'GM Room']]],
  ['Boss entrances', [[211042300, 'Door to Zakum'], [240050400, "Horntail's Cave entrance"], [220080000, 'Papulatus (Clocktower)'], [270050000, 'Pink Bean (Forgotten Twilight)']]],
];

class Bad extends Error { constructor(m) { super(m); this.status = 400; } }
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

module.exports = function teleportRoutes(app, audit) {
  app.get('/api/teleport/meta', (req, res) => {
    res.json(QUICK.map(([group, maps]) => ({
      group,
      maps: maps.filter(([id]) => search.get('maps', id)).map(([id, label]) => ({ id, label, ...search.mapRef(id) })),
    })));
  });

  app.post('/api/teleport', wrap(async (req, res) => {
    const mapId = Math.round(+req.body.mapId);
    const map = search.get('maps', mapId);
    if (!map) throw new Bad("That map doesn't exist in your game data.");
    const ids = [...new Set((req.body.charIds || []).map(Number))].filter(Boolean).slice(0, 300);
    if (!ids.length) throw new Bad('Pick at least one character to teleport.');
    const message = String(req.body.message ?? '').slice(0, 120);
    const chars = await S.q(`SELECT id, name FROM characters WHERE id IN (${ids.map(() => '?').join(',')})`, ids);

    let online = null;
    let mode = 'api';
    try { online = new Map((await S.admin('GET', '/api/players')).map((p) => [p.id, p])); } catch {
      mode = (await S.probe(cfg.game.host, cfg.game.loginPort)).ok ? 'blind' : 'down';
      online = new Map();
    }

    const results = [];
    for (const c of chars) {
      try {
        if (online.has(c.id)) {
          await S.admin('POST', '/api/warp', { name: c.name, map: mapId, message });
          results.push({ id: c.id, name: c.name, ok: true, how: 'live' });
        } else if (mode === 'blind') {
          results.push({ id: c.id, name: c.name, ok: false, error: "the admin API isn't reachable, so it's unknown whether they're online" });
        } else {
          await S.q('UPDATE characters SET map = ?, spawnpoint = 0 WHERE id = ?', [mapId, c.id]);
          results.push({ id: c.id, name: c.name, ok: true, how: 'saved' });
        }
      } catch (e) {
        results.push({ id: c.id, name: c.name, ok: false, error: e.message });
      }
    }
    const moved = results.filter((r) => r.ok);
    if (moved.length) audit(req, 'teleport', { map: mapId, mapName: map.name, names: moved.map((r) => r.name) });
    res.json({ ok: true, map: search.mapRef(mapId), results });
  }));
};
