import { html, useState, useEffect, useApi, post, Win, act, toast, confirmBox } from '../lib.js';
import { IPV4, scanIps, patchIps, portproxyCommands } from '../patcher.js';

const SCENARIOS = [
  ['local', 'Only this computer'],
  ['lan', 'My home network'],
  ['internet', 'Over the internet'],
];
const isPrivate = (ip) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);

function Copy({ text }) {
  return html`<div class="cmd"><code>${text}</code><button class="btn sm" onClick=${() => navigator.clipboard?.writeText(text).then(() => toast('Copied.'), () => {})}>Copy</button></div>`;
}

function Plan({ cur, scenario, setScenario, lanIp, setLanIp, pubIp, setPubIp, onSaved }) {
  const [detecting, setDetecting] = useState(false);
  const detect = async () => {
    setDetecting(true);
    try {
      const r = await fetch('https://api.ipify.org?format=json', { signal: AbortSignal.timeout(6000) }).then((x) => x.json());
      setPubIp(r.ip);
    } catch { toast("Couldn't look up your public IP. Search \"what is my IP\" on the server's network and paste it.", true); }
    setDetecting(false);
  };
  const lanOk = IPV4.test(lanIp);
  const pubOk = IPV4.test(pubIp);
  const want = scenario === 'local' ? { LANHOST: '127.0.0.1', HOST: '127.0.0.1' } : scenario === 'lan' ? { LANHOST: lanIp, HOST: cur.HOST } : { LANHOST: lanIp, HOST: pubIp };
  const ready = scenario === 'local' || (scenario === 'lan' && lanOk) || (scenario === 'internet' && lanOk && pubOk);
  const changed = want.LANHOST !== cur.LANHOST || want.HOST !== cur.HOST;
  const save = async () => {
    const r = await act(() => post('/connection', { lanHost: want.LANHOST, host: want.HOST }), 'Saved to config.yaml.');
    if (!r) return;
    onSaved();
    if (await confirmBox('Restart the game server now?', 'The new addresses take effect after a restart. Everyone online is saved and disconnected.', 'Restart now')) {
      act(() => post('/server/restart'), 'Restarting. Logins come back in about a minute.');
    }
  };
  return html`<${Win} title="1. Where players connect from">
    <div class="stack">
      <div class="seg" role="group" aria-label="Who will play">${SCENARIOS.map(([k, l]) => html`<button class=${scenario === k ? 'on' : ''} onClick=${() => setScenario(k)}>${l}</button>`)}</div>
      ${scenario !== 'local' ? html`<label class="field">This server's address on your home network (LAN IP)
          <input type="text" value=${lanIp} onInput=${(e) => setLanIp(e.target.value.trim())} placeholder="e.g. 192.168.1.20" style="max-width:240px" />
          <span class="small muted" style="font-weight:600">${lanIp && !lanOk ? html`<span style="color:var(--bad)">That isn't an IPv4 address.</span>` : lanOk && !isPrivate(lanIp) ? html`<span style="color:var(--warn)">That doesn't look like a home-network address (they usually start with 192.168 or 10.).</span>` : html`On the server run <code>hostname -I</code> and use the first address.`}</span>
        </label>` : null}
      ${scenario === 'internet' ? html`<label class="field">Your public IP (what the internet sees)
          <span class="row" style="gap:8px"><input type="text" value=${pubIp} onInput=${(e) => setPubIp(e.target.value.trim())} placeholder="e.g. 203.0.113.7" style="max-width:240px" />
          <button class="btn sm" onClick=${detect} disabled=${detecting}>${detecting ? 'Looking up…' : 'Detect'}</button></span>
          <span class="small muted" style="font-weight:600">Detect only works when this browser is on the same network as the server. Home IPs can change; a free dynamic DNS service helps if yours does.</span>
        </label>` : null}

      <table class="tbl"><thead><tr><th>Setting in config.yaml</th><th>Used for players on</th><th>Now</th><th>Will be</th></tr></thead><tbody>
        <tr><td><code>LANHOST</code></td><td>this computer and your home network</td><td><code>${cur.LANHOST}</code></td><td><code>${want.LANHOST || '?'}</code></td></tr>
        <tr><td><code>HOST</code></td><td>the internet</td><td><code>${cur.HOST}</code></td><td><code>${want.HOST || '?'}</code></td></tr>
      </tbody></table>
      ${scenario === 'internet' ? html`<div class="note info small">On your router, forward TCP ports <b>${cur.loginPort}</b> and <b>${cur.channelPorts.length ? `${cur.channelPorts[0]}–${cur.channelPorts[cur.channelPorts.length - 1]}` : '7575–7577'}</b> to <b>${lanOk ? lanIp : 'the LAN IP above'}</b>. You can then play from this house with the same launcher only if your router supports "NAT loopback"; if it doesn't, use a separate launcher patched with the LAN IP at home.</div>` : null}
      ${scenario === 'lan' ? html`<div class="note info small">Players on your Wi-Fi connect to <b>${lanOk ? lanIp : 'the LAN IP'}</b>. If Windows Firewall or your server's firewall blocks ports ${cur.loginPort} and ${cur.channelPorts[0] ?? 7575}+, allow them.</div>` : null}
      <div class="row"><span class="grow small muted">${changed ? 'The game server reads these at startup, so it needs a restart after saving.' : 'The server already uses these addresses.'}</span>
        <button class="btn primary" disabled=${!ready || !changed} onClick=${save}>Save server addresses</button></div>
    </div>
  <//>`;
}

