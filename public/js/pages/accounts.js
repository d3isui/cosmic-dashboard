import { html, useState, useApi, Win, Pager, Th, post, act, fmt, ago, setQuery, confirmBox, promptBox, Modal, Debounced } from '../lib.js';

function CreateAccount({ onClose, onDone }) {
  const [name, setName] = useState('');
  const [pw, setPw] = useState('');
  const save = (e) => { e.preventDefault(); act(() => post('/accounts', { name, password: pw }), `Account ${name} created.`).then((r) => r && (onDone(r.id), onClose())); };
  return html`<${Modal} title="Create account" onClose=${onClose}>
    <form class="stack" onSubmit=${save}>
      <label class="field">Account name<input type="text" value=${name} onInput=${(e) => setName(e.target.value)} maxlength="12" autofocus /></label>
      <label class="field">Password<input type="password" value=${pw} onInput=${(e) => setPw(e.target.value)} autocomplete="new-password" /></label>
      <p class="small muted" style="margin:0">Players can also just log in with a new name while <code>AUTOMATIC_REGISTER</code> is on.</p>
      <div class="row" style="justify-content:flex-end"><button class="btn primary" disabled=${!name || !pw}>Create account</button></div>
    </form>
  <//>`;
}

function CashForm({ a, onSaved }) {
  const [v, setV] = useState({});
  const f = (k, label) => html`<label class="field">${label}<input type="number" min="0" style="width:120px" placeholder=${String(a[k] ?? 0)} value=${v[k] ?? ''} onInput=${(e) => setV({ ...v, [k]: e.target.value })} /></label>`;
  return html`<div class="row" style="align-items:flex-end">${f('nxCredit', 'NX Credit')}${f('maplePoint', 'Maple Points')}${f('nxPrepaid', 'NX Prepaid')}${f('characterslots', 'Char slots')}
    <button class="btn" disabled=${!Object.values(v).some((x) => x !== '')} onClick=${() => act(() => post(`/accounts/${a.id}/cash`, v), 'Account updated.').then((r) => r && (setV({}), onSaved()))}>Save</button></div>`;
}

