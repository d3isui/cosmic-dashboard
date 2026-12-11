import { html, useState, useEffect, useApi, api, post, Win, Modal, act, fmt, setQuery, confirmBox } from '../lib.js';
import { CharPicker } from '../pickers.js';

const NAME_RE = /^[A-Za-z]{3,12}$/;
const nameHint = (n) => (!n ? '' : NAME_RE.test(n) ? '' : n.length < 3 || n.length > 12 ? '3 to 12 letters.' : 'Letters only: no spaces, digits or symbols.');

function CreateGuild({ onClose, onDone }) {
  const [name, setName] = useState('');
  const [leader, setLeader] = useState(null);
  const [members, setMembers] = useState([]);
  const [capacity, setCapacity] = useState(30);
  const [gp, setGp] = useState(0);
  const [notice, setNotice] = useState('');
  const chosen = [leader?.id, ...members.map((m) => m.id)].filter(Boolean);
  const problems = [leader, ...members].filter(Boolean).filter((c) => c.guild || c.online);
  const save = (e) => {
    e.preventDefault();
    act(() => post('/guilds', { name, leaderId: leader.id, memberIds: members.map((m) => m.id), capacity, gp, notice }), `${name} created.`).then((r) => r && (onDone(r.id), onClose()));
  };
  const flag = (c) => (c.online ? 'online, must log out first' : c.guild ? `already in ${c.guild}` : '');
  return html`<${Modal} title="Create a guild" onClose=${onClose}>
    <form class="stack" onSubmit=${save}>
      <label class="field">Guild name<input type="text" value=${name} maxlength="12" onInput=${(e) => setName(e.target.value)} autofocus />
        ${nameHint(name) ? html`<span class="small" style="color:var(--bad)">${nameHint(name)}</span>` : html`<span class="small muted">3 to 12 letters, as the game client requires.</span>`}</label>
      <div class="field"><span>Leader</span>
        ${leader ? html`<div class="row"><b>${leader.name}</b><span class="small muted">Lv ${leader.level} ${leader.jobName}</span>${flag(leader) ? html`<span class="tag bad">${flag(leader)}</span>` : null}<span class="grow"></span><button type="button" class="btn sm ghost" onClick=${() => setLeader(null)}>Change</button></div>`
          : html`<${CharPicker} onPick=${setLeader} exclude=${chosen} placeholder="Find the guild master" />`}
      </div>
      <div class="field"><span>Starting members <span class="muted">(optional)</span></span>
        ${members.length ? html`<div class="tags" style="margin-bottom:6px">${members.map((m) => html`<span class=${'tag ' + (flag(m) ? 'bad' : '')} title=${flag(m)}>${m.name}${flag(m) ? ` (${flag(m)})` : ''} <button type="button" class="x" aria-label=${`Remove ${m.name}`} onClick=${() => setMembers(members.filter((x) => x.id !== m.id))}>×</button></span>`)}</div>` : null}
        <${CharPicker} onPick=${(c) => setMembers([...members, c])} exclude=${chosen} placeholder="Add a member" />
      </div>
      <div class="row" style="align-items:flex-end">
        <label class="field">Capacity<input type="number" min="1" max="200" value=${capacity} onInput=${(e) => setCapacity(+e.target.value)} style="width:90px" /></label>
        <label class="field">Starting GP<input type="number" min="0" value=${gp} onInput=${(e) => setGp(+e.target.value)} style="width:120px" /></label>
      </div>
      <label class="field"><span>Guild notice <span class="muted">(optional)</span></span><input type="text" maxlength="100" value=${notice} onInput=${(e) => setNotice(e.target.value)} /></label>
      ${problems.length ? html`<div class="note warn small">${problems.map((c) => c.name).join(', ')} can't be added right now: ${problems.map(flag).join('; ')}.</div>` : null}
      <p class="small muted" style="margin:0">This skips the in-game requirements (the 1.5M meso fee and gathering a party). Everyone you add must be offline.</p>
      <div class="row" style="justify-content:flex-end"><button type="button" class="btn" onClick=${onClose}>Cancel</button><button class="btn primary" disabled=${!NAME_RE.test(name) || !leader || problems.length || members.length + 1 > capacity}>Create guild</button></div>
    </form>
  <//>`;
}

