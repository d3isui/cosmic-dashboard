import { html, useApi, Win, ago } from '../lib.js';

const ACTIONS = {
  login: 'Signed in to the dashboard', 'server.start': 'Started the server', 'server.stop': 'Stopped the server', 'server.restart': 'Restarted the server',
  'server.schedule-restart': 'Scheduled a restart', 'server.cancel-restart': 'Cancelled the scheduled restart', 'server.saveall': 'Saved all players',
  'world.motd': 'Changed the scrolling message', 'world.rates': 'Changed rates', 'world.listing': 'Changed the world listing', notice: 'Sent a notice',
  'config.settings': 'Changed server settings', 'config.raw': 'Edited config.yaml', 'player.kick': 'Kicked a player', 'account.create': 'Created an account',
  'account.ban': 'Banned an account', 'account.unban': 'Unbanned an account', 'account.unstick': 'Cleared a stuck login', 'account.password': 'Reset a password',
  'account.cash': 'Edited account cash', 'character.edit': 'Edited a character', 'drops.add': 'Added a drop', 'drops.edit': 'Edited a drop', 'drops.delete': 'Removed a drop',
  'index.rebuild': 'Rebuilt the game data index', 'character.gm': 'Changed a GM level', teleport: 'Teleported players', 'connection.addresses': 'Changed the server addresses', 'bots.settings': 'Changed bot settings', 'bots.start': 'Started bots', 'bots.stop': 'Stopped bots', 'bots.respawn': 'Replaced all bots', 'bots.reset': 'Reset bot settings', 'guild.create': 'Created a guild', 'guild.edit': 'Edited a guild',
  'guild.add-member': 'Added a guild member', 'guild.remove-member': 'Removed a guild member', 'guild.rank': 'Changed a guild rank', 'guild.leader': 'Changed a guild master', 'guild.disband': 'Disbanded a guild',
};
const REASONS = { 0: 'Hacking', 1: 'Advertising', 2: 'Hacking', 3: 'Offensive language', 4: 'Scamming', 5: 'Other' };

function detail(e) {
  const { t, ip, action, ...rest } = e;
  if (action === 'world.motd' || action === 'notice') return `"${rest.message}"`;
  if (action === 'player.kick') return rest.name;
  if (action === 'world.rates') return ['exp', 'meso', 'drop', 'bossDrop', 'quest'].filter((k) => rest[k]).map((k) => `${k} ${rest[k]}x`).join(', ');
  if (action === 'config.settings') return rest.keys?.join(', ');
  if (action === 'account.ban') return `account ${rest.id}: ${rest.reason}`;
  if (action.startsWith('account.')) return `account ${rest.id ?? rest.name}`;
  if (action === 'character.edit') return `character ${rest.id}: ${Object.entries(rest).filter(([k]) => k !== 'id').map(([k, v]) => `${k}=${v}`).join(', ')}`;
  if (action.startsWith('drops.')) return rest.mob ? `mob ${rest.mob}, item ${rest.itemid}, ${rest.chance / 10000}%` : rest.row ? `mob ${rest.row.dropperid}, item ${rest.row.itemid}` : `drop ${rest.id}`;
  if (action === 'connection.addresses') return Object.entries(rest).map(([k, v]) => `${k} ${v}`).join(', ');
  if (action === 'teleport') return `${rest.names?.join(', ')} to ${rest.mapName}`;
  if (action === 'character.gm') return `${rest.name}: level ${rest.from} to ${rest.to}`;
  if (action === 'guild.create') return `${rest.name}, led by ${rest.leader}`;
  if (action === 'guild.disband') return rest.name;
  if (action === 'guild.add-member') return `${rest.member} joined ${rest.guild}`;
  if (action === 'guild.leader') return `new master ${rest.leader}`;
  if (action.startsWith('guild.')) return `guild ${rest.id}`;
  if (action === 'server.schedule-restart') return `in ${rest.minutes} min`;
  return '';
}

export function Activity() {
  const a = useApi('/audit');
  const r = useApi('/reports');
  return html`<div class="stack">
    <div class="topbar"><h1>Activity</h1></div>
    <div class="grid g2" style="align-items:start">
      <${Win} title="Dashboard actions" flush>
        ${a.data?.length ? html`<table class="tbl"><tbody>${a.data.map((e) => html`<tr><td class="nowrap small muted" title=${new Date(e.t).toLocaleString()}>${ago(e.t)}</td><td><b>${ACTIONS[e.action] ?? e.action}</b><div class="small muted">${detail(e)}</div></td></tr>`)}</tbody></table>`
          : html`<div class="empty">Every change made from this dashboard is listed here.</div>`}
      <//>
      <${Win} title="Player reports" flush>
        ${r.error ? html`<div class="note bad" style="margin:12px">${r.error}</div>` : null}
        ${r.data?.length ? html`<table class="tbl"><tbody>${r.data.map((x) => html`<tr><td>
            <b>${x.victimId ? html`<a href=${`#/players?tab=all&char=${x.victimId}`}>${x.victim}</a>` : x.victim ?? 'unknown'}</b> <span class="tag warn">${REASONS[x.reason] ?? 'Report'}</span>
            <div class="small">${x.description}</div>${x.chatlog ? html`<div class="small muted">Chat: ${x.chatlog}</div>` : null}
            <div class="small muted">Reported by ${x.reporter ?? 'unknown'}, ${ago(x.reporttime)}</div></td></tr>`)}</tbody></table>`
          : r.data ? html`<div class="empty">No player reports. Reports from the in-game report button show up here.</div>` : null}
      <//>
    </div>
  </div>`;
}
