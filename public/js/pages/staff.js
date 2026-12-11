import { html, useState, useApi, Win, post, act, ago, confirmBox } from '../lib.js';
import { CharPicker } from '../pickers.js';

export const LEVEL_NAMES = ['Player', 'Donor', 'Junior GM', 'GM', 'Super GM', 'Developer', 'Admin'];

// Change a character's GM level with a confirmation that says what they gain or lose.
export async function setGm(c, level, levels, after) {
  const from = c.gm ?? 0;
  if (level === from) return;
  const gained = levels ? levels.filter((l) => l.level > from && l.level <= level).reduce((n, l) => n + l.commands.length, 0) : 0;
  const lost = levels ? levels.filter((l) => l.level > level && l.level <= from).reduce((n, l) => n + l.commands.length, 0) : 0;
  const body = level > from
    ? `${c.name} goes from ${LEVEL_NAMES[from]} (${from}) to ${LEVEL_NAMES[level]} (${level})${gained ? ` and gains ${gained} commands` : ''}.${level >= 2 && from < 2 ? ' From level 2 the game treats them as a GM.' : ''}`
    : `${c.name} goes from ${LEVEL_NAMES[from]} (${from}) down to ${LEVEL_NAMES[level]} (${level})${lost ? ` and loses ${lost} commands` : ''}.`;
  if (!(await confirmBox(level > from ? 'Promote?' : 'Demote?', body, level > from ? 'Promote' : 'Demote', level < from))) return;
  const r = await act(() => post(`/characters/${c.id}/gm`, { level }), (r) => (r.live ? `${r.name} is now level ${level}. It took effect in game right away.` : `${r.name} is now level ${level}. It applies at their next login.`));
  if (r) after?.();
}

export function GmSelect({ c, levels, after, small }) {
  return html`<select class=${small ? 'sm' : ''} aria-label=${`GM level for ${c.name}`} onChange=${(e) => { const v = +e.target.value; e.target.value = String(c.gm ?? 0); setGm(c, v, levels, after); }}>
    ${LEVEL_NAMES.map((n, i) => html`<option value=${i} selected=${(c.gm ?? 0) === i}>${i}: ${n}</option>`)}
  </select>`;
}

function LevelGuide({ levels, source, open, setOpen }) {
  return html`<${Win} title="What each level can do">
    <div class="stack" style="gap:8px">
      <p class="small muted" style="margin:0">Levels stack: a character can use every command at their level and below.
        ${' '}${source === 'live' ? 'This list comes from the running server.' : "The server isn't connected, so this list comes from your source code."}</p>
      ${levels.map((l) => html`<div class="lvl">
        <button class="lvl-head" aria-expanded=${open === l.level} onClick=${() => setOpen(open === l.level ? null : l.level)}>
          <span class="lvl-n">${l.level}</span>
          <span class="grow"><b>${l.name}</b><span class="small muted" style="display:block">${l.summary}</span></span>
          <span class="small muted nowrap">${l.commands.length} commands ${open === l.level ? '▲' : '▼'}</span>
        </button>
        ${open === l.level ? html`<table class="tbl small"><tbody>${l.commands.map((c) => html`<tr><td class="nowrap"><code>${l.level === 0 ? '@' : '!'}${c.name}</code></td><td>${c.desc}</td></tr>`)}</tbody></table>` : null}
      </div>`)}
    </div>
  <//>`;
}

export function Staff() {
  const d = useApi('/gm');
  const [open, setOpen] = useState(null);
  const [pick, setPick] = useState(null);
  const [lvl, setLvl] = useState(2);
  if (d.error) return html`<div class="note bad">${d.error}</div>`;
  if (!d.data) return html`<span class="spin"></span>`;
  const { levels, staff, source } = d.data;
  return html`<div class="stack">
    <div class="topbar"><h1>Staff & GM levels</h1><span class="sub">${staff.length} character${staff.length === 1 ? '' : 's'} with GM powers</span></div>
    <div class="grid g2" style="align-items:start">
      <div class="stack">
        <${Win} title="Give GM powers">
          <div class="stack" style="gap:10px">
            ${pick ? html`<div class="row">
                <b>${pick.name}</b><span class="muted small">Lv ${pick.level} ${pick.jobName}, currently ${LEVEL_NAMES[pick.gm ?? 0]}</span>
                <span class="grow"></span><button class="btn sm ghost" onClick=${() => setPick(null)}>Change</button></div>
              <div class="row">
                <select value=${lvl} onChange=${(e) => setLvl(+e.target.value)} aria-label="New GM level">${LEVEL_NAMES.map((n, i) => html`<option value=${i} selected=${lvl === i}>${i}: ${n}</option>`)}</select>
                <span class="grow small muted">${levels[lvl]?.summary}</span>
                <button class="btn primary" onClick=${() => setGm(pick, lvl, levels, () => { setPick(null); d.reload(); })}>Set level</button>
              </div>`
            : html`<${CharPicker} onPick=${(c) => { setPick(c); setLvl(Math.max(1, c.gm ?? 0)); }} />`}
            <p class="small muted" style="margin:0">Online characters get the change instantly. Offline ones pick it up at their next login.</p>
          </div>
        <//>
        <${Win} title="Current staff" flush>
          ${staff.length ? html`<table class="tbl"><thead><tr><th>Character</th><th>Account</th><th>Last login</th><th>Level</th></tr></thead><tbody>
            ${staff.map((s) => html`<tr>
              <td><a href=${`#/players?tab=all&char=${s.id}`}><b>${s.name}</b></a> ${s.online ? html`<span class="tag good">online</span>` : null}<div class="small muted">Lv ${s.level} ${s.jobName}</div></td>
              <td class="small">${s.account}</td><td class="small muted nowrap">${ago(s.lastlogin)}</td>
              <td><${GmSelect} c=${s} levels=${levels} after=${d.reload} /></td></tr>`)}
          </tbody></table>` : html`<div class="empty">No GMs yet. Use the box above to promote someone.</div>`}
        <//>
      </div>
      <${LevelGuide} levels=${levels} source=${source} open=${open} setOpen=${setOpen} />
    </div>
  </div>`;
}
