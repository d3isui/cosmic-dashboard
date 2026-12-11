'use strict';
// Minimal, dependency-free parser for HaRepacker-style WZ XML dumps.
// imgdir -> plain object keyed by child name; int/short/long/float/double -> number;
// string/uol -> string; vector -> {x, y}; canvas/sound/extended -> object of their children.
// `keep(path)` lets callers skip whole subtrees (path is an array of names, root excluded).

const fs = require('fs');

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
function decode(s) {
  if (s.indexOf('&') < 0) return s;
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|\w+);/g, (m, e) => {
    if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    return ENT[e] ?? m;
  });
}

const TAG = /<(\/?)([a-zA-Z]+)((?:\s+[a-zA-Z]+="[^"]*")*)\s*(\/?)>/g;
const ATTR = /([a-zA-Z]+)="([^"]*)"/g;

function attrs(s) {
  const o = {};
  if (!s) return o;
  ATTR.lastIndex = 0;
  let m;
  while ((m = ATTR.exec(s))) o[m[1]] = m[2];
  return o;
}

function leafValue(tag, a) {
  switch (tag) {
    case 'int': case 'short': case 'long': case 'float': case 'double':
      return Number(a.value);
    case 'string': case 'uol':
      return decode(a.value ?? '');
    case 'vector':
      return { x: Number(a.x), y: Number(a.y) };
    case 'null':
      return null;
    default:
      return a.value !== undefined ? decode(a.value) : {};
  }
}

const CONTAINERS = new Set(['imgdir', 'canvas', 'extended', 'convex', 'sound']);

function parse(xml, keep) {
  TAG.lastIndex = 0;
  const root = {};
  const stack = [root];
  const path = [];
  let skipDepth = 0; // >0 while inside a skipped subtree
  let first = true;
  let m;
  while ((m = TAG.exec(xml))) {
    const [, close, tag, rawAttrs, selfClose] = m;
    if (tag === 'xml') continue;
    if (close) {
      if (skipDepth > 0) { skipDepth--; continue; }
      if (stack.length > 1) { stack.pop(); path.pop(); }
      continue;
    }
    if (first) { first = false; if (!selfClose) continue; } // the top-level <imgdir name="X.img">
    if (skipDepth > 0) { if (!selfClose) skipDepth++; continue; }
    const a = attrs(rawAttrs);
    const name = decode(a.name ?? '');
    if (keep && !keep(path.concat(name), tag)) {
      if (!selfClose) skipDepth = 1;
      continue;
    }
    const parent = stack[stack.length - 1];
    if (CONTAINERS.has(tag)) {
      const obj = {};
      if (tag === 'canvas') { obj.__w = Number(a.width); obj.__h = Number(a.height); }
      parent[name] = obj;
      if (!selfClose) { stack.push(obj); path.push(name); }
    } else {
      parent[name] = leafValue(tag, a);
      if (!selfClose) skipDepth = 1; // leaf with unexpected children
    }
  }
  return root;
}

function parseFile(file, keep) {
  return parse(fs.readFileSync(file, 'utf8'), keep);
}

module.exports = { parse, parseFile, decode };