function GuildPanel({ id, onClose, onChanged }) {
  const d = useApi(`/guilds/${id}`, [id]);
  const [f, setF] = useState(null);
  useEffect(() => { if (d.data?.guild) { const g = d.data.guild; setF({ name: g.name, notice: g.notice ?? '', capacity: g.capacity, gp: g.gp, titles: [...g.titles] }); } }, [d.data]);
  if (d.error) return html`<div class="note bad">${d.error}</div>`;
  if (!d.data || d.dataPath !== `/guilds/${id}` || !f) return html`<${Win} title="Guild"><span class="spin"></span><//>`;
  const { guild: g, members, editable, serverMode } = d.data;
  const refresh = () => { d.reload(); onChanged(); };
  const titleOf = (r) => g.titles[r - 1] || `Rank ${r}`;
  const online = members.filter((m) => m.online);
  const dirty = f.name !== g.name || f.notice !== (g.notice ?? '') || +f.capacity !== g.capacity || +f.gp !== g.gp || f.titles.some((t, i) => t !== g.titles[i]);
  const save = () => act(() => post(`/guilds/${id}/edit`, { name: f.name, notice: f.notice, capacity: f.capacity, gp: f.gp, titles: f.titles }), 'Guild saved.').then((r) => r && refresh());
  const rank = (m, r) => act(() => post(`/guilds/${id}/members/${m.id}/rank`, { rank: r }), `${m.name} is now ${titleOf(r)}.`).then((x) => x && refresh());
  const leader = (m) => confirmBox(`Make ${m.name} the guild master?`, `${members.find((x) => x.id === g.leader)?.name ?? 'The current master'} becomes ${titleOf(2)}.`, 'Make master').then((ok) => ok && act(() => post(`/guilds/${id}/leader`, { charId: m.id }), `${m.name} now leads ${g.name}.`).then((x) => x && refresh()));
  const remove = (m) => confirmBox(`Remove ${m.name} from ${g.name}?`, 'They keep their character and items, just without a guild.', 'Remove', true).then((ok) => ok && act(() => api(`/guilds/${id}/members/${m.id}`, { method: 'DELETE', body: {} }), `${m.name} was removed.`).then((x) => x && refresh()));
  const add = (c) => act(() => post(`/guilds/${id}/members`, { charId: c.id }), `${c.name} joined ${g.name}.`).then((x) => x && refresh());
  const disband = () => confirmBox(`Disband ${g.name}?`, `All ${members.length} members are removed, and the guild, its GP and its bulletin board are deleted. This can't be undone.`, 'Disband guild', true)
    .then((ok) => ok && act(() => api(`/guilds/${id}`, { method: 'DELETE', body: {} }), `${g.name} was disbanded.`).then((x) => x && (onClose(), onChanged())));

  return html`<${Win} title=${g.name} tools=${html`<button class="btn sm" onClick=${onClose}>Close</button>`}>
    <div class="stack">
      ${online.length ? html`<div class="note warn">${online.map((m) => m.name).join(', ')} ${online.length === 1 ? 'is' : 'are'} online. The game saves guild data from memory, so edits are locked until every member logs out (or you kick them).</div>`
        : serverMode === 'blind' ? html`<div class="note warn">The game server is running but its admin API isn't reachable, so the dashboard can't check who is online. Edits are locked until it connects.</div>` : null}
      ${g.allianceId ? html`<div class="note info small">This guild is in an alliance. Change its leader or disband it in game.</div>` : null}
      <fieldset disabled=${!editable} style="border:0;padding:0;margin:0" class="stack">
        <div class="row" style="align-items:flex-end">
          <label class="field grow">Name<input type="text" maxlength="12" value=${f.name} onInput=${(e) => setF({ ...f, name: e.target.value })} />${f.name !== g.name && nameHint(f.name) ? html`<span class="small" style="color:var(--bad)">${nameHint(f.name)}</span>` : null}</label>
          <label class="field">Capacity<input type="number" min=${members.length} max="200" value=${f.capacity} onInput=${(e) => setF({ ...f, capacity: e.target.value })} style="width:80px" /></label>
          <label class="field">GP<input type="number" min="0" value=${f.gp} onInput=${(e) => setF({ ...f, gp: e.target.value })} style="width:110px" /></label>
        </div>
        <label class="field">Notice<input type="text" maxlength="100" value=${f.notice} onInput=${(e) => setF({ ...f, notice: e.target.value })} /></label>
        <div class="field"><span>Rank titles</span><div class="row" style="gap:6px">${f.titles.map((t, i) => html`<input type="text" maxlength="12" value=${t} aria-label=${`Rank ${i + 1} title`} style="width:92px" onInput=${(e) => { const ts = [...f.titles]; ts[i] = e.target.value; setF({ ...f, titles: ts }); }} />`)}</div></div>
        <div class="row" style="justify-content:flex-end"><button class="btn primary" disabled=${!dirty || (f.name !== g.name && !!nameHint(f.name))} onClick=${save}>Save guild</button></div>

        <h3 style="margin:4px 0 0;font:700 16px var(--display)">Members (${members.length}/${g.capacity})</h3>
        <table class="tbl"><tbody>${members.map((m) => html`<tr>
          <td><a href=${`#/players?tab=all&char=${m.id}`}><b>${m.name}</b></a> ${m.online ? html`<span class="tag good">online</span>` : null}<div class="small muted">Lv ${m.level} ${m.jobName}</div></td>
          <td>${m.id === g.leader ? html`<span class="tag warn">${titleOf(1)}</span>`
            : html`<select aria-label=${`Rank for ${m.name}`} onChange=${(e) => rank(m, +e.target.value)}>${[2, 3, 4, 5].map((r) => html`<option value=${r} selected=${m.guildrank === r}>${titleOf(r)}</option>`)}</select>`}</td>
          <td class="right nowrap">${m.id === g.leader ? null : html`${g.allianceId ? null : html`<button class="btn sm" onClick=${() => leader(m)}>Make master</button> `}<button class="btn sm" onClick=${() => remove(m)}>Remove</button>`}</td>
        </tr>`)}</tbody></table>
        ${members.length < g.capacity ? html`<${CharPicker} onPick=${add} exclude=${members.map((m) => m.id)} placeholder="Add a member" note=${(c) => (c.online ? 'online' : c.guild ? `in ${c.guild}` : '')} />` : html`<div class="small muted">The guild is full. Raise its capacity to add members.</div>`}
        ${g.allianceId ? null : html`<div style="border-top:1px solid #d3dfeb;padding-top:12px"><button class="btn danger" onClick=${disband}>Disband guild</button></div>`}
      </fieldset>
    </div>
  <//>`;
}

