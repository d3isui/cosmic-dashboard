import { html, useState, useEffect, useRef, useMemo, useApi, api, Win, post, act, toast, dur, bytes, ago, confirmBox, setQuery } from '../lib.js';

const refreshStatus = () => dispatchEvent(new Event('mdash:refresh-status'));

function Controls() {
  const st = useApi('/status', [], { interval: 5000 });
  const stats = useApi('/server/stats', [], { interval: 15000 });
  const [busy, setBusy] = useState('');
  const [mins, setMins] = useState(5);
  const [why, setWhy] = useState('');
  const s = st.data;
  const c = s?.container;
  const run = async (a, label) => {
    const ok = await confirmBox(`${label} the server?`, a === 'start' ? 'The game server container starts. Logins open once loading finishes (usually under a minute).' : 'Everyone online is saved first, then disconnected. Docker waits up to 90 seconds for a clean shutdown.', label, a !== 'start');
    if (!ok) return;
    setBusy(a);
    await act(() => post(`/server/${a}`), `${label} command sent.`);
    setBusy(''); st.reload(); refreshStatus();
  };
  const schedule = async () => {
    const ok = await confirmBox(`Restart in ${mins} minute${mins == 1 ? '' : 's'}?`, 'Players get a popup now and a reminder one minute before. When the time is up the server saves everyone and shuts down, then Docker starts it again.', 'Schedule restart');
    if (ok) act(() => post('/server/schedule', { minutes: +mins, message: why }), 'Restart scheduled.').then(() => { st.reload(); refreshStatus(); });
  };
  if (!s) return html`<${Win} title="Server control"><span class="spin"></span><//>`;
  const running = c?.running;
  return html`<${Win} title="Server control">
    <div class="stack">
      <div class="row">
        <span class=${'lamp ' + s.state}><i></i>${{ up: 'Online', down: 'Offline', starting: 'Starting up', 'restarting-soon': 'Restart scheduled' }[s.state]}</span>
        <span class="muted small">${c?.available ? `Container ${c.name}: ${c.status}${running ? `, started ${ago(c.startedAt)}` : c.finishedAt ? `, stopped ${ago(c.finishedAt)}` : ''}` : ''}</span>
      </div>
      ${!c?.available ? html`<div class="note warn">Start, stop and logs need Docker access: ${c?.error}. Mount <code>/var/run/docker.sock</code> into the dashboard container (the provided docker-compose.yml does this).</div>` : null}
      <div class="row">
        <button class="btn primary" disabled=${!c?.available || running || busy} onClick=${() => run('start', 'Start')}>${busy === 'start' ? 'Starting…' : 'Start'}</button>
        <button class="btn" disabled=${!c?.available || !running || busy} onClick=${() => run('restart', 'Restart')}>${busy === 'restart' ? 'Restarting…' : 'Restart now'}</button>
        <button class="btn danger" disabled=${!c?.available || !running || busy} onClick=${() => run('stop', 'Stop')}>${busy === 'stop' ? 'Stopping…' : 'Stop'}</button>
        <span class="grow"></span>
        <button class="btn" disabled=${!s.admin.ok} onClick=${() => act(() => post('/server/saveall'), (r) => `Saved ${r.saved} character${r.saved === 1 ? '' : 's'}.`)}>Save all players</button>
      </div>
      <div style="border-top:1px solid #d3dfeb;padding-top:12px" class="stack">
        ${s.admin.ok && s.admin.shutdownAt ? html`<div class="row"><span class="lamp starting"><i></i>Restart at ${new Date(s.admin.shutdownAt).toLocaleTimeString()} (in ${dur(s.admin.shutdownAt - Date.now())})</span><span class="grow"></span>
            <button class="btn" onClick=${() => act(() => post('/server/schedule/cancel'), 'Scheduled restart cancelled. Players were told.').then(() => { st.reload(); refreshStatus(); })}>Cancel restart</button></div>`
        : html`<div class="row" style="align-items:flex-end">
            <label class="field">Warn players, then restart in<span class="row" style="gap:6px"><input type="number" min="1" max="120" value=${mins} onInput=${(e) => setMins(e.target.value)} style="width:70px" />minutes</span></label>
            <label class="field grow">Reason (optional)<input type="text" value=${why} onInput=${(e) => setWhy(e.target.value)} placeholder="e.g. applying a patch" /></label>
            <button class="btn" disabled=${!s.admin.ok} onClick=${schedule}>Schedule restart</button>
          </div>`}
        ${c?.available && c.restartPolicy === 'no' ? html`<div class="note info small">The server container has no restart policy, so a scheduled restart leaves it stopped. Add <code>restart: unless-stopped</code> to the maplestory service.</div>` : null}
      </div>
      <dl class="kv">
        <dt>CPU</dt><dd>${stats.data?.cpuPercent !== undefined ? stats.data.cpuPercent.toFixed(1) + '%' : '–'}</dd>
        <dt>Container memory</dt><dd>${stats.data?.memUsed ? `${bytes(stats.data.memUsed)}${stats.data.memLimit ? ` of ${bytes(stats.data.memLimit)}` : ''}` : '–'}</dd>
        <dt>Java heap</dt><dd>${s.admin.ok ? `${bytes(s.admin.memUsed)} of ${bytes(s.admin.memMax)}, ${s.admin.threads} threads` : '–'}</dd>
        <dt>Restarts</dt><dd>${c?.available ? c.restartCount : '–'}</dd>
      </dl>
    </div>
  <//>`;
}

