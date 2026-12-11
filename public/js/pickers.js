import { html, useState, useEffect, api } from './lib.js';

// Search box that finds characters and calls onPick(character). `exclude` hides ids already chosen.
export function CharPicker({ onPick, exclude = [], placeholder = 'Find a character by name', note }) {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState([]);
  useEffect(() => {
    if (q.trim().length < 2) { setRows([]); return; }
    const t = setTimeout(() => api(`/characters?q=${encodeURIComponent(q.trim())}&sort=level`).then((r) => setRows(r.rows.slice(0, 8)), () => setRows([])), 200);
    return () => clearTimeout(t);
  }, [q]);
  const shown = rows.filter((r) => !exclude.includes(r.id));
  return html`<div class="picker">
    <input type="search" value=${q} onInput=${(e) => setQ(e.target.value)} placeholder=${placeholder} aria-label=${placeholder} />
    ${shown.length ? html`<ul class="picker-list" role="listbox">${shown.map((c) => html`<li>
      <button type="button" onClick=${() => { onPick(c); setQ(''); setRows([]); }}>
        <b>${c.name}</b> <span class="muted small">Lv ${c.level} ${c.jobName}</span>
        ${c.online ? html` <span class="tag good">online</span>` : null}${c.guild ? html` <span class="tag">${c.guild}</span>` : null}${c.gm ? html` <span class="tag gm">GM ${c.gm}</span>` : null}
        ${note ? html`<span class="small muted" style="margin-left:auto">${note(c)}</span>` : null}
      </button></li>`)}</ul>` : q.trim().length >= 2 ? html`<div class="small muted" style="padding:4px 2px">No characters match.</div>` : null}
  </div>`;
}
