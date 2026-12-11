import { html, useState, useEffect, useApi, Win, post, act, toast } from '../lib.js';

const FLAGS = [[0, 'None'], [1, 'Event'], [2, 'New'], [3, 'Hot']];
const NOTICE_TYPES = [[6, 'Blue chat line'], [5, 'Pink chat line'], [0, '[Notice] chat line'], [1, 'Popup box']];
const RATES = [['exp', 'EXP', 'exp_rate', 'expRate'], ['meso', 'Meso', 'meso_rate', 'mesoRate'], ['drop', 'Drop', 'drop_rate', 'dropRate'], ['bossDrop', 'Boss drop', 'boss_drop_rate', 'bossDropRate'], ['quest', 'Quest', 'quest_rate', 'questRate']];

function liveResult(r, what) {
  if (r.live === true) toast(`${what} applied in game${r.saved ? ' and saved to config.yaml' : ''}.`);
  else if (r.live) toast(`${what} saved to config.yaml, but not applied live: ${r.live}`, true);
  else if (r.saved) toast(`${what} saved to config.yaml. It takes effect on the next restart.`);
}

function Motd({ w }) {
  const current = w.live?.serverMessage ?? w.config.server_message ?? '';
  const [msg, setMsg] = useState(current);
  const [live, setLive] = useState(true);
  const [persist, setPersist] = useState(true);
  useEffect(() => setMsg(current), [current]);
  const save = () => act(() => post(`/worlds/${w.config.id}/motd`, { message: msg, live, persist })).then((r) => r && (liveResult(r, 'Message'), dispatchEvent(new Event('mdash:worlds'))));
  return html`<${Win} title="Scrolling message (MotD)">
    <div class="stack">
      <div class="motd-preview" aria-label="Preview"><span>${msg || ' '}</span></div>
      <input type="text" value=${msg} maxlength="200" onInput=${(e) => setMsg(e.target.value)} placeholder="Shown in the yellow scrolling bar at the top of the game" />
      <div class="row">
        <label class="check"><input type="checkbox" checked=${live} onChange=${(e) => setLive(e.target.checked)} />Apply now in game</label>
        <label class="check"><input type="checkbox" checked=${persist} onChange=${(e) => setPersist(e.target.checked)} />Keep after restart</label>
        <span class="grow"></span>
        <button class="btn" onClick=${() => setMsg('')}>Clear</button>
        <button class="btn primary" disabled=${!live && !persist} onClick=${save}>Update message</button>
      </div>
      ${!w.live ? html`<div class="note info small">The game server isn't connected, so this only saves to config.yaml for the next start.</div>` : null}
    </div>
  <//>`;
}

function Rates({ w }) {
  const init = () => Object.fromEntries(RATES.map(([k, , ck, lk]) => [k, w.live?.[lk] ?? w.config[ck] ?? 1]));
  const [v, setV] = useState(init);
  const [announce, setAnnounce] = useState(true);
  const [persist, setPersist] = useState(true);
  useEffect(() => setV(init()), [w]);
  const save = () => act(() => post(`/worlds/${w.config.id}/rates`, { ...v, announce, persist, live: true })).then((r) => r && (liveResult(r, 'Rates'), dispatchEvent(new Event('mdash:worlds'))));
  return html`<${Win} title="Rates">
    <div class="stack">
      <div class="row" style="gap:14px;align-items:flex-start">
        ${RATES.map(([k, label, ck]) => html`<label class="field">${label}
          <span class="row" style="gap:4px"><input type="number" min="1" max="10000" value=${v[k]} onInput=${(e) => setV({ ...v, [k]: e.target.value })} style="width:76px" />x</span>
          ${w.config[ck] !== undefined && w.live && w.live[RATES.find((r) => r[0] === k)[3]] !== w.config[ck] ? html`<span class="small muted">config: ${w.config[ck]}x</span>` : null}
        </label>`)}
      </div>
      <div class="row">
        <label class="check"><input type="checkbox" checked=${announce} onChange=${(e) => setAnnounce(e.target.checked)} />Announce the change to players</label>
        <label class="check"><input type="checkbox" checked=${persist} onChange=${(e) => setPersist(e.target.checked)} />Keep after restart</label>
        <span class="grow"></span>
        <button class="btn primary" onClick=${save}>Apply rates</button>
      </div>
      <p class="small muted" style="margin:0">Quest rate only matters when <code>USE_QUEST_RATE</code> is on. Boss drop rate replaces the drop rate for bosses.</p>
    </div>
  <//>`;
}

