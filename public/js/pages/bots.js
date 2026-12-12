import { html, useState, useEffect, useMemo, useApi, api, post, Win, act, toast, confirmBox, fmt, Sprite } from '../lib.js';
import { MapPicker } from './teleport.js';

const JOB_CLASS = (job) => ['Beginner', 'Warrior', 'Magician', 'Bowman', 'Thief', 'Pirate'][Math.floor(job / 100) % 10] || 'Beginner';
const STATE_LABEL = { idle: 'idle', walk: 'walking', sit: 'sitting', hunt: 'hunting', loot: 'looting', dead: 'respawning', gone: 'leaving' };

function Population({ draft, set, channelCount, perChannel }) {
  const chans = Array.from({ length: channelCount }, (_, i) => String(i + 1));
  const setCh = (ch, v) => set({ ...draft, channels: { ...draft.channels, [ch]: v } });
  return html`<${Win} title="How many bots per channel">
    <div class="stack" style="gap:10px">
      ${chans.map((ch) => {
        const v = draft.channels[ch] ?? 0;
        return html`<div class="row" style="flex-wrap:nowrap">
          <b style="width:86px">Channel ${ch}</b>
          <input type="range" min="0" max="2" step="0.05" value=${v} onInput=${(e) => setCh(ch, +e.target.value)} class="grow" aria-label=${`Channel ${ch} bot density`} />
          <span class="num" style="width:150px;text-align:right">${v === 0 ? html`<span class="muted">no bots</span>` : html`${Math.round(v * 100)}%, about <b>${fmt(perChannel[ch] ?? 0)}</b>`}</span>
        </div>`;
      })}
      <div class="row">
        <span class="small muted grow">100% uses the bot counts set per map below.</span>
        <button class="btn sm" onClick=${() => set({ ...draft, channels: Object.fromEntries(chans.map((c, i) => [c, i === 0 ? 1 : i === 1 ? 0.3 : 0])) })}>Busy / quiet / empty</button>
        <button class="btn sm" onClick=${() => set({ ...draft, channels: Object.fromEntries(chans.map((c) => [c, 0.5])) })}>Even, light</button>
      </div>
    </div>
  <//>`;
}

function Behaviour({ draft, set }) {
  const b = draft.behavior;
  const sb = (k, v) => set({ ...draft, behavior: { ...b, [k]: v } });
  const pct = (k, label) => html`<label class="field">${label}<span class="row" style="gap:6px"><input type="range" min="0" max="1" step="0.05" value=${b[k]} onInput=${(e) => sb(k, +e.target.value)} /><span class="num">${Math.round(b[k] * 100)}%</span></span></label>`;
  const num = (k, label, w = 70) => html`<input type="number" min="1" value=${b[k]} style=${`width:${w}px`} aria-label=${label} onChange=${(e) => sb(k, +e.target.value)} />`;
  return html`<${Win} title="Behaviour">
    <div class="stack" style="gap:12px">
      <label class="check"><input type="checkbox" checked=${b.fight} onChange=${(e) => sb('fight', e.target.checked)} />Bots on hunting maps fight monsters (otherwise they just wander)</label>
      <div class="row" style="gap:24px">${pct('lootChance', 'Pick up their own drops')}${pct('sitChance', 'Sit on chairs in town')}</div>
      <div class="row small" style="gap:6px">Chat every ${num('chatMinSec', 'Chat at least every (seconds)')} to ${num('chatMaxSec', 'Chat at most every (seconds)')} seconds in town (half as often while hunting)</div>
      <div class="row small" style="gap:6px">After dying, come back in ${num('respawnMinSec', 'Respawn after at least (seconds)')} to ${num('respawnMaxSec', 'Respawn after at most (seconds)')} seconds</div>
      <div class="row small" style="gap:6px">Each bot plays ${num('lifetimeMinMin', 'Session at least (minutes)')} to ${num('lifetimeMaxMin', 'Session at most (minutes)')} minutes, then logs off and someone new arrives</div>
      <p class="small muted" style="margin:0">Bots only loot drops from their own kills, never yours. They don't gain EXP and aren't saved: they don't show up in rankings, /find, or the online count.</p>
    </div>
  <//>`;
}

