'use strict';
const fs = require('fs');
const { parentPort, workerData } = require('worker_threads');
const { build } = require('./indexer');

try {
  const idx = build(workerData.wz, workerData.scripts);
  const tmp = workerData.out + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(idx));
  fs.renameSync(tmp, workerData.out);
  parentPort.postMessage({ ok: true });
} catch (e) {
  parentPort.postMessage({ error: e.message });
}
