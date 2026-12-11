import { html, render, useState, useEffect, useRef, useMemo, useCallback } from '../vendor/preact-htm.js';
export { html, render, useState, useEffect, useRef, useMemo, useCallback };

// ---------------------------------------------------------------- api
export class ApiError extends Error {}
export async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch('/api' + path, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== '/login') { window.dispatchEvent(new Event('mdash:logout')); }
  if (!res.ok) throw new ApiError(data.error || `Request failed (${res.status})`);
  return data;
}
export const post = (path, body = {}) => api(path, { method: 'POST', body });

// ---------------------------------------------------------------- toasts
let toastSet = null;
export function toast(msg, err = false) {
  toastSet?.((t) => [...t, { id: Math.random(), msg, err }]);
}
export const toastErr = (e) => toast(e.message || String(e), true);
export function Toasts() {
  const [list, setList] = useState([]);
  toastSet = setList;
  useEffect(() => {
    if (!list.length) return;
    const t = setTimeout(() => setList((l) => l.slice(1)), list[0].err ? 7000 : 3500);
    return () => clearTimeout(t);
  }, [list]);
  return html`<div class="toasts" role="status" aria-live="polite">${list.map((t) => html`<div class=${'toast' + (t.err ? ' err' : '')} key=${t.id}>${t.msg}</div>`)}</div>`;
}