function MapRow({ id, name, sub, extra, s, onChange }) {
  const v = s || { on: false, count: 2, min: 1, max: 10 };
  const ch = (patch) => onChange(id, { ...v, ...patch });
  return html`<tr class=${v.on ? '' : 'off'}>
    <td><input type="checkbox" checked=${v.on} onChange=${(e) => ch({ on: e.target.checked })} aria-label=${`Bots in ${name}`} /></td>
    <td><a href=${`#/db/maps?id=${id}`}><b>${name}</b></a><div class="small muted">${sub}</div></td>
    <td class="small">${extra}</td>
    <td class="nowrap"><input type="number" min="1" max="200" value=${v.min} style="width:62px" aria-label="Lowest bot level" onChange=${(e) => ch({ min: +e.target.value })} />–<input type="number" min="1" max="200" value=${v.max} style="width:62px" aria-label="Highest bot level" onChange=${(e) => ch({ max: +e.target.value })} /></td>
    <td><input type="number" min="0" max="60" value=${v.count} style="width:62px" aria-label="Bots at 100%" onChange=${(e) => ch({ count: +e.target.value })} /></td>
  </tr>`;
}

function Where({ draft, set, maps, reloadMaps }) {
  const [tab, setTab] = useState('grind');
  const [filter, setFilter] = useState('');
  const [onlyOn, setOnlyOn] = useState(true);
  const [n, setN] = useState(draft.huntingMaps ?? 60);
  const regions = maps?.regions || [];
  const setMap = (kind) => (id, v) => set({ ...draft, [kind]: { ...draft[kind], [id]: v } });
  const toggleRegion = (r) => {
    const has = draft.regions.includes(r);
    set({ ...draft, regions: has ? draft.regions.filter((x) => x !== r) : [...draft.regions, r] });
  };
  const autopick = async () => {
    const r = await act(() => post('/bots/autopick', { count: n, regions: draft.regions }));
    if (r) { set({ ...draft, grind: r.grind, huntingMaps: n }); toast(`Picked ${Object.keys(r.grind).length} hunting maps. Save to apply.`); }
  };
  const f = filter.toLowerCase();
  const grindRows = useMemo(() => {
    if (!maps) return [];
    const known = new Map(maps.grind.map((g) => [g.id, g]));
    // include maps added by hand that aren't auto candidates
    for (const id of Object.keys(draft.grind)) if (!known.has(+id)) known.set(+id, { id: +id, name: `Map ${id}`, street: '', region: '', mobMin: '?', mobMax: '?', avg: 0 });
    return [...known.values()]
      .filter((g) => (!onlyOn || draft.grind[g.id]?.on) && (!f || `${g.street} ${g.name}`.toLowerCase().includes(f)))
      .sort((a, b) => (a.avg || 0) - (b.avg || 0));
  }, [maps, draft.grind, onlyOn, f]);
  const towns = maps?.towns || [];
  return html`<${Win} title="Where bots go" flush>
    <div class="tabs" style="padding:10px 12px 0;border-bottom-width:1px">
      <button class=${tab === 'grind' ? 'on' : ''} onClick=${() => setTab('grind')}>Hunting maps <span class="ct">${Object.values(draft.grind).filter((g) => g.on).length}</span></button>
      <button class=${tab === 'towns' ? 'on' : ''} onClick=${() => setTab('towns')}>Towns <span class="ct">${Object.values(draft.towns).filter((t) => t.on).length}</span></button>
    </div>
    ${tab === 'grind' ? html`
      <div class="stack" style="padding:12px;gap:10px;border-bottom:1px solid #d3dfeb">
        <div class="row small"><b>Regions:</b>${regions.map((r) => html`<label class="check"><input type="checkbox" checked=${draft.regions.includes(r.value)} onChange=${() => toggleRegion(r.value)} />${r.label}</label>`)}</div>
        <div class="row">
          <span class="small">Pick the</span><input type="number" min="0" max="400" value=${n} onInput=${(e) => setN(+e.target.value)} style="width:70px" aria-label="Number of hunting maps" />
          <span class="small">busiest hunting maps, spread across every level range, with bot levels to match</span>
          <button class="btn sm" onClick=${autopick}>Pick maps</button>
        </div>
        <div class="row">
          <input type="search" class="grow" placeholder="Filter maps" value=${filter} onInput=${(e) => setFilter(e.target.value)} aria-label="Filter hunting maps" />
          <label class="check small"><input type="checkbox" checked=${onlyOn} onChange=${(e) => setOnlyOn(e.target.checked)} />Only maps with bots</label>
        </div>
        <div class="field"><span>Add a hunting map</span><${MapPicker} onPick=${(m) => {
          const full = maps.grind.find((g) => g.id === m.id);
          set({ ...draft, grind: { ...draft.grind, [m.id]: { on: true, count: 2, min: full ? Math.max(1, full.mobMin - 3) : 1, max: full ? Math.min(200, full.mobMax + 5) : 30 } } });
          setOnlyOn(true);
          toast(`${m.name} added${full ? '' : '. Set its bot levels to match its monsters'}.`);
        }} placeholder="Search a map to add" /></div>
      </div>
      <div class="scroll-x" style="max-height:520px;overflow:auto"><table class="tbl">
        <thead><tr><th></th><th>Map</th><th>Monsters</th><th>Bot levels</th><th>Bots at 100%</th></tr></thead>
        <tbody>${grindRows.map((g) => html`<${MapRow} key=${g.id} id=${g.id} name=${g.name} sub=${[g.street, g.region].filter(Boolean).join(', ')}
          extra=${g.mobMin === '?' ? '' : `Lv ${g.mobMin}${g.mobMax !== g.mobMin ? `–${g.mobMax}` : ''}, ${g.spawns} spawns`} s=${draft.grind[g.id]} onChange=${setMap('grind')} />`)}</tbody>
      </table>${!grindRows.length ? html`<div class="empty">${onlyOn ? 'No hunting maps have bots yet. Use "Pick maps" or untick "Only maps with bots".' : 'No maps match.'}</div>` : null}</div>`
    : html`<div class="scroll-x"><table class="tbl">
        <thead><tr><th></th><th>Town</th><th></th><th>Bot levels</th><th>Bots at 100%</th></tr></thead>
        <tbody>${towns.map((t) => html`<${MapRow} key=${t.id} id=${t.id} name=${t.label} sub=${t.name !== t.label ? t.name : t.street} extra="" s=${draft.towns[t.id]} onChange=${setMap('towns')} />`)}</tbody>
      </table></div>`}
  <//>`;
}

