import { html, useState, useEffect, useApi, api, post, Win, Pager, Th, Sprite, act, toast, fmt, short, pct, setQuery, confirmBox, CLASS_LIST, Debounced } from '../lib.js';

const TYPES = [
  ['mobs', 'Monsters'], ['equips', 'Equipment'], ['items', 'Items'], ['npcs', 'NPCs'], ['maps', 'Maps'], ['skills', 'Skills'], ['quests', 'Quests'], ['cosmetics', 'Hair & face'],
];
const STAT = { STR: 'STR', DEX: 'DEX', INT: 'INT', LUK: 'LUK', MHP: 'MaxHP', MMP: 'MaxMP', PAD: 'Weapon ATT', MAD: 'Magic ATT', PDD: 'Weapon DEF', MDD: 'Magic DEF', ACC: 'Accuracy', EVA: 'Avoidability', Speed: 'Speed', Jump: 'Jump', HP: 'MaxHP', MP: 'MaxMP' };
const SHORT = { PAD: 'ATT', MAD: 'M.ATT', PDD: 'DEF', MDD: 'M.DEF', MHP: 'HP', MMP: 'MP', ACC: 'ACC', EVA: 'AVOID' };
const SPEED = { 2: 'Very fast', 3: 'Faster', 4: 'Fast', 5: 'Fast', 6: 'Normal', 7: 'Slow', 8: 'Slower', 9: 'Very slow' };
const ELEM = { F: 'Fire', I: 'Ice', L: 'Lightning', S: 'Poison', H: 'Holy', D: 'Dark', P: 'Physical' };
const CLS_SHORT = { Beginner: 'Beg', Warrior: 'War', Magician: 'Mage', Bowman: 'Bow', Thief: 'Thf', Pirate: 'Pir' };
const GM = { mobs: (id) => `!spawn ${id}`, equips: (id) => `!item ${id} 1`, items: (id) => `!item ${id} 1`, maps: (id) => `!warp ${id}`, npcs: (id) => `!npc ${id}`, quests: (id) => `!completequest ${id}`, cosmetics: (id, e) => `!${e?.cat === 'Face' ? 'face' : 'hair'} ${id}` };

// ------------------------------------------------------------------ filters
const YN = ({ label, k, q, set, yes = 'Yes', no = 'No' }) => html`<label class="field">${label}<select onChange=${(e) => set({ [k]: e.target.value })}>
  <option value="" selected=${!q[k]}>Any</option><option value="yes" selected=${q[k] === 'yes'}>${yes}</option><option value="no" selected=${q[k] === 'no'}>${no}</option></select></label>`;
const Num = ({ label, k, q, set, w = 80 }) => html`<label class="field">${label}<input type="number" style=${`width:${w}px`} value=${q[k] || ''} onChange=${(e) => set({ [k]: e.target.value })} /></label>`;
const Sel = ({ label, k, q, set, opts, any = 'Any' }) => html`<label class="field">${label}<select onChange=${(e) => set({ [k]: e.target.value })}>
  <option value="" selected=${!q[k]}>${any}</option>${opts.map((o) => { const [v, l] = Array.isArray(o) ? o : [o, o]; return html`<option value=${v} selected=${String(q[k] ?? '') === String(v)}>${l}</option>`; })}</select></label>`;

