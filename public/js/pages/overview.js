import { html, useApi, Win, fmt, short, dur, ago, bytes } from '../lib.js';
import { OnlineChart, LevelChart, HBars } from '../charts.js';

export function Overview() {
  const st = useApi('/status', [], { interval: 10000 });
  const ov = useApi('/overview', [], { interval: 60000 });
  const s = st.data;
  const o = ov.data;
  const players = s?.admin.ok ? s.admin.worlds.reduce((a, w) => a + w.players, 0) : null;
  const world = s?.admin.ok ? s.admin.worlds[0] : null;

  return html`<div class="stack">
    <div class="topbar"><h1>Overview</h1>
      ${s ? html`<span class="sub">${s.state === 'up' ? `Online, ${players ?? '?'} playing right now` : s.state === 'starting' ? 'The server container is running but the login port is not open yet' : s.state === 'restarting-soon' ? `Restart scheduled for ${new Date(s.admin.shutdownAt).toLocaleTimeString()}` : 'The game server is offline'}</span>` : null}
    </div>

    ${s && !s.admin.ok && s.state === 'up' ? html`<div class="note warn">The game is up but the dashboard can't reach its admin API, so live controls (MotD, notices, kick, online list) are unavailable. ${s.admin.error} Rebuild the server image after pulling the admin API change, and check that <code>ADMIN_API_TOKEN</code> matches in both services.</div>` : null}
    ${o && o.db === false ? html`<div class="note bad">Database not reachable: ${o.dbError}</div>` : null}

    <div class="figs">
      <div class="fig"><b>${players ?? '–'}</b><span>Online now</span></div>
      <div class="fig"><b>${fmt(o?.accounts)}</b><span>Accounts (${fmt(o?.newAccounts7d)} new this week)</span></div>
      <div class="fig"><b>${fmt(o?.characters)}</b><span>Characters (${fmt(o?.newCharacters7d)} new this week)</span></div>
      <div class="fig"><b>${fmt(o?.guilds)}</b><span>Guilds</span></div>
      <div class="fig"><b class="meso">${o ? short(o.totalMesos) : '–'}</b><span>Mesos held by players</span></div>
      <div class="fig"><b>${fmt(o?.banned)}</b><span>Banned accounts</span></div>
    </div>

    <div class="grid g-side">
      <${Win} title="Players online, last 7 days"><${OnlineChart} points=${o?.history} /><//>
      <${Win} title="Server">
        ${s ? html`<dl class="kv">
          <dt>Login server</dt><dd><span class=${'lamp ' + (s.login.ok ? 'up' : 'down')}><i></i>${s.login.ok ? `Port ${s.login.port} open` : `Port ${s.login.port} closed`}</span></dd>
          <dt>Channels</dt><dd class="row" style="gap:12px">${s.channels.length ? s.channels.map((c, i) => html`<span class=${'lamp ' + (c.ok ? 'up' : 'down')} title=${`Port ${c.port}`}><i></i>Ch ${i + 1}${world?.channels[i] ? html` <span class="muted small">(${world.channels[i].players})</span>` : ''}</span>`) : '–'}</dd>
          <dt>Database</dt><dd><span class=${'lamp ' + (s.db ? 'up' : 'down')}><i></i>${s.db ? 'Connected' : 'Unreachable'}</span></dd>
          <dt>Uptime</dt><dd>${s.admin.ok ? dur(s.admin.uptimeMs) : s.container.available && s.container.running ? `container started ${ago(s.container.startedAt)}` : '–'}</dd>
          <dt>Java memory</dt><dd>${s.admin.ok ? `${bytes(s.admin.memUsed)} of ${bytes(s.admin.memMax)}` : '–'}</dd>
          ${world ? html`<dt>Rates</dt><dd>EXP ${world.expRate}x, meso ${world.mesoRate}x, drop ${world.dropRate}x</dd>` : null}
        </dl>
        ${world ? html`<div style="margin-top:12px"><div class="small muted" style="margin-bottom:4px">Scrolling message in ${world.name}</div><div class="motd-preview"><span>${world.serverMessage || ' '}</span></div></div>` : null}`
        : html`<span class="spin"></span>`}
      <//>
    </div>

    <div class="grid g3">
      <${Win} title="Characters by level"><${LevelChart} buckets=${o?.levels} /><//>
      <${Win} title="Characters by class"><${HBars} data=${o?.classes} /><//>
      <${Win} title="Recent logins" flush>
        ${o?.recent?.length ? html`<table class="tbl"><tbody>${o.recent.map((r) => html`<tr class="click" onClick=${() => (location.hash = `#/players?tab=all&char=${r.id}`)}>
          <td><b>${r.name}</b><div class="small muted">Lv ${r.level} ${r.jobName}</div></td><td class="right small muted nowrap">${ago(r.lastlogin)}</td></tr>`)}</tbody></table>` : html`<div class="empty">No logins recorded yet.</div>`}
      <//>
    </div>
  </div>`;
}