const PRICE_CHOICES = [['cheap', 'Cheap', 'Close to NPC value, so bots help players gear up'],
  ['fair', 'Fair', 'A fair market: about 2 to 6 times NPC value, more for prized scrolls and gear'],
  ['steep', 'Old-GMS steep', 'Classic FM inflation: the good scrolls and gear cost millions']];
const STOCK_CHOICES = [['equipment', 'Equipment'], ['scrolls', 'Scrolls'], ['potions', 'Potions and ammo'], ['etc', 'Ores and etc.']];

// Keep items out of bot shops, or fix what bot shops charge for them.
function ItemRules({ m, sm }) {
  const exclude = m.exclude || [];
  const overrides = m.priceOverrides || {};
  const ids = [...new Set([...exclude, ...Object.keys(overrides).map(Number)])];
  const [q, setQ] = useState('');
  const [hits, setHits] = useState([]);
  const [total, setTotal] = useState(0);
  const [known, setKnown] = useState({});
  const remember = (rows) => setKnown((k) => ({ ...k, ...Object.fromEntries(rows.map((r) => [r.id, r])) }));

  // details (name, default price) for the items that already have a rule
  const missing = ids.filter((id) => !known[id] || known[id].prices !== m.prices);
  useEffect(() => {
    if (!missing.length) return;
    api(`/bots/market/items?ids=${missing.join(',')}&prices=${m.prices}`).then((r) => remember(r.rows.map((x) => ({ ...x, prices: m.prices }))), () => {});
  }, [missing.join(','), m.prices]);
  useEffect(() => {
    if (q.trim().length < 2) { setHits([]); setTotal(0); return; }
    const t = setTimeout(() => api(`/bots/market/items?q=${encodeURIComponent(q.trim())}&prices=${m.prices}`)
      .then((r) => { setHits(r.rows); setTotal(r.total); }, () => setHits([])), 250);
    return () => clearTimeout(t);
  }, [q, m.prices]);

  const setRule = (id, { ex, price }) => {
    const nextEx = ex === undefined ? exclude : ex ? [...new Set([...exclude, id])] : exclude.filter((x) => x !== id);
    const nextPo = { ...overrides };
    if (price === null) delete nextPo[id];
    else if (price !== undefined) nextPo[id] = price;
    sm({ exclude: nextEx, priceOverrides: nextPo });
  };
  const add = (r, kind) => {
    remember([{ ...r, prices: m.prices }]);
    if (kind === 'exclude') setRule(r.id, { ex: true, price: null });
    else setRule(r.id, { ex: false, price: overrides[r.id] ?? r.price ?? 1 });
    setQ('');
    setHits([]);
  };
  const def = (r) => (r?.sold ? html`${fmt(r.price)} <span class="muted">${r.unit}</span>` : html`<span class="muted">${r?.why ? `not sold: ${r.why}` : 'not sold'}</span>`);
  const rows = ids.map((id) => known[id] || { id, name: `#${id}`, kind: 'items' }).sort((a, b) => (a.name || '').localeCompare(b.name || ''));

  return html`<div class="field">Item rules
    <span class="small muted">Keep items out of bot shops, or set the price bot shops charge. Your prices are charged exactly, at any price level. Saving a change replaces the open shops.</span>
    <div class="picker" style="max-width:640px">
      <input type="search" value=${q} onInput=${(e) => setQ(e.target.value)} placeholder="Find an item by name or id" aria-label="Find an item by name or id" />
      ${hits.length ? html`<ul class="picker-list">${hits.map((r) => html`<li><div class="row" style="gap:8px;padding:4px 6px;flex-wrap:nowrap">
          <${Sprite} kind=${r.kind} id=${r.id} />
          <span class="grow" style="min-width:0"><b>${r.name}</b> <span class="small muted">#${r.id}${r.level ? ` · Lv ${r.level}` : ''}</span><br /><span class="small">${def(r)}</span></span>
          <button class="btn sm" disabled=${exclude.includes(r.id)} onClick=${() => add(r, 'exclude')}>${exclude.includes(r.id) ? 'Excluded' : 'Exclude'}</button>
          <button class="btn sm" disabled=${!r.sold} title=${r.sold ? '' : 'Bot shops never stock this'} onClick=${() => add(r, 'price')}>Set price</button>
        </div></li>`)}
        ${total > hits.length ? html`<li class="small muted" style="padding:4px 8px">${fmt(total - hits.length)} more; type more of the name.</li>` : null}</ul>`
        : q.trim().length >= 2 ? html`<div class="small muted" style="padding:4px 2px">No items match.</div>` : null}
    </div>
    ${rows.length ? html`<div style="max-height:320px;overflow:auto;margin-top:6px"><table class="tbl small">
      <thead><tr><th>Item</th><th>Usual price</th><th>Rule</th><th></th></tr></thead>
      <tbody>${rows.map((r) => {
        const ex = exclude.includes(r.id);
        return html`<tr class=${ex ? 'off' : ''}>
          <td><div class="ent"><${Sprite} kind=${r.kind} id=${r.id} /><span><b>${r.name}</b> <span class="muted">#${r.id}</span></span></div></td>
          <td>${def(r)}</td>
          <td>${ex ? html`<span class="tag bad">Excluded</span>` : html`<span class="row" style="gap:6px;flex-wrap:nowrap">
              <input type="number" min="1" max="2000000000" step="1" value=${overrides[r.id] ?? ''} style="width:130px" aria-label=${`Price for ${r.name}`}
                onChange=${(e) => { const v = Math.round(+e.target.value); setRule(r.id, { price: v >= 1 ? Math.min(2e9, v) : null }); }} />
              <span class="small muted">${r.unit || 'each'}</span></span>`}</td>
          <td style="white-space:nowrap;text-align:right"><button class="btn sm" onClick=${() => setRule(r.id, { ex: false, price: null })}>Remove</button></td>
        </tr>`;
      })}</tbody></table></div>`
      : html`<span class="small muted">No rules yet: shops stock everything the choices above allow, at the usual prices.</span>`}
  </div>`;
}