function Logs() {
  const [lines, setLines] = useState([]);
  const [err, setErr] = useState('');
  const [filter, setFilter] = useState('');
  const [errorsOnly, setErrorsOnly] = useState(false);
  const [follow, setFollow] = useState(true);
  const box = useRef();
  useEffect(() => {
    let alive = true;
    const load = () => api('/server/logs?tail=800').then((r) => { if (alive) { setLines(r.lines); setErr(''); } }, (e) => alive && setErr(e.message));
    load();
    const t = setInterval(() => follow && load(), 4000);
    return () => { alive = false; clearInterval(t); };
  }, [follow]);
  const shown = useMemo(() => {
    const f = filter.toLowerCase();
    return lines.filter((l) => (!f || l.toLowerCase().includes(f)) && (!errorsOnly || /ERROR|WARN|Exception/.test(l)));
  }, [lines, filter, errorsOnly]);
  useEffect(() => { if (follow && box.current) box.current.scrollTop = box.current.scrollHeight; }, [shown, follow]);
  return html`<${Win} title="Server log" flush tools=${html`
      <input type="search" placeholder="Filter" value=${filter} onInput=${(e) => setFilter(e.target.value)} style="padding:2px 8px;width:160px" aria-label="Filter log" />
      <label class="check small" style="color:#fff"><input type="checkbox" checked=${errorsOnly} onChange=${(e) => setErrorsOnly(e.target.checked)} />Problems only</label>
      <label class="check small" style="color:#fff"><input type="checkbox" checked=${follow} onChange=${(e) => setFollow(e.target.checked)} />Follow</label>`}>
    ${err ? html`<div class="note warn" style="margin:12px">${err}</div>` : null}
    <div class="log" ref=${box}>${shown.length ? shown.map((l) => {
      const m = /^(\S+)\s(.*)$/.exec(l);
      const ts = m ? new Date(m[1]).toLocaleTimeString() : '';
      const msg = m ? m[2] : l;
      const cls = /ERROR|Exception/.test(msg) ? 'e' : /WARN/.test(msg) ? 'w' : '';
      return html`<div class=${cls}><span class="ts">${ts} </span>${msg}</div>`;
    }) : html`<span class="ts">${err ? '' : 'No log lines yet.'}</span>`}</div>
  <//>`;
}

