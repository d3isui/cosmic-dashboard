import { GmSelect } from './staff.js';
import { html, useState, useEffect, useApi, Win, Pager, Th, Sprite, post, act, fmt, ago, setQuery, confirmBox, CLASS_LIST, Debounced } from '../lib.js';

export function kick(name, after) {
  return confirmBox(`Kick ${name}?`, 'They are disconnected right away. Their progress is saved by the server as they leave.', 'Kick', true)
    .then((ok) => ok && act(() => post(`/online/${encodeURIComponent(name)}/kick`), `${name} was disconnected.`).then(after));
}

function Online() {
  const o = useApi('/online', [], { interval: 10000 });
  if (o.error) return html`<div class="note bad">${o.error}</div>`;
  if (!o.data) return html`<span class="spin"></span>`;
  if (o.data.source === 'none') return html`<div class="note warn">The live player list needs the game server's admin API. Start the server (rebuilt with the admin API) to see who is online.</div>`;
  const list = o.data.players;
  return html`<${Win} title=${`Online now (${list.length})`} flush>
    ${list.length ? html`<div class="scroll-x"><table class="tbl">
      <thead><tr><th>Character</th><th>Job</th><th class="right">Level</th><th>Location</th><th class="right">Ch</th><th></th></tr></thead>
      <tbody>${list.map((p) => html`<tr>
        <td><a href=${`#/players?tab=all&char=${p.id}`}><b>${p.name}</b></a> ${p.gm ? html`<span class="tag gm">GM ${p.gm}</span>` : null} ${p.hidden ? html`<span class="tag">hidden</span>` : null}</td>
        <td>${p.jobName}</td><td class="right num">${p.level}</td>
        <td><a href=${`#/db/maps?id=${p.mapId}`}>${p.mapName || p.mapId}</a></td>
        <td class="right num">${p.channel}</td>
        <td class="right nowrap"><a class="btn sm" href=${`#/teleport?char=${p.id}`}>Teleport</a> <button class="btn sm" onClick=${() => kick(p.name, o.reload)}>Kick</button></td>
      </tr>`)}</tbody></table></div>` : html`<div class="empty">Nobody is online right now.</div>`}
  <//>`;
}

function Inventory({ inv }) {
  const order = ['Equipped', 'Equip', 'Use', 'Setup', 'Etc', 'Cash'];
  const [tab, setTab] = useState('Equipped');
  const items = inv[tab] || [];
  return html`<div class="stack" style="gap:8px">
    <div class="seg">${order.map((k) => html`<button class=${tab === k ? 'on' : ''} onClick=${() => setTab(k)}>${k} <span class="small">${inv[k]?.length ?? 0}</span></button>`)}</div>
    ${items.length ? html`<table class="tbl"><tbody>${items.map((i) => html`<tr>
      <td style="width:46px"><${Sprite} kind=${i.kind || 'items'} id=${i.itemid} /></td>
      <td><a href=${`#/db/${i.kind || 'items'}?id=${i.itemid}`}>${i.name}</a>
        ${i.elevel !== null && i.elevel !== undefined ? html`<div class="small muted">${[i.str && `STR +${i.str}`, i.dex && `DEX +${i.dex}`, i.int && `INT +${i.int}`, i.luk && `LUK +${i.luk}`, i.watk && `ATT +${i.watk}`, i.matk && `M.ATT +${i.matk}`, `${i.upgradeslots} slots left`].filter(Boolean).join(', ')}</div>` : null}</td>
      <td class="right num">${i.quantity > 1 ? '×' + fmt(i.quantity) : ''}</td></tr>`)}</tbody></table>` : html`<div class="empty small">Empty.</div>`}
  </div>`;
}

function CharEdit({ c, onSaved }) {
  const [v, setV] = useState({});
  const f = (k, label, w = 110) => html`<label class="field">${label}<input type="number" style=${`width:${w}px`} placeholder=${String(c[k])} value=${v[k] ?? ''} onInput=${(e) => setV({ ...v, [k]: e.target.value })} /></label>`;
  const save = () => act(() => post(`/characters/${c.id}/edit`, v), 'Character updated.').then((r) => r && (setV({}), onSaved()));
  return html`<div class="stack" style="gap:10px">
    <div class="row" style="align-items:flex-end">${f('level', 'Level', 80)}${f('job', 'Job ID', 90)}${f('fame', 'Fame', 90)}${f('meso', 'Mesos', 130)}${f('ap', 'AP', 80)}</div>
    <div class="row"><span class="grow"></span><button class="btn primary" disabled=${!Object.values(v).some((x) => x !== '')} onClick=${save}>Save changes</button></div>
    <p class="small muted" style="margin:0">Changes only stick while the character is offline. To move them somewhere, use Teleport above.</p>
  </div>`;
}

function CharacterPanel({ id, onClose }) {
  const d = useApi(`/characters/${id}`, [id]);
  if (d.error) return html`<div class="note bad">${d.error}</div>`;
  if (!d.data || d.dataPath !== `/characters/${id}`) return html`<${Win} title="Character"><span class="spin"></span><//>`;
  const { character: c, inventory, skills, online } = d.data;
  return html`<${Win} title=${c.name} tools=${html`<button class="btn sm" onClick=${onClose}>Close</button>`}>
    <div class="stack">
      <div class="row">
        ${online ? html`<span class="lamp up"><i></i>Online, channel ${online.channel}</span>` : html`<span class="lamp"><i></i>Offline</span>`}
        ${c.gm ? html`<span class="tag gm">GM ${c.gm}</span>` : null}${c.banned ? html`<span class="tag bad">Account banned</span>` : null}
        <span class="grow"></span>
        ${online ? html`<button class="btn sm danger" onClick=${() => kick(c.name, d.reload)}>Kick</button>` : null}
      </div>
      <dl class="kv">
        <dt>Level / job</dt><dd>${c.level} ${c.jobName} <span class="muted">(${c.job})</span></dd>
        <dt>GM level</dt><dd><${GmSelect} c=${c} after=${d.reload} /> <span class="small muted">${online ? 'applies instantly' : 'applies at next login'}</span></dd>
        <dt>Account</dt><dd><a href=${`#/accounts?id=${c.accountid}`}>${c.account}</a></dd>
        <dt>Location</dt><dd><a href=${`#/db/maps?id=${online?.mapId ?? c.map}`}>${online?.mapName || c.mapName}</a> <a class="btn sm" href=${`#/teleport?char=${c.id}`}>Teleport…</a></dd>
        <dt>Stats</dt><dd class="num">STR ${c.str}, DEX ${c.dex}, INT ${c.int}, LUK ${c.luk}, HP ${fmt(c.maxhp)}, MP ${fmt(c.maxmp)}</dd>
        <dt>Mesos</dt><dd class="meso num">${fmt(c.meso)}</dd>
        <dt>Fame</dt><dd class="num">${c.fame}</dd>
        <dt>Guild</dt><dd>${c.guild || '–'}</dd>
        <dt>Created</dt><dd>${ago(c.createdate)}</dd>
      </dl>
      <h3 style="margin:6px 0 0;font:700 16px var(--display)">Inventory</h3>
      <${Inventory} inv=${inventory} />
      ${skills.length ? html`<details><summary style="cursor:pointer;font-weight:700">Skills (${skills.length})</summary>
        <div class="small" style="columns:2;margin-top:6px">${skills.map((s) => html`<div>${s.name} <span class="muted">${s.skilllevel}${s.masterlevel ? '/' + s.masterlevel : ''}</span></div>`)}</div></details>` : null}
      <h3 style="margin:6px 0 0;font:700 16px var(--display)">Edit</h3>
      <${CharEdit} c=${c} onSaved=${d.reload} />
    </div>
  <//>`;
}

function AllCharacters({ q }) {
  const params = new URLSearchParams(Object.entries({ q: q.q, class: q.class, minLevel: q.minLevel, maxLevel: q.maxLevel, gm: q.gm, sort: q.sort, dir: q.dir, page: q.page }).filter(([, v]) => v)).toString();
  const r = useApi('/characters?' + params, [params]);
  const set = (patch) => setQuery({ ...q, page: '', ...patch });
  const sel = q.char ? +q.char : null;
  return html`<div class=${sel ? 'grid g-side' : ''} style=${sel ? 'grid-template-columns:minmax(0,1fr) 440px;align-items:start' : ''}>
    <${Win} title="All characters" flush>
      <div class="searchbar" style="padding:12px">
        <${Debounced} class="q" type="search" placeholder="Name or ID" value=${q.q} onChange=${(v) => set({ q: v })} aria-label="Search characters" />
        <select value=${q.class || ''} onChange=${(e) => set({ class: e.target.value })} aria-label="Class"><option value="">All classes</option>${CLASS_LIST.map((c) => html`<option selected=${q.class === c}>${c}</option>`)}</select>
        <input type="number" placeholder="Min Lv" value=${q.minLevel || ''} onChange=${(e) => set({ minLevel: e.target.value })} aria-label="Minimum level" />
        <input type="number" placeholder="Max Lv" value=${q.maxLevel || ''} onChange=${(e) => set({ maxLevel: e.target.value })} aria-label="Maximum level" />
        <select value=${q.gm || ''} onChange=${(e) => set({ gm: e.target.value })} aria-label="GM filter"><option value="">Players and GMs</option><option value="no">Players only</option><option value="yes">GMs only</option></select>
      </div>
      ${r.error ? html`<div class="note bad" style="margin:12px">${r.error}</div>` : null}
      <div class="scroll-x"><table class="tbl">
        <thead><tr>
          <${Th} label="Name" k="name" sort=${q.sort} dir=${q.dir} onSort=${(s, d) => set({ sort: s, dir: d })} />
          <${Th} label="Level" k="level" sort=${q.sort || 'level'} dir=${q.dir || 'desc'} onSort=${(s, d) => set({ sort: s, dir: d })} right />
          <th>Job</th>
          <${Th} label="Fame" k="fame" sort=${q.sort} dir=${q.dir} onSort=${(s, d) => set({ sort: s, dir: d })} right />
          <${Th} label="Mesos" k="meso" sort=${q.sort} dir=${q.dir} onSort=${(s, d) => set({ sort: s, dir: d })} right />
          <th>Guild</th><th>Account</th>
        </tr></thead>
        <tbody>${(r.data?.rows || []).map((c) => html`<tr class=${'click' + (sel === c.id ? ' sel' : '')} onClick=${() => set({ char: c.id, page: q.page })}>
          <td><b>${c.name}</b> ${c.online ? html`<span class="tag good">online</span>` : null} ${c.gm ? html`<span class="tag gm">GM</span>` : null} ${c.banned ? html`<span class="tag bad">banned</span>` : null}</td>
          <td class="right num">${c.level}</td><td>${c.jobName}</td><td class="right num">${c.fame}</td><td class="right num meso">${fmt(c.meso)}</td>
          <td>${c.guild || ''}</td><td class="muted">${c.account}</td></tr>`)}</tbody>
      </table></div>
      ${r.data ? html`<${Pager} page=${r.data.page} size=${50} total=${r.data.total} onPage=${(p) => setQuery({ ...q, page: p })} />` : html`<div class="empty"><span class="spin"></span></div>`}
    <//>
    ${sel ? html`<${CharacterPanel} id=${sel} onClose=${() => setQuery({ ...q, char: '' })} />` : null}
  </div>`;
}

export function Players({ route }) {
  const q = route.query;
  const tab = q.tab || 'online';
  return html`<div class="stack">
    <div class="topbar"><h1>Players</h1></div>
    <div class="tabs" role="tablist">
      <button role="tab" class=${tab === 'online' ? 'on' : ''} onClick=${() => setQuery({ tab: 'online' })}>Online now</button>
      <button role="tab" class=${tab === 'all' ? 'on' : ''} onClick=${() => setQuery({ tab: 'all' })}>All characters</button>
    </div>
    ${tab === 'online' ? html`<${Online} />` : html`<${AllCharacters} q=${q} />`}
  </div>`;
}