function FreeMarket({ draft, set, channelCount, live }) {
  const m = draft.market;
  const sm = (patch) => set({ ...draft, market: { ...m, ...patch } });
  const rooms = Math.max(0, m.roomTo - m.roomFrom + 1);
  const chans = Array.from({ length: channelCount }, (_, i) => i + 1);
  const perCh = chans.map((c) => [c, m.enabled ? rooms * Math.round(m.shopsPerRoom * Math.min(1, draft.channels[c] ?? 0)) : 0]);
  const room = (k, label) => html`<input type="number" min="1" max="22" value=${m[k]} style="width:60px" aria-label=${label}
    onChange=${(e) => sm({ [k]: Math.max(1, Math.min(22, Math.round(+e.target.value || 1))) })} />`;
  const price = PRICE_CHOICES.find(([k]) => k === m.prices) || PRICE_CHOICES[1];
  const mk = live?.market;
  return html`<${Win} title="Free Market sellers">
    <div class="stack" style="gap:12px">
      <label class="check"><input type="checkbox" checked=${m.enabled} onChange=${(e) => sm({ enabled: e.target.checked })} />Bots run shops in the Free Market that players can buy from</label>
      <div class="row small" style="gap:6px">In rooms ${room('roomFrom', 'First Free Market room')} to ${room('roomTo', 'Last Free Market room')} (rooms go up to 22)</div>
      <label class="field">Shops per room
        <span class="row" style="gap:6px;flex-wrap:nowrap"><input type="range" min="0" max="16" step="1" value=${m.shopsPerRoom} class="grow" onInput=${(e) => sm({ shopsPerRoom: +e.target.value })} /><span class="num" style="width:28px;text-align:right">${m.shopsPerRoom}</span></span>
        <span class="small muted">Each room fits about 13 to 21 shops, so leave some space for players' own. Scaled by each channel's slider above (100% = all of them).</span>
      </label>
      <label class="field">Storefronts
        <span class="row" style="gap:6px;flex-wrap:nowrap"><input type="range" min="0" max="1" step="0.05" value=${m.merchantShare} class="grow" onInput=${(e) => sm({ merchantShare: +e.target.value })} /><span class="num small" style="width:270px;text-align:right">${Math.round(m.merchantShare * 100)}% hired merchants, ${100 - Math.round(m.merchantShare * 100)}% player shops</span></span>
      </label>
      <div class="field">Prices
        <div class="row" style="gap:8px"><div class="seg" role="group" aria-label="Price level">${PRICE_CHOICES.map(([k, l]) => html`<button class=${m.prices === k ? 'on' : ''} onClick=${() => sm({ prices: k })}>${l}</button>`)}</div>
        <span class="small muted">${price[2]}</span></div>
      </div>
      <div class="field">They sell
        <div class="row" style="gap:16px">${STOCK_CHOICES.map(([k, l]) => html`<label class="check"><input type="checkbox" checked=${!!m.stock[k]} onChange=${(e) => sm({ stock: { ...m.stock, [k]: e.target.checked } })} />${l}</label>`)}</div>
      </div>
      <${ItemRules} m=${m} sm=${sm} />
      <div class="row small" style="gap:14px">
        ${perCh.map(([c, n]) => html`<span>Ch ${c}: ${n ? html`about <b>${fmt(n)}</b> shops` : html`<span class="muted">none</span>`}</span>`)}
        ${mk ? html`<span class="grow"></span><span class="muted">Open now: <b>${fmt(mk.shops)}</b> (${fmt(mk.merchants)} merchants, ${fmt(mk.playerShops)} player shops), ${fmt(mk.bundlesSold)} sold to players</span>` : null}
      </div>
      <p class="small muted" style="margin:0">Shops run for a while, then close and new ones open with fresh stock. Changing prices or stock replaces every shop. Bot shops never touch the database: their stock isn't saved and Fredrick doesn't hold anything for them. Mesos players spend go to the bot.</p>
    </div>
  <//>`;
}

