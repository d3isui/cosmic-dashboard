'use strict';
// Every server and browser script must at least parse.
const { test } = require('node:test');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? files(path.join(dir, e.name)) : e.name.endsWith('.js') ? [path.join(dir, e.name)] : []);

for (const f of [...files(path.join(root, 'server')), ...files(path.join(root, 'public', 'js'))]) {
  test(`parses: ${path.relative(root, f)}`, () => execFileSync(process.execPath, ['--check', f]));
}
