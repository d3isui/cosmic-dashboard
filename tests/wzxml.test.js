'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parse } = require('../server/wzxml');

const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<imgdir name="0100100.img">
  <imgdir name="info">
    <int name="level" value="1"/>
    <float name="fs" value="10.0"/>
    <string name="name" value="Snail &amp; friends"/>
  </imgdir>
  <imgdir name="move">
    <canvas name="0" width="37" height="26"><vector name="origin" x="18" y="26"/></canvas>
  </imgdir>
</imgdir>`;

test('parses imgdir trees into objects with typed leaves', () => {
  const d = parse(xml);
  assert.equal(d.info.level, 1);
  assert.equal(d.info.fs, 10);
  assert.equal(d.info.name, 'Snail & friends');
  assert.deepEqual(d.move['0'].origin, { x: 18, y: 26 });
});

test('keep() skips whole subtrees', () => {
  const d = parse(xml, (p) => p[0] === 'info');
  assert.ok(d.info);
  assert.equal(d.move, undefined);
});