function Chat({ draft, set }) {
  const area = (k, label) => html`<label class="field grow">${label}
    <textarea rows="9" value=${draft.chat[k].join('\n')} onChange=${(e) => set({ ...draft, chat: { ...draft.chat, [k]: e.target.value.split('\n').map((x) => x.trim()).filter(Boolean) } })}></textarea>
    <span class="small muted">One message per line, up to 70 characters. ${draft.chat[k].length} lines.</span></label>`;
  const shop = draft.market.chat;
  return html`<${Win} title="What bots say">
    <div class="row" style="align-items:flex-start;gap:14px">${area('town', 'In towns')}${area('grind', 'While hunting')}</div>
    <label class="field" style="margin-top:12px">Shopkeepers in the Free Market
      <textarea rows="5" value=${shop.join('\n')} onChange=${(e) => set({ ...draft, market: { ...draft.market, chat: e.target.value.split('\n').map((x) => x.trim()).filter(Boolean) } })}></textarea>
      <span class="small muted">Bots standing at player shops say one of these now and then. ${shop.length} lines.</span></label>
  <//>`;
}

function LiveBots({ live }) {
  const [filter, setFilter] = useState('');
  const [mapNames, setMapNames] = useState({});
  const bots = live?.bots || [];
  useEffect(() => {
    const ids = [...new Set(bots.map((b) => b.map))].filter((id) => !mapNames[id]).slice(0, 40);
    if (!ids.length) return;
    Promise.all(ids.map((id) => api(`/db/maps/${id}`).then((d) => [id, d.entity.name], () => [id, `Map ${id}`]))).then((pairs) => setMapNames((m) => ({ ...m, ...Object.fromEntries(pairs) })));
  }, [bots.length]);
  const f = filter.toLowerCase();
  const rows = bots.filter((b) => !f || b.name.toLowerCase().includes(f) || (mapNames[b.map] || '').toLowerCase().includes(f) || `ch ${b.channel}` === f);
  return html`<${Win} title=${`Bots in game now (${fmt(live?.total ?? 0)})`} flush>
    <div class="searchbar" style="padding:12px"><input class="q" type="search" placeholder="Filter by name or map" value=${filter} onInput=${(e) => setFilter(e.target.value)} aria-label="Filter bots" />
      ${live?.perChannel ? html`<span class="small muted">${Object.entries(live.perChannel).sort().map(([k, v]) => `Ch ${k.split('-')[1]}: ${v}`).join(', ')}</span>` : null}</div>
    <div style="max-height:420px;overflow:auto"><table class="tbl small">
      <thead><tr><th>Name</th><th>Level</th><th>Map</th><th class="right">Ch</th><th>Doing</th><th class="right">HP</th></tr></thead>
      <tbody>${rows.slice(0, 300).map((b) => html`<tr>
        <td><b>${b.name}</b></td><td>Lv ${b.level} ${JOB_CLASS(b.job)}</td>
        <td><a href=${`#/db/maps?id=${b.map}`}>${mapNames[b.map] || b.map}</a></td><td class="right num">${b.channel}</td>
        <td>${b.state === 'hunt' ? html`<span class="tag warn">hunting</span>` : b.state === 'dead' ? html`<span class="tag bad">respawning</span>` : STATE_LABEL[b.state] || b.state}</td>
        <td class="right num">${b.hp}/${b.maxHp}</td></tr>`)}</tbody>
    </table>${!rows.length ? html`<div class="empty">${bots.length ? 'No bots match.' : 'No bots are in game right now.'}</div>` : null}</div>
  <//>`;
}

