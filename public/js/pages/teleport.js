import { html, useState, useEffect, useApi, api, post, Win, act, toast, confirmBox } from '../lib.js';
import { CharPicker } from '../pickers.js';

const RECENT_KEY = 'mdash.teleport.recent';
const loadRecent = () => { try { return JSON.parse(localStorage.getItem(RECENT_KEY)) || []; } catch { return []; } };
const saveRecent = (m) => { try { localStorage.setItem(RECENT_KEY, JSON.stringify([m, ...loadRecent().filter((x) => x.id !== m.id)].slice(0, 8))); } catch { /* storage off */ } };
const mapLabel = (m) => (m.label && m.label !== m.name ? `${m.label} (${m.name})` : m.name || `Map ${m.id}`);

export function MapPicker({ onPick, placeholder = 'Search maps by name, e.g. "ant tunnel" or "henesys"' }) {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState([]);
  useEffect(() => {
    if (q.trim().length < 2) { setRows([]); return; }
    const t = setTimeout(() => api(`/db/maps?size=10&q=${encodeURIComponent(q.trim())}`).then((r) => setRows(r.rows), () => setRows([])), 200);
    return () => clearTimeout(t);
  }, [q]);
  return html`<div class="picker">
    <input type="search" value=${q} onInput=${(e) => setQ(e.target.value)} placeholder=${placeholder} aria-label="Search maps" />
    ${rows.length ? html`<ul class="picker-list">${rows.map((m) => html`<li><button type="button" onClick=${() => { onPick(m); setQ(''); setRows([]); }}>
        <span><b>${m.name || '(unnamed)'}</b> <span class="small muted">${m.street}</span></span>
        <span class="small muted" style="margin-left:auto">${m.region}${m.town ? ', town' : ''}${m.mobCount ? `, ${m.mobNames.slice(0, 2).join(', ')}` : ''}</span>
      </button></li>`)}</ul>` : q.trim().length >= 2 ? html`<div class="small muted" style="padding:4px 2px">No maps match.</div>` : null}
  </div>`;
}

function Who({ who, setWho, online }) {
  const add = (c) => setWho((w) => (w.some((x) => x.id === c.id) ? w : [...w, c]));
  const onlineNotPicked = (online || []).filter((p) => !who.some((w) => w.id === p.id));
  return html`<${Win} title="Who">
    <div class="stack" style="gap:10px">
      ${who.length ? html`<div class="tags">${who.map((c) => html`<span class=${'tag ' + (c.online ? 'good' : '')}>${c.name}${c.online ? '' : ' (offline)'}
          <button type="button" class="x" aria-label=${`Remove ${c.name}`} onClick=${() => setWho(who.filter((x) => x.id !== c.id))}>×</button></span>`)}
        <button class="btn sm ghost" onClick=${() => setWho([])}>Clear</button></div>`
        : html`<div class="small muted">Nobody picked yet.</div>`}
      <${CharPicker} onPick=${add} exclude=${who.map((w) => w.id)} placeholder="Add a character by name" />
      ${online ? html`<div class="stack" style="gap:6px">
        <div class="row"><b class="small">Online now (${online.length})</b><span class="grow"></span>
          ${onlineNotPicked.length ? html`<button class="btn sm" onClick=${() => setWho([...who, ...onlineNotPicked.map((p) => ({ ...p, online: true }))])}>Add everyone online</button>` : null}</div>
        ${onlineNotPicked.length ? html`<table class="tbl small"><tbody>${onlineNotPicked.slice(0, 40).map((p) => html`<tr class="click" onClick=${() => add({ ...p, online: true })}>
          <td><b>${p.name}</b> <span class="muted">Lv ${p.level} ${p.jobName}</span></td><td class="muted">${p.mapName}</td><td class="right"><span class="btn sm">Add</span></td></tr>`)}</tbody></table>`
          : html`<div class="small muted">${online.length ? 'Everyone online is already picked.' : 'Nobody is online.'}</div>`}
      </div>` : html`<div class="small muted">Offline characters can still be moved: they'll appear at the destination when they next log in.</div>`}
    </div>
  <//>`;
}