export function Guilds({ route }) {
  const q = route.query;
  const list = useApi('/guilds');
  const [creating, setCreating] = useState(false);
  const [filter, setFilter] = useState('');
  const sel = q.id ? +q.id : null;
  const rows = (list.data || []).filter((g) => !filter || g.name.toLowerCase().includes(filter.toLowerCase()) || (g.leader || '').toLowerCase().includes(filter.toLowerCase()));
  return html`<div class="stack">
    <div class="topbar"><h1>Guilds</h1><span class="sub">${list.data ? `${list.data.length} guild${list.data.length === 1 ? '' : 's'}` : ''}</span><span class="grow"></span><button class="btn primary" onClick=${() => setCreating(true)}>Create guild</button></div>
    <div class=${sel ? 'grid g-side' : ''} style=${sel ? 'grid-template-columns:minmax(0,1fr) 520px;align-items:start' : ''}>
      <${Win} title="All guilds" flush>
        <div class="searchbar" style="padding:12px"><input class="q" type="search" placeholder="Guild or leader name" value=${filter} onInput=${(e) => setFilter(e.target.value)} aria-label="Filter guilds" /></div>
        ${list.error ? html`<div class="note bad" style="margin:12px">${list.error}</div>` : null}
        <table class="tbl"><thead><tr><th>Guild</th><th>Master</th><th class="right">Members</th><th class="right">Online</th><th class="right">GP</th></tr></thead>
          <tbody>${rows.map((g) => html`<tr class=${'click' + (sel === g.id ? ' sel' : '')} onClick=${() => setQuery({ id: g.id })}>
            <td><b>${g.name}</b> ${g.allianceId ? html`<span class="tag">alliance</span>` : null}<div class="small muted">${g.notice || ''}</div></td>
            <td>${g.leader || html`<span class="muted">none</span>`}</td><td class="right num">${g.members}/${g.capacity}</td>
            <td class="right num">${g.online ? html`<span class="tag good">${g.online}</span>` : ''}</td><td class="right num">${fmt(g.gp)}</td></tr>`)}</tbody></table>
        ${list.data && !list.data.length ? html`<div class="empty">No guilds yet. Create one, or players can found one in game.</div>` : null}
      <//>
      ${sel ? html`<${GuildPanel} id=${sel} onClose=${() => setQuery({})} onChanged=${list.reload} />` : null}
    </div>
    ${creating ? html`<${CreateGuild} onClose=${() => setCreating(false)} onDone=${(id) => { list.reload(); setQuery({ id }); }} />` : null}
  </div>`;
}