function AccountPanel({ id, onClose, onChanged }) {
  const d = useApi(`/accounts/${id}`, [id]);
  if (d.error) return html`<div class="note bad">${d.error}</div>`;
  if (!d.data || d.dataPath !== `/accounts/${id}`) return html`<${Win} title="Account"><span class="spin"></span><//>`;
  const { account: a, characters, bans, online } = d.data;
  const refresh = () => { d.reload(); onChanged(); };
  const ban = async () => {
    const reason = await promptBox(`Ban ${a.name}?`, 'The account cannot log in until unbanned. Online characters are disconnected.', { ok: 'Ban account', placeholder: 'Reason (shown in the log)' });
    if (reason !== null) act(() => post(`/accounts/${a.id}/ban`, { reason }), `${a.name} is banned.`).then(refresh);
  };
  const unban = () => confirmBox(`Unban ${a.name}?`, 'This also removes IP and MAC bans tied to the account.', 'Unban').then((ok) => ok && act(() => post(`/accounts/${a.id}/unban`), `${a.name} is unbanned.`).then(refresh));
  const pw = async () => {
    const p = await promptBox(`New password for ${a.name}`, 'The PIN and PIC are cleared too, so the player sets them again.', { ok: 'Reset password', input: 'password' });
    if (p) act(() => post(`/accounts/${a.id}/password`, { password: p }), 'Password reset.');
  };
  const unstick = () => act(() => post(`/accounts/${a.id}/unstick`), 'Login state cleared. The player can log in again.').then(refresh);
  return html`<${Win} title=${a.name} tools=${html`<button class="btn sm" onClick=${onClose}>Close</button>`}>
    <div class="stack">
      <div class="row">
        ${online.length ? html`<span class="lamp up"><i></i>Playing as ${online[0].name}</span>` : a.loggedin ? html`<span class="lamp starting"><i></i>Marked as logged in</span>` : html`<span class="lamp"><i></i>Offline</span>`}
        ${a.banned ? html`<span class="tag bad">Banned</span>` : null}
      </div>
      ${a.loggedin && !online.length ? html`<div class="note warn">This account is flagged as logged in but has no character in game. That is the "already logged in" bug; clear it so the player can get back in.
        <div style="margin-top:8px"><button class="btn primary sm" onClick=${unstick}>Clear login state</button></div></div>` : null}
      ${a.banned ? html`<div class="note bad">Ban reason: ${a.banreason || 'none given'}${bans.ip || bans.mac ? ` (${bans.ip} IP, ${bans.mac} MAC bans)` : ''}</div>` : null}
      <dl class="kv">
        <dt>Account ID</dt><dd class="num">${a.id}</dd>
        <dt>Created</dt><dd>${ago(a.createdat)}</dd>
        <dt>Last login</dt><dd>${ago(a.lastlogin)}</dd>
        <dt>Last IP</dt><dd>${a.ip || '–'}</dd>
        <dt>Email</dt><dd>${a.email || '–'}</dd>
      </dl>
      <div class="row">
        ${a.banned ? html`<button class="btn" onClick=${unban}>Unban</button>` : html`<button class="btn danger" onClick=${ban}>Ban</button>`}
        <button class="btn" onClick=${pw}>Reset password</button>
        ${a.loggedin && !online.length ? null : html`<button class="btn" onClick=${unstick} disabled=${!a.loggedin}>Clear login state</button>`}
      </div>
      <h3 style="margin:6px 0 0;font:700 16px var(--display)">Characters</h3>
      ${characters.length ? html`<table class="tbl"><tbody>${characters.map((c) => html`<tr class="click" onClick=${() => (location.hash = `#/players?tab=all&char=${c.id}`)}>
        <td><b>${c.name}</b> ${c.gm ? html`<span class="tag gm">GM ${c.gm}</span>` : null}<div class="small muted">${c.mapName}</div></td><td>Lv ${c.level} ${c.jobName}</td></tr>`)}</tbody></table>` : html`<div class="muted small">No characters yet.</div>`}
      <h3 style="margin:6px 0 0;font:700 16px var(--display)">Cash and slots</h3>
      <${CashForm} a=${a} onSaved=${refresh} />
    </div>
  <//>`;
}

export function Accounts({ route }) {
  const q = route.query;
  const [creating, setCreating] = useState(false);
  const params = new URLSearchParams(Object.entries({ q: q.q, filter: q.filter, sort: q.sort, dir: q.dir, page: q.page }).filter(([, v]) => v)).toString();
  const r = useApi('/accounts?' + params, [params]);
  const set = (patch) => setQuery({ ...q, page: '', ...patch });
  const sel = q.id ? +q.id : null;
  return html`<div class="stack">
    <div class="topbar"><h1>Accounts</h1><span class="grow"></span><button class="btn primary" onClick=${() => setCreating(true)}>Create account</button></div>
    <div class=${sel ? 'grid g-side' : ''} style=${sel ? 'grid-template-columns:minmax(0,1fr) 440px;align-items:start' : ''}>
      <${Win} title="Accounts" flush>
        <div class="searchbar" style="padding:12px">
          <${Debounced} class="q" type="search" placeholder="Account name, ID or character name" value=${q.q} onChange=${(v) => set({ q: v })} aria-label="Search accounts" />
          <div class="seg">${[['', 'All'], ['online', 'Logged in'], ['banned', 'Banned'], ['gm', 'Has GM']].map(([k, l]) => html`<button class=${(q.filter || '') === k ? 'on' : ''} onClick=${() => set({ filter: k })}>${l}</button>`)}</div>
        </div>
        ${r.error ? html`<div class="note bad" style="margin:12px">${r.error}</div>` : null}
        <div class="scroll-x"><table class="tbl">
          <thead><tr>
            <${Th} label="Account" k="name" sort=${q.sort} dir=${q.dir} onSort=${(s, d) => set({ sort: s, dir: d })} />
            <th class="right">Chars</th><th>Status</th>
            <${Th} label="Last login" k="login" sort=${q.sort || 'login'} dir=${q.dir || 'desc'} onSort=${(s, d) => set({ sort: s, dir: d })} />
            <${Th} label="Created" k="created" sort=${q.sort} dir=${q.dir} onSort=${(s, d) => set({ sort: s, dir: d })} />
            <th class="right">NX</th>
          </tr></thead>
          <tbody>${(r.data?.rows || []).map((a) => html`<tr class=${'click' + (sel === a.id ? ' sel' : '')} onClick=${() => setQuery({ ...q, id: a.id })}>
            <td><b>${a.name}</b> ${a.maxgm ? html`<span class="tag gm">GM</span>` : null}</td>
            <td class="right num">${a.chars}</td>
            <td>${a.banned ? html`<span class="tag bad">banned</span>` : a.loggedin ? html`<span class="tag good">logged in</span>` : null}</td>
            <td class="nowrap">${ago(a.lastlogin)}</td><td class="nowrap muted">${ago(a.createdat)}</td><td class="right num">${fmt(a.nxCredit ?? 0)}</td>
          </tr>`)}</tbody>
        </table></div>
        ${r.data ? html`<${Pager} page=${r.data.page} size=${50} total=${r.data.total} onPage=${(p) => setQuery({ ...q, page: p })} />` : html`<div class="empty"><span class="spin"></span></div>`}
      <//>
      ${sel ? html`<${AccountPanel} id=${sel} onClose=${() => setQuery({ ...q, id: '' })} onChanged=${r.reload} />` : null}
    </div>
    ${creating ? html`<${CreateAccount} onClose=${() => setCreating(false)} onDone=${(id) => { r.reload(); setQuery({ ...q, id }); }} />` : null}
  </div>`;
}
