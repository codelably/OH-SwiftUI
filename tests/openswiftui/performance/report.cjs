// Compare repeated trials using the same per-frame measurements and the same warm-up.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const lab = process.argv[2];
assert(lab, 'Use report.cjs <project> [trial ...]');
const coldOnly = process.argv[3] === '--cold';
const numbers = process.argv.slice(coldOnly ? 4 : 3);
const trials = numbers.length ? numbers : coldOnly ? ['1'] : ['1','2','3'];
assert(trials.every(x => /^\d+$/.test(x)) && new Set(trials).size === trials.length);
const file = name => path.join(lab, name);
const read = name => fs.readFileSync(file(name), 'utf8');
const stats = numbers => {
  const sorted = numbers.slice().sort((a,b) => a-b);
  assert(sorted.length && sorted.every(n => Number.isFinite(n) && n >= 0));
  const n = sorted.length;
  return [(sorted[(n-1)>>1]+sorted[n>>1])/2, sorted[Math.ceil(n*0.95)-1]];
};
function summarizeCold(rows) {
  const groups = new Map();
  assert(rows.length >= 10);
  for (const row of rows) {
    const points = [row.startCpu, row.layoutStartCpu, row.layoutEndCpu, row.drawStartCpu, row.drawEndCpu];
    assert(points.every(id => Number.isInteger(id) && id >= 0), 'Missing CPU sample');
    const key = points.join('→');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row.firstUs);
  }
  return {
    samples: rows.length,
    ...Object.fromEntries(['TotalTime','firstUs','waitUs','drawUs','submitUs','measureNs','layoutNs','transferNs']
      .map(key => [key, stats(rows.map(r => r[key]))])),
    ...Object.fromEntries(['gpuCpuUs','submitCpuUs','fontsCpuUs']
      .filter(key => rows.every(r => key in r)).map(key => [key, stats(rows.map(r => r[key]))])),
    layoutCpuUs: stats(rows.map(r => r.layoutCpuUs)),
    drawCpuUs: stats(rows.map(r => r.drawCpuUs)),
    over100ms: rows.filter(r => r.firstUs > 100000),
    cores: Object.fromEntries([...groups].map(([trace, values]) =>
      [trace, {samples: values.length, firstUs: stats(values), maxUs: Math.max(...values)}]))
  };
}
const coldRows = [];
const result = {};
for (const n of trials) {
  const suffix = 'Pair' + n;
  if (coldOnly) {
    const rows = read('cold' + suffix + '.log').trim().split(/\r?\n/).map(line =>
      Object.fromEntries([...line.matchAll(/(\w+)(?:=|: )(-?\d+)/g)].map(([, key, value]) => [key, Number(value)])));
    result[suffix] = summarizeCold(rows);
    coldRows.push(...rows);
    continue;
  }
  const memory = Array.from({length:8}, (_, i) => file('perf-' + suffix + '-' + i + '.log'));
  const frame = JSON.parse(execFileSync(process.execPath, [
    path.join(__dirname, '../layout-metrics.cjs'), file('cold' + suffix + '.log'),
    file('taps' + suffix + '.log'), ...memory
  ], {encoding:'utf8'}));
  const changes = frame.afterFiveWarmups;
  assert.equal(changes.samples, 100);
  assert(frame.cold.samples >= 10);
  assert(changes.toReadyUs && changes.readyToDrawUs, 'Missing instrumented timing fields');
  const surfaceFile = 'surface' + suffix + '.log';
  const composerFile = 'composer' + suffix + '.log';
  if (fs.existsSync(file(surfaceFile)) && fs.existsSync(file(composerFile))) {
    const timestamps = f => read(f).split(/\r?\n/).map(s => s.trim()).filter(s => /^\d{11,}$/.test(s));
    const surface = new Set(timestamps(surfaceFile));
    const composer = new Set(timestamps(composerFile));
    frame.renderService = {surface: surface.size, alsoInComposer: [...surface].filter(t => composer.has(t)).length};
  }
  result[suffix] = frame;
}
if (coldOnly && trials.length > 1) result.combined = summarizeCold(coldRows);
function sequence(name, pattern) {
  const rows = [...read(name).matchAll(pattern)];
  assert.equal(rows.length, 105, name);
  assert(rows.every((m,i) => Number(m[1]) === i+1), 'Missing or duplicate sequence in ' + name);
  return stats(rows.slice(5).map(row => Number(row[2])));
}
if (!coldOnly && fs.existsSync(file('Events.log'))) {
  result.eventNs = sequence('Events.log', /LabEvent seq=(\d+) eventNs=(-?\d+)/g);
  const detaches = [...read('Detached.log').matchAll(/LabRefs: remaining=(\d+)/g)];
  assert(detaches.length >= 2 && detaches.every(m => +m[1] === 0), 'Listener left after event test');
}
if (!coldOnly && fs.existsSync(file('Ark.log'))) {
  result.arkNextFrameNs = sequence('Ark.log', /LabFrame seq=(\d+) nextNs=(-?\d+)/g);
}
if (!coldOnly && fs.existsSync(file('Idle.mem'))) {
  result.lifecycle = {};
  const batches = fs.readdirSync(lab).filter(name => /^After\d+\.mem$/.test(name)).length;
  assert(batches >= 2, 'Expected at least 100 mount and unmount cycles');
  const candidate = fs.existsSync(file('entry/src/main/swift/Views/ProfileProbe.swift'));
  const probe = file('probe-source/kits/oh-swift-ui/src/main/cpp/page_queue.h');
  const queue = fs.existsSync(probe) ? fs.readFileSync(probe,'utf8') : '';
  let history = [];
  for (const phase of ['Clear', ...Array.from({length:batches}, (_, i) => 'After'+(i+1)), 'Idle']) {
    const parts = [...read(phase+'.mem').matchAll(/^\s*(Graph|ark ts heap|native heap|\.so|Total)\s+(\d+)\s/gm)];
    assert.equal(parts.length, 5);
    // Long tests can roll the device log buffer. Require a continuous, exact
    // overlap of timestamped lines. Never fill in missing events from counts.
    const lines = read(phase+'.log').trimEnd().split(/\r?\n/);
    if (history.length) {
      const offset = history.indexOf(lines[0]);
      assert(offset >= 0 && history.length - offset >= 2, 'Missing log overlap at ' + phase);
      assert.deepEqual(lines.slice(0,history.length-offset),history.slice(offset),'Discontinuous log at ' + phase);
      history.push(...lines.slice(history.length-offset));
    } else {
      history = lines;
    }
    const log = history.join('\n');
    const refs = [...log.matchAll(/LabRefs: remaining=(\d+)/g)];
    const mounted = (log.match(/OHSwiftUI: mount=\d+ seq=1 firstUs=\d+/g) || []).length;
    const released = (log.match(/OHCounter: released/g) || []).length;
    const baseline = result.lifecycle.Clear?.mounted ?? mounted;
    const index = phase === 'Clear' ? 0 : phase === 'Idle' ? batches : Number(phase.slice(5));
    assert.equal(mounted, baseline + index * 50, 'Missing frame or incomplete log at ' + phase);
    assert.equal(released, mounted, 'Unbalanced host releases at ' + phase);
    if (candidate) {
      assert.equal(refs.length, released, 'Missing listener count at ' + phase);
      assert(refs.every(m => +m[1] === 0), 'Retained listener at ' + phase);
    }
    const heaps = [...log.matchAll(/LabHeap: closed=(\d+) allocated=(\d+) free=(\d+) mapped=(\d+)/g)];
    const copies = [...log.matchAll(/LabReads: reads=(\d+) shortcuts=(\d+)/g)];
    const polls = [...log.matchAll(/LabHeap: polls=(\d+)/g)];
    if (queue.includes('LabHeap') || heaps.length) {
      assert.equal(heaps.length, Math.ceil(released/50), 'Pending wake handles at ' + phase);
      if (queue.includes('polls=')) {
        assert.deepEqual(polls.map(m => m[1]), heaps.map(m => m[1]), 'Pending dispatch poll at ' + phase);
      }
      assert(heaps.every((m,i) => Number(m[1]) === i*50 + 1));
      if (phase === 'Clear' && baseline === 1) {
        assert.equal(copies.length, 1);
        result.touch = {reads: Number(copies[0][1]), shortcuts: Number(copies[0][2])};
        assert.equal(result.touch.reads, 106);
        assert(result.touch.shortcuts >= 210);
      }
    }
    const last = heaps.at(-1);
    const allocator = last && {closed: Number(last[1]), polls: polls.length ? Number(polls.at(-1)[1]) : undefined,
      bytes: last.slice(2).some(Number) ? {allocated: Number(last[2]), free: Number(last[3]), mapped: Number(last[4])} : null};
    result.lifecycle[phase] = {allocator, pssKB:Object.fromEntries(parts.map(m => [m[1],Number(m[2])])),
      mounted, released, references:refs.length, nonzero:refs.filter(m => +m[1] !== 0).length};
  }
}
console.log(JSON.stringify(result, null, 2));