export function Bots() {
  const d = useApi('/bots', [], { interval: 8000 });
  const m = useApi('/bots/maps');
  const [draft, setDraft] = useState(null);
  const [dirty, setDirty] = useState(false);
  useEffect(() => { if (d.data && (!draft || !dirty)) setDraft(d.data.settings); }, [d.data]);
  if (d.error && !d.data) return html`<div class="note bad">${d.error}</div>`;
  if (!d.data || !draft) return html`<span class="spin"></span>`;
  const set = (s) => { setDraft(s); setDirty(true); };
  const { live, summary, channelCount, lastPushError } = d.data;
  const enabled = d.data.settings.enabled;
  const serverOk = live && !live.error;

  // estimate per channel from the draft
  const per = {};
  for (let c = 1; c <= channelCount; c++) {
    const dens = draft.channels[c] ?? 0;
    per[c] = [...Object.values(draft.towns), ...Object.values(draft.grind)].filter((x) => x.on).reduce((a, x) => a + Math.round(x.count * dens), 0);
  }

  const save = async (quiet) => {
    const r = await act(() => api('/bots/settings', { method: 'PUT', body: draft }));
    if (r) { setDirty(false); d.reload(); if (!quiet) toast(r.pushed ? 'Saved. Bots are adjusting now.' : 'Saved.'); }
    return r;
  };
  const start = async () => {
    if (dirty && !(await save(true))) return;
    const r = await act(() => post('/bots/start'), 'Bots are on. They arrive a few at a time over the next minutes.');
    if (r) d.reload();
  };
  const stop = () => confirmBox('Remove all bots?', 'Every bot leaves right away. Your settings are kept for next time.', 'Stop bots', true)
    .then((ok) => ok && act(() => post('/bots/stop'), 'Bots stopped.').then(() => d.reload()));
  const respawn = () => act(() => post('/bots/respawn'), 'All bots logged off. A new crowd arrives over the next minutes.').then(() => d.reload());

  return html`<div class="stack">
    <div class="topbar"><h1>Bots</h1>
      <span class=${'lamp ' + (enabled && serverOk && live.total > 0 ? 'up' : enabled ? 'starting' : '')}><i></i>${enabled ? (serverOk ? `On, ${fmt(live.total)} in game` : 'On, waiting for the server') : 'Off'}</span>
      <span class="grow"></span>
      ${dirty ? html`<button class="btn" onClick=${() => { setDraft(d.data.settings); setDirty(false); }}>Discard changes</button><button class="btn primary" onClick=${() => save(false)}>${enabled ? 'Save and apply' : 'Save'}</button>` : null}
      ${enabled ? html`<button class="btn" onClick=${respawn} disabled=${!serverOk}>New crowd</button><button class="btn danger" onClick=${stop}>Stop bots</button>`
        : html`<button class="btn primary" onClick=${start}>Start bots</button>`}
    </div>
    ${live?.error ? html`<div class="note warn">The game server's bot controls aren't reachable: ${live.error} Settings still save, and the dashboard sends them as soon as the server is back.</div>` : null}
    ${lastPushError && enabled ? html`<div class="note warn small">Last attempt to send the bot plan failed: ${lastPushError}</div>` : null}
    ${serverOk && live.lastError ? html`<div class="note info small">Server note: ${live.lastError}</div>` : null}
    <div class="grid g2" style="align-items:start">
      <${Population} draft=${draft} set=${set} channelCount=${channelCount} perChannel=${per} />
      <${Behaviour} draft=${draft} set=${set} />
    </div>
    <${Where} draft=${draft} set=${set} maps=${m.data} />
    <${FreeMarket} draft=${draft} set=${set} channelCount=${channelCount} live=${serverOk ? live : null} />
    <div class="grid g2" style="align-items:start">
      <${Chat} draft=${draft} set=${set} />
      <${LiveBots} live=${serverOk ? live : null} />
    </div>
  </div>`;
}
