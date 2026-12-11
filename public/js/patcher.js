// Finds and rewrites the login IP stored as text inside a v83 localhost client (.exe).
// Pure functions on Uint8Array so they run in the browser (and in Node for tests).

export const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
const isIpChar = (b) => (b >= 0x30 && b <= 0x39) || b === 0x2e;

// Basic PE parsing: section table (for reporting where a hit lives) and packer hints.
export function peInfo(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 64 || bytes[0] !== 0x4d || bytes[1] !== 0x5a) return { isPE: false, sections: [] };
  const peOff = dv.getUint32(0x3c, true);
  if (peOff + 24 > bytes.length || dv.getUint32(peOff, true) !== 0x00004550) return { isPE: false, sections: [] };
  const nSec = dv.getUint16(peOff + 6, true);
  const optSize = dv.getUint16(peOff + 20, true);
  const machine = dv.getUint16(peOff + 4, true);
  let p = peOff + 24 + optSize;
  const sections = [];
  for (let i = 0; i < nSec && p + 40 <= bytes.length; i++, p += 40) {
    let name = '';
    for (let j = 0; j < 8 && bytes[p + j]; j++) name += String.fromCharCode(bytes[p + j]);
    sections.push({ name, rawPtr: dv.getUint32(p + 20, true), rawSize: dv.getUint32(p + 16, true), flags: dv.getUint32(p + 36, true) });
  }
  const names = sections.map((s) => s.name.toLowerCase());
  const packer = names.some((n) => n.startsWith('.themida') || n === '.winlice') ? 'Themida'
    : names.some((n) => n.startsWith('upx')) ? 'UPX'
    : names.some((n) => n.startsWith('.vmp')) ? 'VMProtect'
    : names.some((n) => n.startsWith('.aspack') || n === '.adata') ? 'ASPack' : null;
  return { isPE: true, is32: machine === 0x14c, sections, packer };
}

export function sectionAt(info, offset) {
  return info.sections.find((s) => offset >= s.rawPtr && offset < s.rawPtr + s.rawSize) || null;
}

// Every null-terminated ASCII IPv4 string. `room` is the longest IP that fits using only the
// string's own bytes plus alignment padding (safe); `extraRoom` also uses the empty bytes after it.
export function scanIps(bytes) {
  const info = peInfo(bytes);
  const hits = [];
  for (let i = 1; i < bytes.length - 8; i++) {
    if (!isIpChar(bytes[i]) || isIpChar(bytes[i - 1])) continue;
    let j = i;
    while (j < bytes.length && j - i <= 15 && isIpChar(bytes[j])) j++;
    const len = j - i;
    if (len < 7 || len > 15 || bytes[j] !== 0) continue;
    // must start a string: the byte before is NUL or a non-printable
    const prev = bytes[i - 1];
    if (prev >= 0x20 && prev < 0x7f) continue;
    let value = '';
    for (let k = i; k < j; k++) value += String.fromCharCode(bytes[k]);
    if (!IPV4.test(value)) continue;
    let zeros = 0;
    while (j + zeros < bytes.length && bytes[j + zeros] === 0 && zeros < 64) zeros++;
    const alignedEnd = Math.ceil((j + 1) / 4) * 4; // end of the 4-byte slot that holds the terminator
    const safeEnd = Math.min(alignedEnd, j + zeros);
    const sec = info.isPE ? sectionAt(info, i) : null;
    const executable = sec ? (sec.flags & 0x20000000) !== 0 : false;
    hits.push({ offset: i, value, length: len, room: safeEnd - i - 1, extraRoom: j + zeros - i - 1, section: sec?.name ?? null, executable });
    i = j;
  }
  return { info, hits };
}

// Writes `ip` over each chosen hit. Returns a new array; the original is untouched.
export function patchIps(bytes, hits, ip, { allowExtra = false } = {}) {
  if (!IPV4.test(ip)) throw new Error(`"${ip}" is not an IPv4 address.`);
  const out = new Uint8Array(bytes);
  for (const h of hits) {
    const limit = allowExtra ? h.extraRoom : h.room;
    if (ip.length > limit) throw new Error(`${ip} is ${ip.length} characters but the slot at 0x${h.offset.toString(16)} only fits ${limit}.`);
    // verify the bytes still hold what the scan found
    for (let k = 0; k < h.length; k++) if (out[h.offset + k] !== h.value.charCodeAt(k)) throw new Error(`The file changed at 0x${h.offset.toString(16)}; scan it again.`);
    const span = Math.max(h.length, ip.length) + 1;
    for (let k = 0; k < span; k++) out[h.offset + k] = k < ip.length ? ip.charCodeAt(k) : 0;
  }
  return out;
}

// Windows fallback when the exe can't be patched: forward the client's hard-coded 127.0.0.1:8484 to the server.
export function portproxyCommands(serverIp, loginPort = 8484) {
  return {
    add: `netsh interface portproxy add v4tov4 listenaddress=127.0.0.1 listenport=${loginPort} connectaddress=${serverIp} connectport=${loginPort}`,
    remove: `netsh interface portproxy delete v4tov4 listenaddress=127.0.0.1 listenport=${loginPort}`,
  };
}