function Filters({ type, q, set, facets }) {
  const p = { q, set };
  const regions = (facets?.regions || []).map((r) => [r.value, r.label]).sort((a, b) => a[1].localeCompare(b[1]));
  const elems = (facets?.elements || []).map(([k, v]) => [k, v]);
  switch (type) {
    case 'mobs': return html`<${Num} label="Min level" k="minLevel" ...${p} /><${Num} label="Max level" k="maxLevel" ...${p} />
      <${YN} label="Boss" k="boss" ...${p} /><${YN} label="Undead" k="undead" ...${p} /><${YN} label="Attacks on sight" k="aggressive" ...${p} />
      <${YN} label="Spawns in a map" k="spawns" ...${p} /><${Sel} label="Weak to" k="weak" opts=${elems} ...${p} /><${Sel} label="Found in" k="region" opts=${regions} any="Anywhere" ...${p} />`;
    case 'equips': return html`<${Sel} label="Class" k="class" opts=${CLASS_LIST} any="All classes" ...${p} /><${Sel} label="Type" k="type" opts=${facets?.equipTypes || []} ...${p} />
      <${Num} label="Min req level" k="minLevel" ...${p} /><${Num} label="Max req level" k="maxLevel" ...${p} />
      <${Sel} label="Has stat" k="stat" opts=${(facets?.equipStats || []).map((s) => [s, STAT[s] || s])} ...${p} />
      <${Num} label="Min slots" k="minSlots" w=${70} ...${p} /><${YN} label="Cash item" k="cash" ...${p} /><${YN} label="Tradeable" k="tradeable" ...${p} />`;
    case 'items': {
      const cats = q.inv ? [...(facets?.itemCategories?.[q.inv] || [])].sort() : [...new Set(Object.values(facets?.itemCategories || {}).flat())].sort();
      return html`<${Sel} label="Inventory" k="inv" opts=${facets?.itemInv || []} ...${p} /><${Sel} label="Category" k="category" opts=${cats} ...${p} />
        <${Sel} label="Scroll stat" k="scrollStat" opts=${(facets?.equipStats || []).map((s) => [s, STAT[s] || s])} ...${p} /><${Num} label="Min success %" k="minSuccess" ...${p} />
        <${YN} label="Quest item" k="quest" ...${p} /><${YN} label="Tradeable" k="tradeable" ...${p} />`;
    }
    case 'npcs': return html`<${YN} label="Has a script" k="scripted" ...${p} /><${YN} label="Placed in a map" k="placed" ...${p} /><${Sel} label="Found in" k="region" opts=${regions} any="Anywhere" ...${p} />`;
    case 'maps': return html`<${Sel} label="Region" k="region" opts=${regions} ...${p} /><${YN} label="Town" k="town" ...${p} /><${YN} label="Has monsters" k="hasMobs" ...${p} />
      <${Num} label="Mob level from" k="minMobLevel" ...${p} /><${Num} label="to" k="maxMobLevel" ...${p} />`;
    case 'skills': return html`<${Sel} label="Class" k="class" opts=${[...CLASS_LIST, 'GM']} ...${p} /><${Sel} label="Branch" k="branch" opts=${['Explorer', 'Cygnus', 'Aran', 'Legend', 'GM']} ...${p} />
      <${Sel} label="Advancement" k="advancement" opts=${[['0', 'Beginner'], ['1', '1st job'], ['2', '2nd job'], ['3', '3rd job'], ['4', '4th job']]} ...${p} />
      <${Sel} label="Job" k="job" opts=${(facets?.jobs || []).map((j) => [String(j.id), j.name])} ...${p} />`;
    case 'quests': return html`<${Num} label="Min level" k="minLevel" ...${p} /><${Num} label="Max level" k="maxLevel" ...${p} /><${Sel} label="Class" k="class" opts=${CLASS_LIST} ...${p} />
      <${YN} label="Gives rewards" k="rewards" ...${p} /><${YN} label="Repeatable" k="repeatable" ...${p} /><${YN} label="Scripted" k="scripted" ...${p} />`;
    case 'cosmetics': return html`<${Sel} label="Kind" k="cat" opts=${['Hair', 'Face']} ...${p} />`;
    default: return null;
  }
}

// ------------------------------------------------------------------ result tables
const statLine = (stats, keys = Object.keys(stats)) => keys.filter((k) => stats[k]).map((k) => `${SHORT[k] || k} ${stats[k] > 0 ? '+' : ''}${stats[k]}`).join(', ');
const elemTags = (elem) => Object.entries(elem || {}).map(([k, v]) => html`<span class=${'tag ' + (v === 3 ? 'warn' : '')} title=${v === 3 ? 'Weak' : v === 1 ? 'Immune' : 'Resists'}>${v === 3 ? 'weak ' : v === 1 ? 'immune ' : 'resists '}${ELEM[k].toLowerCase()}</span>`);