function Settings() {
  const s = useApi('/config/settings');
  const [dirty, setDirty] = useState({});
  const [f, setF] = useState('');
  if (s.error) return html`<div class="note bad">${s.error}</div>`;
  if (!s.data) return html`<span class="spin"></span>`;
  const fl = f.toLowerCase();
  const val = (st) => (st.key in dirty ? dirty[st.key] : st.value);
  const save = () => act(() => post('/config/settings', { values: dirty }), 'Saved to config.yaml. Restart the server to apply.').then((r) => r && (setDirty({}), s.reload()));
  const n = Object.keys(dirty).length;
  return html`<div class="stack">
    <div class="row">
      <input type="search" class="grow" placeholder="Find a setting, e.g. PQ, pet, scroll" value=${f} onInput=${(e) => setF(e.target.value)} aria-label="Find setting" />
      ${n ? html`<button class="btn" onClick=${() => setDirty({})}>Discard</button>` : null}
      <button class="btn primary" disabled=${!n} onClick=${save}>Save ${n || ''} change${n === 1 ? '' : 's'}</button>
    </div>
    <div class="note info small">These are the <code>server:</code> options in config.yaml. Cosmic reads them at startup, so restart the server after saving. A backup of the previous file is kept for every save.</div>
    ${s.data.map((g) => {
      const list = g.settings.filter((st) => !fl || st.key.toLowerCase().includes(fl) || st.comment.toLowerCase().includes(fl));
      if (!list.length) return null;
      return html`<${Win} title=${g.name} flush>${list.map((st) => html`<div class=${'setting' + (st.key in dirty ? ' dirty' : '')}>
        <code>${st.key}</code>
        <span class="c">${st.comment}</span>
        <span>${st.secret ? html`<span class="muted small">edit in raw file</span>`
          : st.type === 'boolean' ? html`<button class=${'switch' + (val(st) ? ' on' : '')} role="switch" aria-checked=${!!val(st)} aria-label=${st.key} onClick=${() => setDirty({ ...dirty, [st.key]: !val(st) })}></button>`
          : html`<input type=${st.type === 'number' ? 'number' : 'text'} value=${val(st)} style=${st.type === 'number' ? 'width:130px' : 'width:220px'} aria-label=${st.key}
              onChange=${(e) => setDirty({ ...dirty, [st.key]: st.type === 'number' ? Number(e.target.value) : e.target.value })} />`}</span>
      </div>`)}<//>`;
    })}
  </div>`;
}

function RawConfig() {
  const c = useApi('/config/raw');
  const [text, setText] = useState(null);
  const [view, setView] = useState('');
  useEffect(() => { if (c.data && text === null) setText(c.data.text); }, [c.data]);
  if (c.error) return html`<div class="note bad">${c.error}</div>`;
  if (!c.data || text === null) return html`<span class="spin"></span>`;
  const save = () => act(() => api('/config/raw', { method: 'PUT', body: { text } }), 'config.yaml saved. Restart the server to apply.').then((r) => r && c.reload());
  const restore = async (name) => {
    const b = await api(`/config/backups/${encodeURIComponent(name)}`);
    if (await confirmBox('Load this backup into the editor?', `${name}. Nothing is saved until you press Save.`, 'Load backup')) { setText(b.text); toast('Backup loaded into the editor.'); }
  };
  const changed = text !== c.data.text;
  return html`<div class="grid g-side" style="grid-template-columns:minmax(0,1fr) 280px">
    <${Win} title="config.yaml" tools=${html`${changed ? html`<button class="btn sm" onClick=${() => setText(c.data.text)}>Revert</button>` : null}<button class="btn sm primary" disabled=${!changed} onClick=${save}>Save</button>`}>
      <textarea class="code" spellcheck="false" value=${text} onInput=${(e) => setText(e.target.value)} aria-label="config.yaml"></textarea>
    <//>
    <${Win} title="Backups" flush>
      ${c.data.backups.length ? html`<table class="tbl"><tbody>${c.data.backups.map((b) => html`<tr class="click" onClick=${() => restore(b)}><td class="small">${b.replace(/^config-|\.yaml$/g, '').replace(/T(\d\d)-(\d\d)-(\d\d)-\d+Z/, ' $1:$2:$3 UTC')}</td></tr>`)}</tbody></table>` : html`<div class="empty small">A backup is made every time the dashboard saves config.yaml.</div>`}
    <//>
  </div>`;
}

export function ServerPage({ route }) {
  const tab = route.query.tab || 'control';
  return html`<div class="stack">
    <div class="topbar"><h1>Server</h1></div>
    <div class="tabs" role="tablist">
      ${[['control', 'Control & logs'], ['settings', 'Settings'], ['raw', 'config.yaml']].map(([k, l]) => html`<button role="tab" class=${tab === k ? 'on' : ''} onClick=${() => setQuery({ tab: k })}>${l}</button>`)}
    </div>
    ${tab === 'control' ? html`<div class="grid g2" style="align-items:start"><${Controls} /><${Logs} /></div>` : tab === 'settings' ? html`<${Settings} />` : html`<${RawConfig} />`}
  </div>`;
}
