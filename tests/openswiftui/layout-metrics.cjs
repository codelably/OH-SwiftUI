// Read the cold launch and interaction logs for the single-node LayoutLab fixture.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const [, , coldFile, tapFile, ...memoryFiles] = process.argv;
assert(coldFile && tapFile, 'Use cold.log taps.log [memory.log ...] or --interop run-1.log [run-2.log ...]');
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
if (coldFile === '--interop') {
  const files = [tapFile, ...memoryFiles];
  const samples = files.flatMap(file => {
    const lines = read(file);
    assert(lines.some(line => /^PASS interop 100 updates elapsedUs=\d+ stale=0$/.test(line)),
      'Missing callback verification in ' + file);
    const measurements = lines.flatMap(line => {
      const match = /^inputUs=(\d+) roundTripUs=(\d+)$/.exec(line);
      return match ? [{inputUs: +match[1], roundTripUs: +match[2]}] : [];
    });
    assert.equal(measurements.length, 100, file);
    return measurements;
  });
  console.log(JSON.stringify(summarize(samples, ['inputUs', 'roundTripUs']), null, 2));
  process.exit(0);
}
const launches = read(coldFile);
const startup = launches.flatMap(line => {
  const result = line.match(/TotalTime:\s*(\d+)/);
  return result ? [{ totalMs: Number(result[1]) }] : [];
});
const cold = records(launches).filter(r => r.firstUs >= 0);
assert(cold.length >= 10 && cold.every(r => r.seq === 1), 'Missing cold launches');
const log = read(tapFile);
const frames = records(log);
const flushes = log.filter(line => line.includes('OHViewGraph:') && line.includes('flush='));
assert(flushes.length === frames.length && flushes.every(line => /\bflush=0\b/.test(line)), 'Check surface flushes');
const changes = frames.filter(r => r.updateUs >= 0);
assert(changes.length >= 105 && changes.every((r, i) => r.seq === i + 2 && r.mount === frames[0].mount),
  'Expected consecutive Add updates in a single process after launch');
const stages = ['layoutNs', 'transferNs', 'drawUs'];
if ([...cold, ...changes].some(r => r.measureNs !== undefined)) {
  for (const row of [...cold, ...changes]) {
    row.graphNs = row.layoutNs - row.measureNs;
  }
  stages.push('measureNs', 'graphNs', 'waitUs', 'submitUs');
}
// The press may have scheduled the frame before the release changed state.
// Use non-overlapping intervals from the same frame, not a sum of percentiles.
const changesOnly = [];
if (changes.some(row => row.sinceReadyUs !== undefined)) {
  for (const row of changes) {
    row.toReadyUs = row.updateUs - row.sinceReadyUs;
    row.readyToDrawUs = row.sinceReadyUs - row.drawUs;
    assert(row.upUs >= row.updateUs && row.toReadyUs >= 0 && row.readyToDrawUs >= 0,
      'Inconsistent release, invalidation, snapshot or draw timestamps');
    row.upToInvalidationUs = row.upUs - row.updateUs;
    row.overlapUs = Math.max(0, row.waitUs - row.readyToDrawUs);
  }
  changesOnly.push('upUs', 'upToInvalidationUs', 'toReadyUs', 'readyToDrawUs', 'overlapUs');
}
console.log(JSON.stringify({
  ...(memoryFiles.length ? { pssKB: memorySummary(memoryFiles) } : {}),
  ...(startup.length === cold.length ? { system: summarize(startup, ['totalMs']) } : {}),
  cold: summarize(cold, ['firstUs', ...stages]),
  afterFiveWarmups: summarize(changes.slice(5), ['updateUs', ...stages, ...changesOnly]),
}, null, 2));