const COLS = {
  mobs: { head: [['Monster', 'name'], ['Level', 'level', 1], ['HP', 'hp', 1], ['EXP', 'exp', 1], ['', null], ['Maps', null, 1]],
    row: (e) => html`<td><div class="ent"><${Sprite} kind="mobs" id=${e.id} /><div><b>${e.name}</b><div class="small muted">${e.id}</div></div></div></td>
      <td class="right num">${e.level}</td><td class="right num">${short(e.hp)}</td><td class="right num">${fmt(e.exp)}</td>
      <td><div class="tags">${e.boss ? html`<span class="tag boss">boss</span>` : null}${e.undead ? html`<span class="tag">undead</span>` : null}${e.aggressive ? html`<span class="tag">aggressive</span>` : null}${elemTags(e.elem)}</div></td>
      <td class="right num">${e.spawnCount || html`<span class="muted">–</span>`}</td>` },
  equips: { head: [['Equipment', 'name'], ['Type', null], ['Req Lv', 'level', 1], ['Classes', null], ['Stats', 'attack'], ['Slots', 'slots', 1]],
    row: (e) => html`<td><div class="ent"><${Sprite} kind="equips" id=${e.id} /><div><b>${e.name}</b>${e.cash ? html` <span class="tag">cash</span>` : null}<div class="small muted">${e.id}</div></div></div></td>
      <td class="small">${e.type}</td><td class="right num">${e.reqLevel}</td>
      <td class="small">${e.reqJob === 0 ? html`<span class="muted">All</span>` : e.classes.map((c) => CLS_SHORT[c]).join(', ')}</td>
      <td class="small">${statLine(e.stats)}</td><td class="right num">${e.slots || ''}</td>` },
  items: { head: [['Item', 'name'], ['Category', null], ['Effect', null], ['Sell price', 'price', 1]],
    row: (e) => html`<td><div class="ent"><${Sprite} kind="items" id=${e.id} /><div><b>${e.name}</b><div class="small muted">${e.id}</div></div></div></td>
      <td class="small">${e.category} <span class="muted">(${e.inv})</span></td>
      <td class="small">${e.scroll && e.scroll.success !== undefined && e.category === 'Equip Scroll' ? `${e.scroll.success}%: ${statLine(e.scroll, Object.keys(STAT))}` : e.spec ? Object.entries(e.spec).filter(([k]) => ['hp', 'mp', 'hpR', 'mpR', 'pad', 'mad', 'pdd', 'acc', 'eva', 'speed', 'jump'].includes(k)).map(([k, v]) => `${k.replace('R', '%').toUpperCase()} ${v}`).join(', ') : ''}</td>
      <td class="right num meso">${e.price ? fmt(e.price) : ''}</td>` },
  npcs: { head: [['NPC', 'name'], ['Role', null], ['Location', null], ['', null]],
    row: (e) => html`<td><div class="ent"><${Sprite} kind="npcs" id=${e.id} /><div><b>${e.name}</b><div class="small muted">${e.id}</div></div></div></td>
      <td class="small">${e.func}</td><td class="small">${e.firstMap}${e.mapCount > 1 ? html` <span class="muted">+${e.mapCount - 1}</span>` : ''}</td>
      <td>${e.hasScript ? html`<span class="tag good">scripted</span>` : null}</td>` },
  maps: { head: [['Map', 'name'], ['Region', null], ['Monsters', 'mobs'], ['NPCs', null, 1]],
    row: (e) => html`<td><b>${e.name || '(unnamed)'}</b> ${e.town ? html`<span class="tag good">town</span>` : null}<div class="small muted">${e.street} · ${e.id}</div></td>
      <td class="small">${e.region}</td><td class="small">${e.mobNames.join(', ')}${e.mobCount > e.mobNames.length ? ` +${e.mobCount - e.mobNames.length}` : ''}</td><td class="right num">${e.npcCount || ''}</td>` },
  skills: { head: [['Skill', 'name'], ['Job', 'job'], ['Max level', null, 1]],
    row: (e) => html`<td><b>${e.name}</b><div class="small muted">${e.id}</div></td><td class="small">${e.jobName}</td><td class="right num">${e.maxLevel || ''}</td>` },
  quests: { head: [['Quest', 'name'], ['Level', 'level', 1], ['Starts at', null], ['EXP', 'exp', 1], ['Meso', null, 1]],
    row: (e) => html`<td><b>${e.name}</b><div class="small muted">${e.parent ? e.parent + ', ' : ''}${e.id}</div></td><td class="right num">${e.lvMin || ''}</td>
      <td class="small">${e.startNpc}</td><td class="right num">${e.exp ? fmt(e.exp) : ''}</td><td class="right num meso">${e.meso ? fmt(e.meso) : ''}</td>` },
  cosmetics: { head: [['Name', 'name'], ['Kind', null], ['ID', 'id', 1]],
    row: (e) => html`<td><div class="ent"><${Sprite} kind="cosmetics" id=${e.id} /><b>${e.name}</b></div></td><td>${e.cat}</td><td class="right num">${e.id}</td>` },
};