function Patcher({ target }) {
  const [file, setFile] = useState(null);
  const [scan, setScan] = useState(null);
  const [picked, setPicked] = useState(new Set());
  const [ip, setIp] = useState(target);
  const [extra, setExtra] = useState(false);
  const [drag, setDrag] = useState(false);
  useEffect(() => setIp(target), [target]);

  const load = async (f) => {
    if (!f) return;
    const bytes = new Uint8Array(await f.arrayBuffer());
    const s = scanIps(bytes);
    setFile({ name: f.name, bytes });
    setScan(s);
    // preselect the address that appears most often outside executable code (typically the 3 copies of 127.0.0.1)
    const counts = {};
    s.hits.filter((h) => !h.executable).forEach((h) => { counts[h.value] = (counts[h.value] || 0) + 1; });
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1] || (a[0] === '127.0.0.1' ? -1 : 1))[0]?.[0];
    setPicked(new Set(s.hits.filter((h) => !h.executable && h.value === top).map((h) => h.offset)));
  };
  const chosen = scan ? scan.hits.filter((h) => picked.has(h.offset)) : [];
  const ipOk = IPV4.test(ip);
  const tooLong = chosen.filter((h) => ip.length > (extra ? h.extraRoom : h.room));
  const needsExtra = !extra && chosen.some((h) => ip.length > h.room && ip.length <= h.extraRoom);
  const download = () => {
    try {
      const out = patchIps(file.bytes, chosen, ip, { allowExtra: extra });
      const name = file.name.replace(/\.exe$/i, '') + `-${ip}.exe`;
      const url = URL.createObjectURL(new Blob([out], { type: 'application/octet-stream' }));
      const a = Object.assign(document.createElement('a'), { href: url, download: name });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      toast(`Downloaded ${name}. Put it in your MapleStory folder next to the original.`);
    } catch (e) { toast(e.message, true); }
  };
  const proxy = portproxyCommands(ipOk ? ip : 'SERVER_IP');

  return html`<${Win} title="2. Point the game launcher at your server">
    <div class="stack">
      <label class=${'drop' + (drag ? ' over' : '')}
        onDragOver=${(e) => { e.preventDefault(); setDrag(true); }} onDragLeave=${() => setDrag(false)}
        onDrop=${(e) => { e.preventDefault(); setDrag(false); load(e.dataTransfer.files[0]); }}>
        <input type="file" accept=".exe" onChange=${(e) => load(e.target.files[0])} style="display:none" />
        <b>${file ? file.name : 'Choose your launcher'}</b>
        <span class="small muted">${file ? `${(file.bytes.length / 1048576).toFixed(1)} MB. Choose another file to start over.` : 'e.g. HeavenMS-localhost-WINDOW.exe, from your MapleStory folder. Drop it here or click. It is read in your browser and never uploaded.'}</span>
      </label>

      ${scan ? html`
        ${!scan.info.isPE ? html`<div class="note bad">That isn't a Windows program (.exe).</div>` : null}
        ${scan.info.packer ? html`<div class="note warn">This launcher is packed with ${scan.info.packer}, so its address is encrypted and can't be edited. Use the port forward below instead.</div>` : null}
        ${scan.hits.length ? html`
          <div class="small" style="font-weight:700;color:var(--ink-2)">Addresses found in the launcher. The ticked ones get replaced.</div>
          <table class="tbl"><thead><tr><th></th><th>Address</th><th>Where</th><th class="right">Longest that fits</th></tr></thead><tbody>
            ${scan.hits.map((h) => html`<tr>
              <td><input type="checkbox" checked=${picked.has(h.offset)} aria-label=${`Replace ${h.value} at 0x${h.offset.toString(16)}`}
                onChange=${(e) => { const n = new Set(picked); e.target.checked ? n.add(h.offset) : n.delete(h.offset); setPicked(n); }} /></td>
              <td><code>${h.value}</code></td>
              <td class="small muted">0x${h.offset.toString(16).toUpperCase()} in ${h.section ?? 'file'}${h.executable ? ' (program code; leave unticked)' : ''}</td>
              <td class="right num">${h.room}${h.extraRoom > h.room ? html` <span class="muted small">(${h.extraRoom} with spare space)</span>` : ''}</td></tr>`)}
          </tbody></table>
          <div class="row" style="align-items:flex-end">
            <label class="field">New login address<input type="text" value=${ip} onInput=${(e) => setIp(e.target.value.trim())} placeholder="e.g. 192.168.1.20" style="width:200px" /></label>
            ${needsExtra || extra ? html`<label class="check small"><input type="checkbox" checked=${extra} onChange=${(e) => setExtra(e.target.checked)} />Use the empty bytes after each address</label>` : null}
            <span class="grow"></span>
            <button class="btn primary" disabled=${!ipOk || !chosen.length || tooLong.length} onClick=${download}>Download patched launcher</button>
          </div>
          ${ip && !ipOk ? html`<div class="small" style="color:var(--bad)">Enter an IPv4 address like 192.168.1.20.</div>` : null}
          ${tooLong.length ? html`<div class="note warn small">${ip} is ${ip.length} characters, longer than the room in ${tooLong.length} of the ticked slots.${needsExtra ? ' Ticking "Use the empty bytes" fits it. That usually works, but keep the original launcher in case it doesn\'t start.' : ' Use the port forward below instead.'}</div>` : null}
          ${ipOk && ip === '127.0.0.1' ? html`<div class="note info small">The launcher already points at this computer. You only need a patched copy for other machines.</div>` : null}`
        : scan.info.isPE && !scan.info.packer ? html`<div class="note warn">No IP address text was found in this launcher. It may store the address in a form that can't be found this way. Use the port forward below instead.</div>` : null}
      ` : null}

      <details>
        <summary style="cursor:pointer;font-weight:700">No patching: forward the port on the player's PC instead</summary>
        <div class="stack small" style="margin-top:8px">
          <p style="margin:0">On each player's Windows PC, open Command Prompt <b>as administrator</b> and run this once. The unmodified launcher then reaches your server. It doesn't work on the server PC itself.</p>
          <${Copy} text=${proxy.add} />
          <p style="margin:0">To undo it later:</p>
          <${Copy} text=${proxy.remove} />
        </div>
      </details>
    </div>
  <//>`;
}

