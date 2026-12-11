import { html, render, useState, useEffect, api, post, useRoute, Toasts, Dialogs, Leaf, conf, dur } from './lib.js';
import { Overview } from './pages/overview.js';
import { World } from './pages/world.js';
import { Players } from './pages/players.js';
import { Accounts } from './pages/accounts.js';
import { ServerPage } from './pages/server.js';
import { Database } from './pages/database.js';
import { Rankings } from './pages/rankings.js';
import { Activity } from './pages/activity.js';
import { Staff } from './pages/staff.js';
import { Guilds } from './pages/guilds.js';
import { Teleport } from './pages/teleport.js';
import { Connection } from './pages/connection.js';
import { Bots } from './pages/bots.js';

const I = {
  overview: 'M3 13h8V3H3zm0 8h8v-6H3zm10 0h8V11h-8zm0-18v6h8V3z',
  world: 'M12 2a10 10 0 100 20 10 10 0 000-20zm6.9 6h-3a15.6 15.6 0 00-1.4-3.6A8 8 0 0118.9 8zM12 4c.8 1.2 1.5 2.5 1.9 4h-3.8c.4-1.5 1.1-2.8 1.9-4zM4.3 14a8 8 0 010-4h3.4a16.5 16.5 0 000 4zm.8 2h3a15.6 15.6 0 001.4 3.6A8 8 0 015.1 16zm3-8h-3a8 8 0 014.4-3.6C8.9 5.5 8.4 6.7 8.1 8zM12 20c-.8-1.2-1.5-2.5-1.9-4h3.8c-.4 1.5-1.1 2.8-1.9 4zm2.3-6H9.7a14.7 14.7 0 010-4h4.6a14.7 14.7 0 010 4zm.3 5.6c.6-1.1 1.1-2.3 1.4-3.6h3a8 8 0 01-4.4 3.6zm1.7-5.6a16.5 16.5 0 000-4h3.4a8 8 0 010 4z',
  players: 'M16 11a4 4 0 10-4-4 4 4 0 004 4zm-8 0a3 3 0 10-3-3 3 3 0 003 3zm0 2c-2.3 0-7 1.2-7 3.5V19h7v-2.5c0-.9.4-2 1.9-3a10 10 0 00-1.9-.5zm8 0c-2.7 0-8 1.3-8 4v2h16v-2c0-2.7-5.3-4-8-4z',
  accounts: 'M12 12a5 5 0 10-5-5 5 5 0 005 5zm0 2c-3.3 0-10 1.7-10 5v3h20v-3c0-3.3-6.7-5-10-5z',
  server: 'M4 4h16v6H4zm0 10h16v6H4zm3-7.5A1.5 1.5 0 105.5 8 1.5 1.5 0 007 6.5zm0 10A1.5 1.5 0 105.5 18 1.5 1.5 0 007 16.5z',
  db: 'M10 2a8 8 0 016.3 12.9l5.4 5.4-1.4 1.4-5.4-5.4A8 8 0 1110 2zm0 2a6 6 0 100 12 6 6 0 000-12z',
  rank: 'M7 21H3v-8h4zm7 0h-4V3h4zm7 0h-4V9h4z',
  staff: 'M12 1l3 6 6.5.9-4.7 4.6 1.1 6.5L12 16l-5.9 3 1.1-6.5L2.5 7.9 9 7z',
  guild: 'M12 2L4 5v6c0 5.5 3.4 10.3 8 11.6 4.6-1.3 8-6.1 8-11.6V5zm0 4l2 4h4l-3 3 1 4-4-2-4 2 1-4-3-3h4z',
  teleport: 'M12 2a7 7 0 00-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 00-7-7zm0 9.5A2.5 2.5 0 1112 6.5a2.5 2.5 0 010 5z',
  connection: 'M3 9l2 2c5-5 9-5 14 0l2-2C14.9 2.9 9.1 2.9 3 9zm4 4l2 2a4.2 4.2 0 016 0l2-2a7.1 7.1 0 00-10 0zm5 4.5a1.5 1.5 0 100 3 1.5 1.5 0 000-3z',
  bots: 'M11 2h2v3h4a3 3 0 013 3v9a3 3 0 01-3 3H7a3 3 0 01-3-3V8a3 3 0 013-3h4zm-2 8a1.5 1.5 0 100 3 1.5 1.5 0 000-3zm6 0a1.5 1.5 0 100 3 1.5 1.5 0 000-3zM8 15v2h8v-2zM1 10h2v5H1zm20 0h2v5h-2z',
  activity: 'M13 3a9 9 0 00-9 9H1l3.9 3.9L9 12H6a7 7 0 112 4.9l-1.4 1.4A9 9 0 1013 3zm-1 5v5l4.3 2.5.7-1.2-3.5-2.1V8z',
};
const NAV = [
  ['overview', 'Overview', I.overview], ['world', 'World & MotD', I.world], ['players', 'Players', I.players], ['teleport', 'Teleport', I.teleport], ['bots', 'Bots', I.bots], ['accounts', 'Accounts', I.accounts], ['staff', 'Staff & GMs', I.staff], ['guilds', 'Guilds', I.guild],
  ['server', 'Server', I.server], ['connection', 'Connection', I.connection], ['db', 'Game database', I.db], ['rankings', 'Rankings', I.rank], ['activity', 'Activity', I.activity],
];

