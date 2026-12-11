import { html, useApi, Win, fmt, setQuery, CLASS_LIST } from '../lib.js';

const BY = [['level', 'Level'], ['fame', 'Fame'], ['meso', 'Mesos'], ['pq', 'PQ points'], ['dojo', 'Dojo points'], ['omok', 'Omok wins']];

export function Rankings({ route }) {
  const q = route.query;
  const by = q.by || 'level';
  const r = useApi(`/rankings?by=${by}${q.class ? '&class=' + q.class : ''}`, [by, q.class]);
  const g = useApi('/guilds');
  const val = (row) => ({ level: html`Lv ${row.level}`, fame: fmt(row.fame), meso: html`<span class="meso">${fmt(row.meso)}</span>`, pq: fmt(row.pq), dojo: fmt(row.dojo), omok: fmt(row.omok) }[by]);
  return html`<div class="stack">
    <div class="topbar"><h1>Rankings</h1><span class="sub">GMs and banned accounts are left out</span></div>
    <div class="grid g2" style="grid-template-columns:minmax(0,3fr) minmax(0,2fr);align-items:start">
      <${Win} title="Top characters" flush>
        <div class="searchbar" style="padding:12px">
          <div class="seg">${BY.map(([k, l]) => html`<button class=${by === k ? 'on' : ''} onClick=${() => setQuery({ ...q, by: k })}>${l}</button>`)}</div>
          <select value=${q.class || ''} onChange=${(e) => setQuery({ ...q, class: e.target.value })} aria-label="Class"><option value="">All classes</option>${CLASS_LIST.map((c) => html`<option selected=${q.class === c}>${c}</option>`)}</select>
        </div>
        ${r.error ? html`<div class="note bad" style="margin:12px">${r.error}</div>` : null}
        <table class="tbl"><thead><tr><th class="right">#</th><th>Character</th><th>Job</th><th>Guild</th><th class="right">${BY.find((b) => b[0] === by)[1]}</th></tr></thead>
          <tbody>${(r.data || []).map((c, i) => html`<tr class="click" onClick=${() => (location.hash = `#/players?tab=all&char=${c.id}`)}>
            <td class="right num" style=${i < 3 ? 'font-weight:800;color:#c9650c' : ''}>${i + 1}</td><td><b>${c.name}</b></td><td class="small">${c.jobName}</td><td class="small">${c.guild || ''}</td><td class="right num">${val(c)}</td></tr>`)}</tbody></table>
        ${r.data && !r.data.length ? html`<div class="empty">No characters to rank yet.</div>` : null}
      <//>
      <${Win} title="Guilds" flush>
        ${g.error ? html`<div class="note bad" style="margin:12px">${g.error}</div>` : null}
        <table class="tbl"><thead><tr><th>Guild</th><th>Leader</th><th class="right">Members</th><th class="right">GP</th></tr></thead>
          <tbody>${(g.data || []).map((x) => html`<tr class="click" onClick=${() => (location.hash = `#/guilds?id=${x.id}`)}><td><b>${x.name}</b><div class="small muted">avg Lv ${x.avgLevel ?? '–'}</div></td><td>${x.leader || ''}</td><td class="right num">${x.members}/${x.capacity}</td><td class="right num">${fmt(x.gp)}</td></tr>`)}</tbody></table>
        ${g.data && !g.data.length ? html`<div class="empty">No guilds yet.</div>` : null}
      <//>
    </div>
  </div>`;
}
