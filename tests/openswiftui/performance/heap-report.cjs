// Keep tracked requests and process RSS separate. This is a diagnostic
// report, not a leak detector for allocations outside the test executable.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const [ledger, control] = process.argv.slice(2);
assert(ledger, 'Usage: node heap-report.cjs <ledger-dir> [control-dir]');
const files = fs.readdirSync(ledger).filter(name => /^heap-\w+-\d+\.log$/.test(name));
assert(files.length > 0, 'No logs');
const fields = line => Object.fromEntries([...line.matchAll(/(\w+)=(-?\d+)/g)].map(([,k,v]) => [k,Number(v)]));
function read(dir, name) {
  const lines = fs.readFileSync(path.join(dir, name), 'utf8').split(/\r?\n/);
  assert(lines.includes('PASS heap'), name + ' incomplete');
  return lines;
}
function rss(lines, steps) {
  const samples = lines.filter(l => l.includes('rssKB=')).map(fields);
  assert.deepEqual(samples.map(r => r.step), steps);
  return samples.map(r => r.rssKB);
}
const report = {};
for (const name of files) {
  const [,scenario,batch] = name.match(/^heap-(\w+)-(\d+)\.log$/);
  const steps = Array.from({length:6}, (_,i) => (i+1)*Number(batch));
  const staged = ['click','clickOnly','replay'].includes(scenario);
  steps.push(...(staged ? [-2,-3,-1] : [-1]));
  const lines = read(ledger,name);
  const samples = lines.filter(l => l.startsWith('reused=')).map(fields);
  assert.deepEqual(samples.map(r => r.step),steps,name);
  for (const r of samples) {
    assert.equal(r.reused,0,'Address reused without observing free');
    assert(r.allocated > 0 && r.allocated - r.freed === r.live && r.bytes >= r.older && r.older >= 0);
  }
  const intervals = samples.slice(0,6);
  const end = samples.at(-1);
  const survivors = lines.filter(l => l.startsWith('live step='));
  assert.equal(survivors.length, Math.min(64,end.live));
  if (end.live <= 64) assert.equal(survivors.reduce((sum,l) => sum+fields(l).size,0),end.bytes);
  report[scenario] = {
    steps, bytes:samples.map(r=>r.bytes), live:samples.map(r=>r.live),
    carriedBytes:intervals.map(r=>r.older), final:end,
    ...(staged ? {releasedWithFonts:samples[6].bytes-samples[7].bytes} : {}),
    ...(control ? {controlRssKB:rss(read(control,name),steps)} : {}),
    strictlyIncreasing:intervals.slice(1).every((r,i) => r.bytes > intervals[i].bytes)
  };
}
console.log(JSON.stringify(report,null,2));