function Login({ onIn }) {
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try { await post('/login', { password: pw }); onIn(); } catch (x) { setErr(x.message); }
    setBusy(false);
  };
  return html`<div class="login">
    <div class="stack" style="width:min(380px,100%)">
      <div class="brand"><${Leaf} /><div><b>Cosmic Admin</b><span>MapleStory v83 server dashboard</span></div></div>
      <section class="win"><header><h2>Sign in</h2></header>
        <form class="body stack" onSubmit=${submit}>
          <label class="field">Dashboard password<input type="password" value=${pw} onInput=${(e) => setPw(e.target.value)} autofocus autocomplete="current-password" /></label>
          ${err ? html`<div class="note bad">${err}</div>` : null}
          <button class="btn primary" disabled=${busy || !pw}>${busy ? 'Signing in…' : 'Sign in'}</button>
          <p class="small muted" style="margin:0">The password is the <code>DASHBOARD_PASSWORD</code> value in your docker-compose file.</p>
        </form>
      </section>
    </div>
  </div>`;
}

function StatusLamp() {
  const [s, setS] = useState(null);
  useEffect(() => {
    const load = () => api('/status').then(setS, () => {});
    load();
    const t = setInterval(load, 10000);
    addEventListener('mdash:refresh-status', load);
    return () => { clearInterval(t); removeEventListener('mdash:refresh-status', load); };
  }, []);
  if (!s) return html`<span class="lamp"><i></i>Checking…</span>`;
  const players = s.admin.ok ? s.admin.worlds.reduce((a, w) => a + w.players, 0) : null;
  const label = { up: 'Online', down: 'Offline', starting: 'Starting up', 'restarting-soon': 'Restart scheduled' }[s.state];
  return html`<div class="stack" style="gap:4px">
    <span class=${'lamp ' + s.state}><i></i>${label}</span>
    <span style="color:#9fb4cd">${players !== null ? `${players} player${players === 1 ? '' : 's'} online` : s.state === 'up' ? 'Admin API not connected' : ''}${s.admin.ok ? `, up ${dur(s.admin.uptimeMs)}` : ''}</span>
  </div>`;
}

function Shell() {
  const r = useRoute();
  const page = r.parts[0] || 'overview';
  const P = { overview: Overview, world: World, players: Players, accounts: Accounts, server: ServerPage, db: Database, rankings: Rankings, activity: Activity, staff: Staff, guilds: Guilds, teleport: Teleport, connection: Connection, bots: Bots }[page] || Overview;
  const logout = async () => { await post('/logout').catch(() => {}); location.reload(); };
  return html`<div class="shell">
    <aside class="side">
      <div class="brand"><${Leaf} /><div><b>Cosmic</b><span>v83 server admin</span></div></div>
      <nav class="nav" aria-label="Main">
        ${NAV.map(([k, label, d]) => html`<a href=${'#/' + k} class=${page === k ? 'on' : ''} aria-current=${page === k ? 'page' : null}>
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d=${d} /></svg>${label}</a>`)}
      </nav>
      <div class="side-foot stack" style="gap:12px"><${StatusLamp} /><button onClick=${logout}>Sign out</button></div>
    </aside>
    <main class="main"><${P} route=${r} /></main>
  </div>`;
}

function App() {
  const [auth, setAuth] = useState(null);
  const check = () => api('/me').then((m) => { conf.iconBase = m.iconBase; setAuth(true); }, () => setAuth(false));
  useEffect(() => { check(); const f = () => setAuth(false); addEventListener('mdash:logout', f); return () => removeEventListener('mdash:logout', f); }, []);
  if (auth === null) return null;
  return html`${auth ? html`<${Shell} />` : html`<${Login} onIn=${check} />`}<${Toasts} /><${Dialogs} />`;
}

render(html`<${App} />`, document.getElementById('app'));
