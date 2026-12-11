'use strict';
// Edits to config.yaml must change only the intended lines and keep every comment.
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cosmic-dash-'));
const file = path.join(tmp, 'config.yaml');
process.env.CONFIG_PATH = file;
process.env.DATA_DIR = path.join(tmp, 'data');
const conf = require('../server/configfile');
const original = fs.readFileSync(path.join(__dirname, 'fixtures', 'config.yaml'), 'utf8');

const changedLines = (a, b) => {
  const x = a.split('\n'), y = b.split('\n');
  assert.equal(x.length, y.length, 'line count changed');
  return x.map((l, i) => [l, y[i]]).filter(([l, m]) => l !== m);
};

before(() => fs.writeFileSync(file, original));

test('world MotD and rates change only their own lines', () => {
  fs.writeFileSync(file, original);
  conf.setWorldKeys(0, { server_message: 'Double EXP: #1 weekend', exp_rate: 20 });
  const diff = changedLines(original, fs.readFileSync(file, 'utf8'));
  assert.equal(diff.length, 2);
  assert.match(diff[0][1], /server_message: "Double EXP: #1 weekend"/);
  assert.equal(conf.getWorlds()[0].server_message, 'Double EXP: #1 weekend');
  assert.equal(conf.getWorlds()[0].exp_rate, 20);
});

test('server settings keep their inline comments at the same column', () => {
  fs.writeFileSync(file, original);
  conf.setServerKeys({ USE_DEBUG: true, CHANNEL_LOAD: 150 });
  const diff = changedLines(original, fs.readFileSync(file, 'utf8'));
  assert.equal(diff.length, 2);
  for (const [before, after] of diff) assert.equal(before.indexOf('#'), after.indexOf('#'));
});

test('the database password cannot be edited through settings and is masked', () => {
  fs.writeFileSync(file, original);
  assert.throws(() => conf.setServerKeys({ DB_PASS: 'x' }), /raw editor/);
  const all = conf.getServerSettings().flatMap((g) => g.settings);
  assert.equal(all.find((s) => s.key === 'DB_PASS').value, '••••••');
});

test('invalid YAML is never written', () => {
  fs.writeFileSync(file, original);
  assert.throws(() => conf.write('worlds: [\n  oops'));
  assert.equal(fs.readFileSync(file, 'utf8'), original);
});

test('each save leaves a backup', () => {
  fs.writeFileSync(file, original);
  conf.setServerKeys({ USE_DEBUG: true });
  assert.ok(conf.listBackups().length >= 1);
});