// ------------------------------------------------------------------ tooltip detail
const Ref = ({ r, children }) => (r.kind ? html`<a href=${`#/db/${r.kind}?id=${r.id}`}>${children || r.name}</a>` : html`<span>${children || r.name}</span>`);
const L = (k, v, cls = 'v') => (v === undefined || v === null || v === '' || v === 0 ? null : html`<div><span class="k">${k}: </span><span class=${cls}>${v}</span></div>`);

function ItemPicker({ onPick }) {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState([]);
  useEffect(() => {
    if (q.trim().length < 2) { setRows([]); return; }
    const t = setTimeout(async () => {
      const [a, b] = await Promise.all([api(`/db/items?size=6&q=${encodeURIComponent(q)}`), api(`/db/equips?size=6&q=${encodeURIComponent(q)}`)]).catch(() => [{ rows: [] }, { rows: [] }]);
      setRows([...a.rows.map((r) => ({ ...r, kind: 'items' })), ...b.rows.map((r) => ({ ...r, kind: 'equips' }))].slice(0, 10));
    }, 200);
    return () => clearTimeout(t);
  }, [q]);
  return html`<div class="stack" style="gap:4px">
    <input type="search" placeholder="Item name or ID (0 for mesos)" value=${q} onInput=${(e) => setQ(e.target.value)} aria-label="Find item to add" />
    ${q === '0' ? html`<button class="btn sm" onClick=${() => onPick({ id: 0, name: 'Mesos' })}>Mesos</button>` : null}
    ${rows.map((r) => html`<button class="btn sm" style="justify-content:flex-start" onClick=${() => { onPick(r); setQ(''); }}>${r.name} <span class="muted">${r.id}</span></button>`)}
  </div>`;
}

function DropEditor({ mobId, drops, reload }) {
  const [edit, setEdit] = useState(false);
  const [rowEdit, setRowEdit] = useState(null);
  const [adding, setAdding] = useState(null);
  const saveRow = (d) => act(() => api(`/drops/${d.id}`, { method: 'PUT', body: { itemid: d.itemid, chance: d.chance, min: d.min, max: d.max, questid: d.questid } }), (r) => (r.reloaded ? 'Drop saved and reloaded in game.' : 'Drop saved. Run !reloaddrops in game (server not connected).')).then((r) => r && (setRowEdit(null), reload()));
  const del = (d) => confirmBox(`Remove ${d.item.name}?`, `From this monster's drop table (${pct(d.chance)} chance).`, 'Remove', true).then((ok) => ok && act(() => api(`/drops/${d.id}`, { method: 'DELETE', body: {} }), 'Drop removed.').then(reload));
  const add = () => act(() => post('/drops', { dropperid: mobId, itemid: adding.item.id, chance: Math.round(adding.percent * 10000), min: adding.min, max: adding.max, questid: adding.questid || 0 }), (r) => (r.reloaded ? 'Drop added and live in game.' : 'Drop added. It applies after !reloaddrops or a restart.')).then((r) => r && (setAdding(null), reload()));
  return html`
    <h4 style="display:flex;align-items:center">Drops (${drops.length})<span class="grow"></span><button class="btn sm" onClick=${() => setEdit(!edit)}>${edit ? 'Done' : 'Edit drops'}</button></h4>
    ${drops.length ? html`<ul class="refs">${drops.map((d) => rowEdit?.id === d.id ? html`<li style="flex-wrap:wrap;gap:6px">
        <span>${d.item.name}</span>
        <span class="row" style="gap:4px">
          <input type="number" step="0.0001" style="width:90px" value=${rowEdit.chance / 10000} onInput=${(e) => setRowEdit({ ...rowEdit, chance: Math.round(+e.target.value * 10000) })} aria-label="Chance percent" />%
          <input type="number" style="width:56px" value=${rowEdit.min} onInput=${(e) => setRowEdit({ ...rowEdit, min: +e.target.value })} aria-label="Min" />–<input type="number" style="width:56px" value=${rowEdit.max} onInput=${(e) => setRowEdit({ ...rowEdit, max: +e.target.value })} aria-label="Max" />
          <button class="btn sm primary" onClick=${() => saveRow(rowEdit)}>Save</button><button class="btn sm" onClick=${() => setRowEdit(null)}>Cancel</button>
        </span></li>`
      : html`<li><span class="row" style="gap:6px;flex-wrap:nowrap">${d.item.kind !== 'meso' ? html`<${Sprite} kind=${d.item.kind} id=${d.itemid} />` : html`<span class="slot" aria-hidden="true"><span class="ph" style="color:#e8b923">$</span></span>`}<${Ref} r=${d.item} />${d.quest ? html`<span class="dim small">(quest)</span>` : null}</span>
          <span class="r">${pct(d.chance)}${d.max > 1 ? ` ×${d.min}–${d.max}` : ''}
          ${edit ? html` <button class="btn sm" onClick=${() => setRowEdit({ ...d })}>Edit</button> <button class="btn sm danger" onClick=${() => del(d)}>✕</button>` : null}</span></li>`)}</ul>`
      : html`<div class="dim">This monster drops nothing.</div>`}
    ${edit ? (adding ? html`<div class="stack" style="gap:6px;border:1px dashed #5e7699;padding:8px;border-radius:4px">
        <div>Add <b>${adding.item.name}</b></div>
        <div class="row" style="gap:6px">
          <label class="k small">Chance <input type="number" step="0.0001" style="width:90px" value=${adding.percent} onInput=${(e) => setAdding({ ...adding, percent: +e.target.value })} />%</label>
          <label class="k small">Qty <input type="number" style="width:56px" value=${adding.min} onInput=${(e) => setAdding({ ...adding, min: +e.target.value })} />–<input type="number" style="width:56px" value=${adding.max} onInput=${(e) => setAdding({ ...adding, max: +e.target.value })} /></label>
        </div>
        <div class="row" style="gap:6px"><button class="btn sm primary" onClick=${add}>Add drop</button><button class="btn sm" onClick=${() => setAdding(null)}>Cancel</button></div>
      </div>` : html`<${ItemPicker} onPick=${(item) => setAdding({ item, percent: item.id === 0 ? 40 : 1, min: 1, max: 1 })} />`) : null}
    ${edit ? html`<div class="dim small">Chance is per kill, before the world drop rate. Saved straight to the drop_data table.</div>` : null}`;
}

function RefList({ title, list, right }) {
  if (!list?.length) return null;
  return html`<h4>${title} (${list.length})</h4><ul class="refs">${list.slice(0, 60).map((r) => html`<li><${Ref} r=${r} /><span class="r">${right ? right(r) : ''}</span></li>`)}${list.length > 60 ? html`<li class="dim">and ${list.length - 60} more</li>` : null}</ul>`;
}

function Detail({ type, id, onClose }) {
  const d = useApi(`/db/${type}/${id}`, [type, id]);
  if (d.error) return html`<div class="tip"><div class="tip-body">${d.error}</div></div>`;
  if (!d.data || d.dataPath !== `/db/${type}/${id}`) return html`<div class="tip"><div class="tip-body"><span class="spin"></span></div></div>`;
  const x = d.data;
  const e = x.entity;
  const gm = GM[type]?.(e.id, e);
  const copy = () => navigator.clipboard?.writeText(gm).then(() => toast(`Copied ${gm}`), () => {});
  let body = null;

  if (type === 'mobs') {
    const el = Object.entries(e.elem);
    body = html`
      <div class="lines">${L('Level', e.level)}${L('HP', fmt(e.hp))}${L('MP', fmt(e.mp))}${L('EXP', fmt(e.exp))}
        ${L('Weapon ATT', e.watk)}${L('Magic ATT', e.matk)}${L('Weapon DEF', e.wdef)}${L('Magic DEF', e.mdef)}${L('Accuracy', e.acc)}${L('Avoidability', e.avoid)}${L('HP recovery', e.hpRecovery)}</div>
      ${el.length ? html`<div class="lines">${el.map(([k, v]) => html`<div><span class="k">${v === 3 ? 'Weak to' : v === 1 ? 'Immune to' : 'Resists'} </span><span class=${v === 3 ? 'up' : 'v'}>${ELEM[k]}</span></div>`)}</div>` : null}
      <div class="tags">${e.boss ? html`<span class="tag boss">Boss</span>` : null}${e.undead ? html`<span class="tag">Undead (heal hurts it)</span>` : null}${e.aggressive ? html`<span class="tag">Attacks on sight</span>` : null}${e.flies ? html`<span class="tag">Flying</span>` : null}${e.explosive ? html`<span class="tag">Explosive drops</span>` : null}</div>
      ${x.dbError ? html`<div class="dim">Drops unavailable: ${x.dbError}</div>` : html`<${DropEditor} mobId=${e.id} drops=${x.drops} reload=${d.reload} />`}
      <${RefList} title="Found in" list=${x.maps} right=${(m) => m.region} />
      <${RefList} title="Hunted in quests" list=${x.quests} right=${(q) => `×${q.count}`} />`;
  } else if (type === 'equips') {
    const req = Object.entries(e.req).filter(([, v]) => v);
    body = html`
      <div class="lines">${L('Category', e.type)}<div><span class="k">REQ LEV: </span><span class="v">${e.reqLevel}</span></div>${req.map(([k, v]) => L('REQ ' + k, v))}</div>
      <div class="jobs">${CLASS_LIST.map((c) => html`<span class=${e.reqJob === 0 || e.classes.includes(c) || (c === 'Beginner' && e.reqJob < 0) ? '' : 'no'}>${c}</span>`)}</div>
      <div class="lines">${e.attackSpeed !== null && e.cat === 'Weapon' ? L('Attack speed', `${SPEED[e.attackSpeed] ?? ''} (${e.attackSpeed})`) : null}
        ${Object.entries(e.stats).map(([k, v]) => L(STAT[k] || k, `${v > 0 ? '+' : ''}${v}`))}
        ${L('Number of upgrades available', e.slots)}</div>
      <div class="tags">${e.cash ? html`<span class="tag">Cash</span>` : null}${e.untradeable ? html`<span class="tag warn">Untradeable</span>` : null}${e.oneOfAKind ? html`<span class="tag">One of a kind</span>` : null}${e.quest ? html`<span class="tag">Quest item</span>` : null}</div>
      ${e.desc ? html`<div class="desc">${e.desc}</div>` : null}
      ${L('Sells to NPC for', e.price ? fmt(e.price) + ' mesos' : null)}`;
  } else if (type === 'items') {
    body = html`
      <div class="lines">${L('Category', `${e.category} (${e.inv})`)}${L('Stacks to', e.slotMax > 1 ? e.slotMax : null)}${L('Sells to NPC for', e.price ? fmt(e.price) + ' mesos' : null)}
        ${e.scroll && e.category !== 'Skill Book' && e.category !== 'Mastery Book' ? html`${L('Success rate', e.scroll.success + '%')}${L('Destroys item on fail', e.scroll.cursed ? e.scroll.cursed + '%' : null)}
          ${Object.entries(e.scroll).filter(([k]) => STAT[k]).map(([k, v]) => L(STAT[k], `+${v}`, 'up'))}` : null}
        ${e.spec ? Object.entries(e.spec).map(([k, v]) => L({ hp: 'HP', mp: 'MP', hpR: 'HP %', mpR: 'MP %', pad: 'Weapon ATT', mad: 'Magic ATT', pdd: 'Weapon DEF', mdd: 'Magic DEF', acc: 'Accuracy', eva: 'Avoidability', speed: 'Speed', jump: 'Jump', time: 'Duration', moveTo: 'Teleports to map', prob: 'Chance' }[k] || k, k === 'time' ? `${Math.round(v / 1000)}s` : v)) : null}</div>
      <div class="tags">${e.cash ? html`<span class="tag">Cash</span>` : null}${e.untradeable ? html`<span class="tag warn">Untradeable</span>` : null}${e.quest ? html`<span class="tag">Quest item</span>` : null}${e.oneOfAKind ? html`<span class="tag">One of a kind</span>` : null}</div>
      ${e.desc ? html`<div class="desc">${e.desc.replace(/#[a-z]/g, '')}</div>` : null}
      <${RefList} title="Teaches" list=${x.skillBook?.map((s) => ({ kind: 'skills', id: s.id, name: s.name, job: s.job }))} right=${(s) => s.job} />`;
  } else if (type === 'npcs') {
    body = html`<div class="lines">${L('Role', e.func)}${L('Script', e.script || null)}</div>
      ${e.script && !e.hasScript ? html`<div class="dim small">No script file found in scripts/npc, so talking to this NPC may do nothing.</div>` : null}
      <${RefList} title="Found in" list=${x.maps} right=${(m) => m.region} />
      ${x.shop?.length ? html`<h4>Shop (${x.shop.length})</h4><ul class="refs">${x.shop.map((s) => html`<li><span class="row" style="gap:6px;flex-wrap:nowrap"><${Sprite} kind=${s.item.kind} id=${s.itemid} /><${Ref} r=${s.item} /></span><span class="r">${s.price ? fmt(s.price) + ' mesos' : s.pitch ? s.pitch + ' pitch' : ''}</span></li>`)}</ul>` : null}
      <${RefList} title="Quests" list=${x.quests} right=${(q) => (q.role === 'start' ? 'starts' : 'ends')} />`;
  } else if (type === 'maps') {
    body = html`<div class="lines">${L('Street', e.street)}${L('Region', e.regionName)}${L('Monster spawn rate', e.mobRate !== 1 ? e.mobRate + 'x' : null)}${L('Time limit', e.timeLimit ? e.timeLimit + 's' : null)}${L('Music', e.bgm)}${L('Characters saved here', x.players)}</div>
      <div class="tags">${e.town ? html`<span class="tag good">Town</span>` : null}${e.fieldLimit ? html`<span class="tag">Field limits ${e.fieldLimit}</span>` : null}</div>
      ${x.returnMap ? html`<div class="lines"><div><span class="k">Return map: </span><${Ref} r=${x.returnMap} /></div></div>` : null}
      <${RefList} title="Monsters" list=${x.mobs} right=${(m) => `Lv ${m.level}, ×${m.count}`} />
      <${RefList} title="NPCs" list=${x.npcs} right=${(n) => n.func} />
      <${RefList} title="Portals lead to" list=${x.portals} right=${(m) => m.street} />`;
  } else if (type === 'skills') {
    body = html`<div class="lines">${L('Job', `${e.jobName} (${e.job})`)}${L('Max level', e.maxLevel)}${L('Master level', e.masterLevel)}</div>
      ${e.desc ? html`<div class="desc">${e.desc.replace(/\[Master Level : \d+\]\n?/, '')}</div>` : null}
      ${e.h ? html`<div class="desc dim">${e.h}</div>` : null}
      <${RefList} title="Learned from" list=${x.books} />`;
  } else if (type === 'quests') {
    body = html`<div class="lines">${L('Series', e.parent)}${L('Level', e.lvMin ? `${e.lvMin}${e.lvMax ? '–' + e.lvMax : '+'}` : null)}
        ${x.startNpc ? html`<div><span class="k">Starts at: </span><${Ref} r=${x.startNpc} /></div>` : null}${x.endNpc && x.endNpc.id !== x.startNpc?.id ? html`<div><span class="k">Ends at: </span><${Ref} r=${x.endNpc} /></div>` : null}
        ${L('Jobs', x.jobNames.length && x.jobNames.length < 20 ? x.jobNames.join(', ') : null)}</div>
      <div class="tags">${e.repeatable ? html`<span class="tag">Repeatable</span>` : null}${e.autoStart ? html`<span class="tag">Starts automatically</span>` : null}${e.script ? html`<span class="tag good">Scripted</span>` : null}</div>
      <${RefList} title="Needs quests" list=${x.prereq} right=${(p) => (p.state === 2 ? 'completed' : 'started')} />
      <${RefList} title="Collect" list=${x.needItems} right=${(i) => `×${i.count}`} />
      <${RefList} title="Hunt" list=${x.needMobs} right=${(m) => `×${m.count}`} />
      ${e.exp || e.meso || e.fame || x.rewards.length ? html`<h4>Rewards</h4><div class="lines">${L('EXP', e.exp ? fmt(e.exp) : null, 'up')}${L('Mesos', e.meso ? fmt(e.meso) : null, 'up')}${L('Fame', e.fame || null, 'up')}</div>
        <ul class="refs">${x.rewards.map((r) => html`<li><${Ref} r=${r} /><span class="r">×${r.count}</span></li>`)}</ul>` : null}
      ${x.next ? html`<div class="lines"><div><span class="k">Leads to: </span><${Ref} r=${x.next} /></div></div>` : null}`;
  } else {
    body = html`<div class="lines">${L('Kind', e.cat)}</div>`;
  }

  const obtain = (type === 'equips' || type === 'items') ? html`
    ${x.dbError ? html`<div class="dim">Drop and shop data unavailable: ${x.dbError}</div>` : null}
    <${RefList} title="Dropped by" list=${x.droppedBy?.map((r) => ({ ...r.mob, chance: r.chance, min: r.min, max: r.max }))} right=${(r) => `${pct(r.chance)}${r.max > 1 ? ` ×${r.min}–${r.max}` : ''}`} />
    ${x.globalDrop?.length ? html`<div class="lines">${L('Global drop', x.globalDrop.map((g) => pct(g.chance)).join(', '))}</div>` : null}
    <${RefList} title="Sold by" list=${x.soldBy?.map((s) => ({ ...s.npc, price: s.price, pitch: s.pitch }))} right=${(s) => (s.price ? fmt(s.price) + ' mesos' : `${s.pitch} pitch`)} />
    ${x.reactors?.length ? html`<div class="lines">${L('From reactors', x.reactors.map((r) => r.reactorid).join(', '))}</div>` : null}
    <${RefList} title="Quests" list=${x.quests} right=${(q) => `${q.role} ×${q.count}`} />
    ${x.owners && +x.owners.chars ? html`<div class="lines">${L('Owned by', `${fmt(x.owners.chars)} character${x.owners.chars == 1 ? '' : 's'} (${fmt(x.owners.qty)} total)`)}</div>` : null}` : null;

  return html`<aside class="tip" aria-label=${e.name + ' details'}>
    <button class="close" onClick=${onClose} aria-label="Close details">×</button>
    <div class="tip-head"><h3>${e.name || '(unnamed)'}</h3><div class="id">${type === 'maps' ? e.street + ', ' : ''}ID ${e.id}</div></div>
    <div class="tip-body">
      ${['mobs', 'npcs', 'equips', 'items', 'cosmetics'].includes(type) ? html`<div class="hero"><${Sprite} kind=${type} id=${e.id} big /><div class="lines" style="justify-content:center">
          ${gm ? html`<div><span class="k">GM command: </span></div><div><button class="btn sm" onClick=${copy} title="Copy to clipboard">${gm}</button></div>` : null}</div></div>`
        : gm ? html`<div><span class="k">GM command </span><button class="btn sm" onClick=${copy}>${gm}</button></div>` : null}
      ${body}${obtain}
    </div>
  </aside>`;
}

// ------------------------------------------------------------------ page
export function Database({ route }) {
  const type = TYPES.some(([t]) => t === route.parts[1]) ? route.parts[1] : 'mobs';
  const q = route.query;
  const meta = useApi('/db/meta');
  const { id, ...filters } = q;
  const params = new URLSearchParams(Object.entries({ size: 50, ...filters }).filter(([, v]) => v !== '' && v !== undefined)).toString();
  const r = useApi(meta.data?.index?.ready ? `/db/${type}?${params}` : null, [type, params, meta.data?.index?.ready]);
  const set = (patch) => setQuery({ ...q, page: '', ...patch });
  const switchType = (t) => { location.hash = `#/db/${t}${q.q ? '?q=' + encodeURIComponent(q.q) : ''}`; };
  const idx = meta.data?.index;

  useEffect(() => { // poll while the index builds
    if (idx && (!idx.ready || idx.building)) { const t = setTimeout(meta.reload, 3000); return () => clearTimeout(t); }
  }, [idx]);

  const rebuild = () => confirmBox('Rebuild the game data index?', 'Reads every WZ XML file again (about 15–60 seconds). Do this after you change WZ files or scripts.', 'Rebuild').then((ok) => ok && act(() => post('/db/rebuild'), 'Rebuilding the index…').then(meta.reload));
  const cols = COLS[type];
  const fresh = r.dataPath && r.dataPath.startsWith(`/db/${type}?`) ? r.data : null;
  return html`<div class="stack">
    <div class="topbar"><h1>Game database</h1>
      <span class="sub">${idx?.ready ? `Indexed from your WZ files ${new Date(idx.builtAt).toLocaleDateString()}` : ''}</span>
      <span class="grow"></span>
      ${idx?.building ? html`<span class="small"><span class="spin"></span> Rebuilding…</span>` : html`<button class="btn" onClick=${rebuild}>Rebuild index</button>`}
    </div>
    ${idx && !idx.ready ? html`<div class="note info">${idx.building ? html`<span class="spin"></span> Building the search index from your WZ files. This runs once and takes under a minute.` : `The index isn't available: ${idx.error || 'unknown error'}`}</div>` : null}
    <div class="tabs" role="tablist">${TYPES.map(([t, l]) => html`<button role="tab" class=${type === t ? 'on' : ''} onClick=${() => switchType(t)}>${l}<span class="ct">${idx?.counts ? fmt(idx.counts[t]) : ''}</span></button>`)}</div>
    <div class="grid g-side" style="grid-template-columns:minmax(0,1fr) 380px;align-items:start">
      <${Win} title=${TYPES.find(([t]) => t === type)[1]} flush>
        <div class="stack" style="padding:12px;gap:10px;border-bottom:1px solid #d3dfeb">
          <div class="searchbar"><${Debounced} class="q" type="search" placeholder="Search by name or ID" value=${q.q} onChange=${(v) => set({ q: v })} aria-label="Search" autofocus />
            ${Object.keys(filters).some((k) => !['q', 'page', 'sort', 'dir'].includes(k) && filters[k]) ? html`<button class="btn" onClick=${() => setQuery({ q: q.q, id: q.id })}>Clear filters</button>` : null}</div>
          <div class="searchbar"><${Filters} type=${type} q=${q} set=${set} facets=${meta.data?.facets} /></div>
        </div>
        ${r.error ? html`<div class="note bad" style="margin:12px">${r.error}</div>` : null}
        <div class="scroll-x"><table class="tbl">
          <thead><tr>${cols.head.map(([label, k, right]) => (k ? html`<${Th} label=${label} k=${k} sort=${q.sort} dir=${q.dir} right=${right} onSort=${(s, d) => set({ sort: s, dir: d })} />` : html`<th class=${right ? 'right' : ''}>${label}</th>`))}</tr></thead>
          <tbody>${(fresh?.rows || []).map((e) => html`<tr class=${'click' + (+q.id === e.id ? ' sel' : '')} onClick=${() => setQuery({ ...q, id: e.id })}>${cols.row(e)}</tr>`)}</tbody>
        </table></div>
        ${fresh ? (fresh.total ? html`<${Pager} page=${fresh.page} size=${fresh.size} total=${fresh.total} onPage=${(p) => setQuery({ ...q, page: p })} />` : html`<div class="empty">Nothing matches. Try fewer filters or part of the name.</div>`) : idx?.ready ? html`<div class="empty"><span class="spin"></span></div>` : null}
      <//>
      ${q.id ? html`<${Detail} type=${type} id=${+q.id} onClose=${() => setQuery({ ...q, id: '' })} />` : html`<div class="tip-empty">Pick a row to see its full details${type === 'mobs' ? ', drop table and spawn maps' : type === 'equips' || type === 'items' ? ', who drops it and where to buy it' : ''}.</div>`}
    </div>
  </div>`;
}
