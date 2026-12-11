import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scanIps, patchIps, portproxyCommands } from '../public/js/patcher.js';

// A tiny fake PE: .text (code) and .rdata sections, with IP strings in various layouts.
function fakeExe() {
  const b = new Uint8Array(0x3000);
  const dv = new DataView(b.buffer);
  b[0] = 0x4d; b[1] = 0x5a; dv.setUint32(0x3c, 0x80, true);
  dv.setUint32(0x80, 0x00004550, true); dv.setUint16(0x84, 0x14c, true); dv.setUint16(0x86, 2, true); dv.setUint16(0x94, 0xe0, true);
  let p = 0x80 + 24 + 0xe0;
  const sec = (name, ptr, size, flags) => {
    for (let i = 0; i < name.length; i++) b[p + i] = name.charCodeAt(i);
    dv.setUint32(p + 16, size, true); dv.setUint32(p + 20, ptr, true); dv.setUint32(p + 36, flags, true); p += 40;
  };
  sec('.text', 0x1000, 0x1000, 0x60000020);
  sec('.rdata', 0x2000, 0x1000, 0x40000040);
  const put = (off, s) => { for (let i = 0; i < s.length; i++) b[off + i] = s.charCodeAt(i); };
  put(0x2000, '127.0.0.1');            // zeros until 0x2010
  put(0x2010, '127.0.0.1'); b[0x2020] = 0x41; // data right after the slot
  put(0x2040, '127.0.0.1');            // lots of zeros after
  put(0x2100, 'version 1.2.3.4');      // part of a longer string: ignored
  put(0x2200, '999.1.1.1');            // not a valid IP: ignored
  put(0x2300, '10.0.0.15'); b[0x2309] = 0x42; // not NUL-terminated: ignored
  put(0x1500, '127.0.0.1');            // inside executable code
  return b;
}
const at = (hits, off) => hits.find((h) => h.offset === off);
const str = (bytes, off, n) => String.fromCharCode(...bytes.slice(off, off + n));

test('finds NUL-terminated IPv4 strings and measures their room', () => {
  const { info, hits } = scanIps(fakeExe());
  assert.equal(info.isPE, true);
  assert.deepEqual(info.sections.map((s) => s.name), ['.text', '.rdata']);
  assert.equal(hits.length, 4);
  assert.equal(at(hits, 0x2000).room, 11);
  assert.equal(at(hits, 0x2000).extraRoom, 15);
  assert.equal(at(hits, 0x2010).extraRoom, 15);
  assert.equal(at(hits, 0x1500).executable, true);
  assert.equal(at(hits, 0x2000).section, '.rdata');
});

test('patches in place without touching neighbouring bytes', () => {
  const exe = fakeExe();
  const { hits } = scanIps(exe);
  const out = patchIps(exe, hits.filter((h) => !h.executable), '192.168.1.5');
  assert.equal(str(out, 0x2000, 12), '192.168.1.5\0');
  assert.equal(out[0x2020], 0x41);
  assert.equal(exe[0x2000], '1'.charCodeAt(0), 'original buffer is untouched');
  assert.equal(out.length, exe.length);
  assert.equal(scanIps(out).hits.filter((h) => h.value === '192.168.1.5').length, 3);
});

test('shorter addresses are NUL-padded over the old text', () => {
  const exe = fakeExe();
  const out = patchIps(exe, [at(scanIps(exe).hits, 0x2000)], '10.0.0.5');
  assert.equal(str(out, 0x2000, 10), '10.0.0.5\0\0');
});

test('refuses addresses that do not fit unless spare space is allowed', () => {
  const exe = fakeExe();
  const { hits } = scanIps(exe);
  assert.throws(() => patchIps(exe, [at(hits, 0x2000)], '192.168.100.200'), /only fits 11/);
  const out = patchIps(exe, [at(hits, 0x2010)], '192.168.100.200', { allowExtra: true });
  assert.equal(out[0x201f], 0);
  assert.equal(out[0x2020], 0x41, 'the byte after the spare space survives');
  assert.throws(() => patchIps(exe, [at(hits, 0x2000)], 'not-an-ip'), /not an IPv4/);
});

test('rejects files that are not executables', () => {
  const { info, hits } = scanIps(new TextEncoder().encode('\x00127.0.0.1\x00'.padEnd(64, '\x00')));
  assert.equal(info.isPE, false);
  assert.equal(hits.length, 1);
});

test('portproxy fallback commands', () => {
  const c = portproxyCommands('192.168.1.20');
  assert.match(c.add, /listenaddress=127\.0\.0\.1 listenport=8484 connectaddress=192\.168\.1\.20 connectport=8484/);
  assert.match(c.remove, /delete v4tov4 listenaddress=127\.0\.0\.1 listenport=8484/);
});
