// Read the cold launch and interaction logs for the single-node LayoutLab fixture.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const [, , coldFile, tapFile, ...memoryFiles] = process.argv;
assert(coldFile && tapFile, 'Usage: node tests/openswiftui/layout-metrics.cjs cold.log taps.log [memory.log ...]');
const read = file => fs.readFileSync(file, 'utf8').split(/\r?\n/);
function records(lines) {
  return lines.filter(line => line.includes('OHSwiftUI: mount=')).map(line => {
    const record = Object.fromEntries([...line.matchAll(/(\w+)=(-?\d+)/g)].map(([, key, value]) => [key, +value]));
    assert(record.live === 1 && record.commands === 5, 'Expected one LayoutLab instance');
    return record;
  });
}
function summarize(rows, keys) {
  const result = { samples: rows.length };
  for (const key of keys) {
    const values = rows.map(r => r[key]).sort((a, b) => a - b);
    assert(values.every(x => Number.isFinite(x) && x >= 0), 'Invalid ' + key);
    const mid = Math.floor(values.length / 2);
    result[key] = {
      median: (values[mid] + values[Math.floor((values.length - 1) / 2)]) / 2,
      p95: values[Math.ceil(values.length * 0.95) - 1],
    };
  }
  return result;
}
// Each hidumper --mem record starts with Pss Total in kB. Do not
// confuse the heading, "Total Clean ...", with the numeric total.
function memorySummary(files) {
  const samples = [];
  for (const file of files) {
    let parts = {};
    const before = samples.length;
    for (const line of read(file)) {
      const row = line.match(/^\s*(Graph|native heap|\.so|Total)\s+(\d+)\s/);
      if (!row) continue;
      parts[row[1]] = Number(row[2]);
      if (row[1] === 'Total') {
        samples.push(parts);
        parts = {};
      }
    }
    assert(samples.length > before, 'Missing PSS total in ' + file);
  }
  const result = { samples: samples.length };
  for (const key of ['Total', 'Graph', 'native heap', '.so']) {
    const values = samples.map(sample => sample[key]);
    if (!values.every(Number.isFinite)) continue;
    result[key] = { first: values[0], peak: Math.max(...values), last: values.at(-1) };
  }
  return result;
}
const cold = records(read(coldFile)).filter(r => r.firstUs >= 0);
assert(cold.length >= 10 && cold.every(r => r.seq === 1), 'Missing cold launches');
const log = read(tapFile);
const frames = records(log);
const flushes = log.filter(line => line.includes('OHViewGraph:') && line.includes('flush='));
assert(flushes.length === frames.length && flushes.every(line => /\bflush=0\b/.test(line)), 'Check surface flushes');
const changes = frames.filter(r => r.updateUs >= 0);
assert(changes.length >= 105 && changes.every((r, i) => r.seq === i + 2 && r.mount === frames[0].mount),
  'Expected consecutive Add updates in a single process after launch');
const stages = ['layoutNs', 'transferNs', 'drawUs'];
console.log(JSON.stringify({
  ...(memoryFiles.length ? { pssKB: memorySummary(memoryFiles) } : {}),
  cold: summarize(cold, ['firstUs', ...stages]),
  afterFiveWarmups: summarize(changes.slice(5), ['updateUs', ...stages]),
}, null, 2));