function Listing({ w }) {
  const [flag, setFlag] = useState(w.live?.flag ?? w.config.flag ?? 0);
  const [ev, setEv] = useState(w.config.event_message ?? '');
  const [rec, setRec] = useState(w.config.why_am_i_recommended ?? '');
  const save = () => act(() => post(`/worlds/${w.config.id}/listing`, { flag, eventMessage: ev, recommended: rec })).then((r) => r && liveResult(r, 'World listing'));
  return html`<${Win} title="World select screen">
    <div class="stack">
      <div class="row"><span class="small" style="font-weight:700;color:var(--ink-2)">Badge</span>
        <div class="seg" role="group">${FLAGS.map(([f, l]) => html`<button class=${flag === f ? 'on' : ''} onClick=${() => setFlag(f)}>${l}</button>`)}</div>
      </div>
      <label class="field">Event message (world select bubble)<input type="text" value=${ev} maxlength="100" onInput=${(e) => setEv(e.target.value)} /></label>
      <label class="field">Why this world is recommended<input type="text" value=${rec} maxlength="100" onInput=${(e) => setRec(e.target.value)} /></label>
      <div class="row"><span class="small muted grow">The badge changes live. The two messages are read at startup.</span><button class="btn primary" onClick=${save}>Save listing</button></div>
    </div>
  <//>`;
}

export function Notice({ worldId = -1 }) {
  const [msg, setMsg] = useState('');
  const [type, setType] = useState(6);
  const send = () => act(() => post('/notice', { world: worldId, type, message: msg }), 'Notice sent.').then((r) => r && setMsg(''));
  return html`<${Win} title="Broadcast a notice">
    <form class="stack" onSubmit=${(e) => { e.preventDefault(); send(); }}>
      <textarea rows="2" maxlength="300" value=${msg} onInput=${(e) => setMsg(e.target.value)} placeholder="Message to every online player"></textarea>
      <div class="row">
        <select value=${type} onChange=${(e) => setType(+e.target.value)} aria-label="Notice style">${NOTICE_TYPES.map(([t, l]) => html`<option value=${t}>${l}</option>`)}</select>
        <span class="grow"></span>
        <button class="btn primary" disabled=${!msg.trim()}>Send notice</button>
      </div>
    </form>
  <//>`;
}

export function World() {
  const ws = useApi('/worlds');
  useEffect(() => { const f = () => ws.reload(); addEventListener('mdash:worlds', f); return () => removeEventListener('mdash:worlds', f); }, []);
  const [sel, setSel] = useState(0);
  if (ws.error) return html`<div class="note bad">${ws.error}</div>`;
  if (!ws.data) return html`<span class="spin"></span>`;
  const w = ws.data[sel] ?? ws.data[0];
  if (!w) return html`<div class="note warn">No worlds are defined in config.yaml.</div>`;
  return html`<div class="stack">
    <div class="topbar"><h1>World & MotD</h1>
      ${ws.data.length > 1 ? html`<div class="seg">${ws.data.map((x, i) => html`<button class=${i === sel ? 'on' : ''} onClick=${() => setSel(i)}>${x.live?.name ?? 'World ' + x.config.id}</button>`)}</div>` : html`<span class="sub">${w.live?.name ?? 'World ' + w.config.id}, ${w.config.channels} channels</span>`}
    </div>
    <div class="grid g2">
      <div class="stack"><${Motd} w=${w} key=${'m' + sel} /><${Notice} worldId=${w.config.id} /></div>
      <div class="stack"><${Rates} w=${w} key=${'r' + sel} /><${Listing} w=${w} key=${'l' + sel} /></div>
    </div>
  </div>`;
}