export function Connection() {
  const c = useApi('/connection');
  const [scenario, setScenario] = useState(null);
  const [lanIp, setLanIp] = useState('');
  const [pubIp, setPubIp] = useState('');
  useEffect(() => {
    if (!c.data || scenario) return;
    const cur = c.data;
    const host = location.hostname;
    setLanIp(cur.LANHOST !== '127.0.0.1' ? cur.LANHOST : IPV4.test(host) && isPrivate(host) ? host : '');
    if (cur.HOST !== '127.0.0.1') setPubIp(cur.HOST);
    setScenario(cur.HOST !== '127.0.0.1' && cur.HOST !== cur.LANHOST ? 'internet' : cur.LANHOST !== '127.0.0.1' ? 'lan' : 'local');
  }, [c.data]);
  if (c.error) return html`<div class="note bad">${c.error}</div>`;
  if (!c.data || !scenario) return html`<span class="spin"></span>`;
  const target = scenario === 'local' ? '127.0.0.1' : scenario === 'lan' ? lanIp : pubIp;
  return html`<div class="stack">
    <div class="topbar"><h1>Connection</h1><span class="sub">Let other computers log in to your server</span></div>
    <p style="margin:0;max-width:75ch;color:var(--ink-2)">Logging in takes two addresses. The launcher has the <b>login</b> address built in. After login, the server tells the game which address to use for the <b>channels</b>. Both have to point at this server, so set them together.</p>
    <div class="grid g2" style="align-items:start">
      <${Plan} cur=${c.data} scenario=${scenario} setScenario=${setScenario} lanIp=${lanIp} setLanIp=${setLanIp} pubIp=${pubIp} setPubIp=${setPubIp} onSaved=${c.reload} />
      <${Patcher} target=${target} />
    </div>
  </div>`;
}