function Where({ dest, setDest, quick }) {
  const [recent, setRecent] = useState(loadRecent());
  useEffect(() => { const f = () => setRecent(loadRecent()); addEventListener('mdash:teleported', f); return () => removeEventListener('mdash:teleported', f); }, []);
  const toPlayer = async (c) => {
    const d = await api(`/characters/${c.id}`).catch((e) => { toast(e.message, true); return null; });
    if (!d) return;
    const mapId = d.online?.mapId ?? d.character.map;
    setDest({ id: mapId, name: d.online?.mapName || d.character.mapName, via: c.name });
  };
  return html`<${Win} title="Where">
    <div class="stack" style="gap:12px">
      ${dest ? html`<div class="dest"><span class="small muted">Destination</span><b>${mapLabel(dest)}</b>
          <span class="small muted">${dest.via ? `where ${dest.via} is right now` : dest.street && dest.street !== dest.name ? dest.street : ''}</span>
          <button class="btn sm ghost" onClick=${() => setDest(null)}>Change</button></div>` : null}
      <${MapPicker} onPick=${setDest} />
      <div class="field"><span>Or go to where another player is</span><${CharPicker} onPick=${toPlayer} placeholder="Find a player" /></div>
      ${recent.length ? html`<div class="field"><span>Recently used</span><div class="dest-grid">${recent.map((m) => html`<button class=${'btn sm' + (dest?.id === m.id ? ' primary' : '')} onClick=${() => setDest(m)}>${m.label || m.name}</button>`)}</div></div>` : null}
      ${(quick || []).map((g) => html`<div class="field"><span>${g.group}</span><div class="dest-grid">${g.maps.map((m) => html`<button class=${'btn sm' + (dest?.id === m.id ? ' primary' : '')} title=${`${m.street}: ${m.name}`} onClick=${() => setDest(m)}>${m.label}</button>`)}</div></div>`)}
    </div>
  <//>`;
}

export function Teleport({ route }) {
  const [who, setWho] = useState([]);
  const [dest, setDest] = useState(null);
  const [message, setMessage] = useState('');
  const [results, setResults] = useState(null);
  const [busy, setBusy] = useState(false);
  const quick = useApi('/teleport/meta');
  const onl = useApi('/online', [], { interval: 15000 });
  const online = onl.data?.source === 'live' ? onl.data.players : null;

  // preselect from #/teleport?char=ID
  useEffect(() => {
    const id = +route.query.char;
    if (!id || who.some((w) => w.id === id)) return;
    api(`/characters/${id}`).then((d) => setWho((w) => [...w, { id, name: d.character.name, level: d.character.level, jobName: d.character.jobName, online: !!d.online }]), () => {});
  }, [route.query.char]);
  // keep the online flags fresh
  const liveIds = new Set((online || []).map((p) => p.id));
  const whoShown = who.map((w) => ({ ...w, online: online ? liveIds.has(w.id) : w.online }));

  const go = async () => {
    const n = whoShown.length;
    const offline = whoShown.filter((w) => !w.online).length;
    const ok = await confirmBox(`Teleport ${n === 1 ? whoShown[0].name : `${n} characters`}?`,
      `To ${mapLabel(dest)}.${offline ? ` ${offline === n ? (n === 1 ? 'They are' : 'They are all') : `${offline} of them are`} offline and will appear there at next login.` : ''}`, 'Teleport');
    if (!ok) return;
    setBusy(true);
    const r = await act(() => post('/teleport', { charIds: whoShown.map((w) => w.id), mapId: dest.id, message }));
    setBusy(false);
    if (!r) return;
    setResults(r);
    saveRecent({ id: dest.id, name: dest.name, label: dest.label, street: dest.street });
    dispatchEvent(new Event('mdash:teleported'));
    const good = r.results.filter((x) => x.ok).length;
    toast(good === r.results.length ? `Teleported ${good} to ${r.map.name}.` : `${good} of ${r.results.length} teleported. See the details below.`, good !== r.results.length);
    onl.reload();
  };

  return html`<div class="stack">
    <div class="topbar"><h1>Teleport</h1><span class="sub">Move players to any map by name</span></div>
    <div class="grid g2" style="align-items:start">
      <${Who} who=${whoShown} setWho=${setWho} online=${online} />
      <${Where} dest=${dest} setDest=${setDest} quick=${quick.data} />
    </div>
    <section class="win go-bar">
      <div class="body row">
        <div class="grow">
          ${whoShown.length && dest ? html`<b>${whoShown.length === 1 ? whoShown[0].name : `${whoShown.length} characters`}</b> to <b>${mapLabel(dest)}</b>`
            : html`<span class="muted">${!whoShown.length ? 'Pick who to move' : 'Pick a destination'}</span>`}
          <input type="text" maxlength="120" value=${message} onInput=${(e) => setMessage(e.target.value)} placeholder="Optional message shown to them in game" style="display:block;width:100%;margin-top:8px" aria-label="Message to players" />
        </div>
        <button class="btn primary" style="font-size:17px;padding:10px 22px" disabled=${!whoShown.length || !dest || busy} onClick=${go}>${busy ? 'Teleporting…' : 'Teleport'}</button>
      </div>
    </section>
    ${results ? html`<${Win} title=${`Last teleport: ${results.map.name}`} flush>
      <table class="tbl"><tbody>${results.results.map((x) => html`<tr><td><b>${x.name}</b></td>
        <td>${x.ok ? (x.how === 'live' ? html`<span class="tag good">moved now</span>` : html`<span class="tag">arrives at next login</span>`) : html`<span class="tag bad">not moved</span> <span class="small">${x.error}</span>`}</td></tr>`)}</tbody></table>
    <//>` : null}
  </div>`;
}
