'use strict';
// External services: MySQL, the in-server admin API, the Docker engine, TCP probes.

const http = require('http');
const net = require('net');
const mysql = require('mysql2/promise');
const cfg = require('./config');

// ------------------------------------------------------------------ MySQL
const pool = mysql.createPool({ ...cfg.db, connectionLimit: 5, waitForConnections: true, connectTimeout: 4000, dateStrings: true, supportBigNumbers: true });

async function q(sql, params = []) {
  const [rows] = await pool.query(sql, params);
  return rows;
}
async function dbOk() {
  try { await q('SELECT 1'); return true; } catch { return false; }
}

// ------------------------------------------------------------------ Admin API (inside the game server)
class AdminError extends Error {}

async function admin(method, path, params) {
  if (!cfg.admin.token) throw new AdminError('ADMIN_API_TOKEN is not configured for the dashboard');
  const body = params ? new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null).map(([k, v]) => [k, String(v)])).toString() : undefined;
  let res;
  try {
    res = await fetch(cfg.admin.url + path, {
      method,
      headers: { 'X-Admin-Token': cfg.admin.token, ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) },
      body: method === 'POST' ? body : undefined,
      signal: AbortSignal.timeout(5000),
    });
  } catch (e) {
    throw new AdminError('The game server admin API is not reachable (is the server running and rebuilt with the admin API?)');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) throw new AdminError(data.error || `admin API returned ${res.status}`);
  return data;
}

async function adminJson(path, obj) {
  if (!cfg.admin.token) throw new AdminError('ADMIN_API_TOKEN is not configured for the dashboard');
  let res;
  try {
    res = await fetch(cfg.admin.url + path, {
      method: 'POST',
      headers: { 'X-Admin-Token': cfg.admin.token, 'Content-Type': 'application/json' },
      body: JSON.stringify(obj),
      signal: AbortSignal.timeout(15000),
    });
  } catch (e) {
    throw new AdminError('The game server admin API is not reachable (is the server running and rebuilt with the admin API?)');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) throw new AdminError(data.error || `admin API returned ${res.status}`);
  return data;
}

// ------------------------------------------------------------------ Docker engine over the unix socket
function dockerRaw(method, path, { body, timeout = 15000 } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ socketPath: cfg.docker.socket, path, method, headers: body ? { 'Content-Type': 'application/json' } : {} }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, buf: Buffer.concat(chunks) }));
    });
    req.setTimeout(timeout, () => req.destroy(new Error('docker request timed out')));
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

let containerId = cfg.docker.container || null;
async function findContainer() {
  if (cfg.docker.container) return cfg.docker.container;
  if (containerId) return containerId;
  const filters = encodeURIComponent(JSON.stringify({ label: [`com.docker.compose.service=${cfg.docker.service}`] }));
  const r = await dockerRaw('GET', `/containers/json?all=1&filters=${filters}`);
  if (r.status !== 200) throw new Error('Docker API error ' + r.status);
  const list = JSON.parse(r.buf.toString());
  if (!list.length) throw new Error(`No container found for compose service "${cfg.docker.service}"`);
  containerId = list[0].Id;
  return containerId;
}

async function docker(method, sub, opts) {
  let id;
  try { id = await findContainer(); } catch (e) {
    if (e.code === 'ENOENT' || e.code === 'EACCES') throw new Error('Docker socket not available to the dashboard (mount /var/run/docker.sock)');
    throw e;
  }
  const r = await dockerRaw(method, `/containers/${id}${sub}`, opts);
  if (r.status === 404 && !cfg.docker.container) { containerId = null; }
  return r;
}

async function containerState() {
  try {
    const r = await docker('GET', '/json');
    if (r.status !== 200) return { available: false, error: `docker returned ${r.status}` };
    const j = JSON.parse(r.buf.toString());
    return {
      available: true,
      name: j.Name.replace(/^\//, ''),
      status: j.State.Status, // created|running|paused|restarting|removing|exited|dead
      running: j.State.Running,
      startedAt: j.State.StartedAt,
      finishedAt: j.State.FinishedAt,
      exitCode: j.State.ExitCode,
      restartCount: j.RestartCount,
      restartPolicy: j.HostConfig?.RestartPolicy?.Name || 'no',
      image: j.Config.Image,
    };
  } catch (e) {
    return { available: false, error: e.message };
  }
}

async function containerAction(action) {
  const t = cfg.docker.stopTimeout;
  const path = { start: '/start', stop: `/stop?t=${t}`, restart: `/restart?t=${t}` }[action];
  if (!path) throw new Error('unknown action');
  const r = await docker('POST', path, { timeout: (t + 30) * 1000 });
  if (r.status >= 300 && r.status !== 304) throw new Error(`docker ${action} failed: ${r.buf.toString()}`);
  return true;
}

// Docker multiplexes stdout/stderr with 8-byte frame headers when no TTY is attached.
function demux(buf) {
  if (buf.length >= 8 && (buf[0] === 1 || buf[0] === 2) && buf[1] === 0 && buf[2] === 0 && buf[3] === 0) {
    const out = [];
    let i = 0;
    while (i + 8 <= buf.length) {
      const len = buf.readUInt32BE(i + 4);
      out.push(buf.subarray(i + 8, i + 8 + len));
      i += 8 + len;
    }
    return Buffer.concat(out).toString('utf8');
  }
  return buf.toString('utf8');
}

async function containerLogs(tail = 300, since = 0) {
  const r = await docker('GET', `/logs?stdout=1&stderr=1&timestamps=1&tail=${tail}${since ? `&since=${since}` : ''}`);
  if (r.status !== 200) throw new Error('could not read logs: ' + r.status);
  return demux(r.buf).split('\n').filter(Boolean);
}

async function containerStats() {
  const r = await docker('GET', '/stats?stream=false', { timeout: 8000 });
  if (r.status !== 200) return null;
  const s = JSON.parse(r.buf.toString());
  const cpuDelta = s.cpu_stats.cpu_usage.total_usage - (s.precpu_stats.cpu_usage?.total_usage ?? 0);
  const sysDelta = s.cpu_stats.system_cpu_usage - (s.precpu_stats.system_cpu_usage ?? 0);
  const cpus = s.cpu_stats.online_cpus || s.cpu_stats.cpu_usage.percpu_usage?.length || 1;
  const cache = s.memory_stats.stats?.inactive_file ?? s.memory_stats.stats?.cache ?? 0;
  return {
    cpuPercent: sysDelta > 0 ? (cpuDelta / sysDelta) * cpus * 100 : 0,
    memUsed: (s.memory_stats.usage ?? 0) - cache,
    memLimit: s.memory_stats.limit ?? 0,
  };
}

// ------------------------------------------------------------------ TCP probe
function probe(host, port, timeout = 1500) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const s = net.connect({ host, port });
    const done = (ok) => { s.destroy(); resolve({ port, ok, ms: ok ? Date.now() - t0 : null }); };
    s.setTimeout(timeout, () => done(false));
    s.once('connect', () => done(true));
    s.once('error', () => done(false));
  });
}

module.exports = { pool, q, dbOk, admin, adminJson, AdminError, containerState, containerAction, containerLogs, containerStats, probe };