// ---------------------------------------------------------------- router (hash)
function parseHash() {
  const h = location.hash.replace(/^#\/?/, '');
  const [p, qs] = h.split('?');
  return { parts: p.split('/').filter(Boolean), query: Object.fromEntries(new URLSearchParams(qs || '')) };
}
export function useRoute() {
  const [r, setR] = useState(parseHash());
  useEffect(() => {
    const f = () => setR(parseHash());
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  return r;
}
export function go(path, query) {
  const qs = query ? new URLSearchParams(Object.entries(query).filter(([, v]) => v !== '' && v !== undefined && v !== null)).toString() : '';
  location.hash = '#/' + path + (qs ? '?' + qs : '');
}
export function setQuery(query, replace = true) {
  const { parts } = parseHash();
  const qs = new URLSearchParams(Object.entries(query).filter(([, v]) => v !== '' && v !== undefined && v !== null)).toString();
  const url = '#/' + parts.join('/') + (qs ? '?' + qs : '');
  if (replace) history.replaceState(null, '', url); else location.hash = url;
  dispatchEvent(new HashChangeEvent('hashchange'));
}

// ---------------------------------------------------------------- data hook
export function useApi(path, deps = [], { interval } = {}) {
  const [state, setState] = useState({ data: null, error: null, loading: true, dataPath: null });
  const tick = useRef(0);
  const load = useCallback(async () => {
    if (!path) return;
    const my = ++tick.current;
    try {
      const data = await api(path);
      if (my === tick.current) setState({ data, error: null, loading: false, dataPath: path });
    } catch (e) {
      if (my === tick.current) setState((s) => ({ data: s.data, error: e.message, loading: false }));
    }
  }, [path]);
  useEffect(() => {
    setState((s) => ({ ...s, loading: true }));
    load();
    if (interval) { const t = setInterval(load, interval); return () => clearInterval(t); }
  }, [path, ...deps]);
  return { ...state, reload: load };
}

// ---------------------------------------------------------------- formatting
export const fmt = (n) => (n === null || n === undefined || n === '' ? '–' : Number(n).toLocaleString());
export function short(n) {
  n = Number(n);
  if (Math.abs(n) >= 1e9) return (n / 1e9).toFixed(n >= 1e10 ? 0 : 1) + 'B';
  if (Math.abs(n) >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + 'M';
  if (Math.abs(n) >= 1e4) return (n / 1e3).toFixed(0) + 'K';
  return n.toLocaleString();
}
export function dur(ms) {
  if (!ms || ms < 0) return '–';
  const s = Math.floor(ms / 1000), d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m ${s % 60}s`;
}
export function ago(ts) {
  if (!ts) return 'never';
  const t = typeof ts === 'number' ? ts : Date.parse(ts.replace(' ', 'T'));
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)} d ago`;
  return new Date(t).toLocaleDateString();
}
export const bytes = (b) => (b ? (b / 1048576 >= 1024 ? (b / 1073741824).toFixed(1) + ' GB' : Math.round(b / 1048576) + ' MB') : '–');
export const pct = (chance) => { const p = chance / 10000; return p >= 1 ? p.toFixed(p >= 10 ? 0 : 1) + '%' : p >= 0.01 ? p.toFixed(2) + '%' : p.toFixed(4) + '%'; };

// ---------------------------------------------------------------- sprites (maplestory.io, with a quiet fallback)
export const conf = { iconBase: 'https://maplestory.io/api/GMS/83' };
const KIND_PATH = { mobs: 'mob', npcs: 'npc', equips: 'item', items: 'item', cosmetics: 'item', maps: 'map' };
export function Sprite({ kind, id, big }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [kind, id]);
  const p = KIND_PATH[kind];
  const src = conf.iconBase && p && id ? `${conf.iconBase}/${p}/${id}/icon` : null;
  const label = { mobs: 'M', npcs: 'N', maps: '⌂', skills: 'S', quests: 'Q' }[kind] ?? '?';
  return html`<span class=${'slot' + (big ? ' big' : '')} aria-hidden="true">
    ${src && !failed ? html`<img src=${src} loading="lazy" alt="" onError=${() => setFailed(true)} />` : html`<span class="ph">${label}</span>`}
  </span>`;
}

// ---------------------------------------------------------------- building blocks
export function Win({ title, tools, children, flush, class: cls = '' }) {
  return html`<section class=${'win ' + cls}>
    <header><h2>${title}</h2>${tools ? html`<div class="tools">${tools}</div>` : null}</header>
    <div class=${'body' + (flush ? ' flush' : '')}>${children}</div>
  </section>`;
}
export function Pager({ page, size, total, onPage }) {
  const pages = Math.max(1, Math.ceil(total / size));
  if (total <= size) return html`<div class="pager">${fmt(total)} result${total === 1 ? '' : 's'}</div>`;
  return html`<div class="pager">
    <span>${fmt((page - 1) * size + 1)}–${fmt(Math.min(total, page * size))} of ${fmt(total)}</span>
    <button class="btn sm" disabled=${page <= 1} onClick=${() => onPage(page - 1)}>Previous</button>
    <button class="btn sm" disabled=${page >= pages} onClick=${() => onPage(page + 1)}>Next</button>
  </div>`;
}
export function Th({ label, k, sort, dir, onSort, right }) {
  const on = sort === k;
  return html`<th class=${'sortable' + (right ? ' right' : '')} aria-sort=${on ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'}
    onClick=${() => onSort(k, on && dir === 'desc' ? 'asc' : on ? 'desc' : 'desc')}>${label}${on ? (dir === 'asc' ? ' ▲' : ' ▼') : ''}</th>`;
}
export function Modal({ title, children, onClose }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose();
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, []);
  return html`<div class="modal-bg" onClick=${(e) => e.target === e.currentTarget && onClose()}>
    <${Win} title=${title} tools=${html`<button class="btn sm" onClick=${onClose}>Close</button>`}>${children}<//>
  </div>`;
}

// a tiny promise-based confirm/prompt dialog
let dialogSet = null;
export function Dialogs() {
  const [d, setD] = useState(null);
  dialogSet = setD;
  const [val, setVal] = useState('');
  useEffect(() => setVal(d?.value ?? ''), [d]);
  if (!d) return null;
  const close = (v) => { setD(null); d.resolve(v); };
  return html`<${Modal} title=${d.title} onClose=${() => close(null)}>
    <form class="stack" onSubmit=${(e) => { e.preventDefault(); close(d.input ? val : true); }}>
      ${d.body ? html`<div>${d.body}</div>` : null}
      ${d.input ? html`<input type=${d.input} value=${val} onInput=${(e) => setVal(e.target.value)} placeholder=${d.placeholder || ''} autofocus />` : null}
      <div class="row" style="justify-content:flex-end">
        <button type="button" class="btn" onClick=${() => close(null)}>Cancel</button>
        <button type="submit" class=${'btn ' + (d.danger ? 'danger' : 'primary')} autofocus=${!d.input}>${d.ok || 'OK'}</button>
      </div>
    </form>
  <//>`;
}
export const confirmBox = (title, body, ok = 'Confirm', danger = false) => new Promise((resolve) => dialogSet({ title, body, ok, danger, resolve }));
export const promptBox = (title, body, { ok = 'Save', input = 'text', value = '', placeholder = '' } = {}) => new Promise((resolve) => dialogSet({ title, body, ok, input, value, placeholder, resolve }));

// run an action with toast feedback
export async function act(fn, okMsg) {
  try { const r = await fn(); if (okMsg) toast(typeof okMsg === 'function' ? okMsg(r) : okMsg); return r; } catch (e) { toastErr(e); return null; }
}

export function Debounced({ value, onChange, delay = 250, ...props }) {
  const [v, setV] = useState(value ?? '');
  useEffect(() => setV(value ?? ''), [value]);
  const t = useRef();
  return html`<input ...${props} value=${v} onInput=${(e) => { setV(e.target.value); clearTimeout(t.current); const x = e.target.value; t.current = setTimeout(() => onChange(x), delay); }} />`;
}

export const CLASS_LIST = ['Beginner', 'Warrior', 'Magician', 'Bowman', 'Thief', 'Pirate'];
export const Leaf = () => html`<svg viewBox="0 0 64 64" aria-hidden="true"><path fill="#f08a24" stroke="#8f3f00" stroke-width="2" stroke-linejoin="round" d="M32 4l5 11 8-5-1 12 11-3-5 10 8 3-12 8 3 6-13-3-1 15h-6l-1-15-13 3 3-6-12-8 8-3-5-10 11 3-1-12 8 5z"/><path stroke="#8f3f00" stroke-width="2" d="M32 22v30"/></svg>`;
