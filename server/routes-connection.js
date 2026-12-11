'use strict';
// Which addresses the game server hands to clients (config.yaml HOST / LANHOST / LOCALHOST).

const YAML = require('yaml');
const conf = require('./configfile');
const cfg = require('./config');

const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
class Bad extends Error { constructor(m) { super(m); this.status = 400; } }

function current() {
  const doc = YAML.parse(conf.read());
  const s = doc.server || {};
  const worlds = (doc.worlds || []).map((w, i) => ({ id: i, channels: w.channels || 0 }));
  const channelPorts = worlds.flatMap((w) => Array.from({ length: w.channels }, (_, c) => 7575 + w.id * 100 + c));
  return { HOST: String(s.HOST ?? ''), LANHOST: String(s.LANHOST ?? ''), LOCALHOST: String(s.LOCALHOST ?? ''), loginPort: cfg.game.loginPort, channelPorts };
}

module.exports = function connectionRoutes(app, audit) {
  app.get('/api/connection', (req, res, next) => { try { res.json(current()); } catch (e) { next(e); } });

  app.post('/api/connection', (req, res, next) => {
    try {
      const values = {};
      const now = current();
      for (const [k, v] of [['LANHOST', req.body.lanHost], ['HOST', req.body.host]]) {
        if (v === undefined || v === null || v === '') continue;
        const ip = String(v).trim();
        if (!IPV4.test(ip)) throw new Bad(`${ip} is not an IPv4 address like 192.168.1.20.`);
        if (now[k] !== ip) values[k] = ip;
      }
      if (!Object.keys(values).length) return res.json({ ok: true, unchanged: true, ...now });
      const backup = conf.setServerKeys(values);
      audit(req, 'connection.addresses', values);
      res.json({ ok: true, backup, ...current() });
    } catch (e) { next(e); }
  });
};
