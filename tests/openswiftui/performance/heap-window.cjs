// Verify window sample boundaries before comparing the PSS of different processes.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const dir = process.argv[2];
assert(dir, 'Usage: node heap-window.cjs <window-dir>');
const read = name => fs.readFileSync(path.join(dir, name), 'utf8');
const stages = [0,100,200,300,400,500];
const report = {};
for (const [kind, scenario] of ['SwiftNode','ArkLayout','XComponent'].entries()) {
  if (!fs.existsSync(path.join(dir,kind+'.log'))) continue;
  const events = [...read(kind+'.log').matchAll(/HeapWindow stage=(\d+) kind=(\d+) mounted=(\d+) released=(\d+)/g)];
  assert.deepEqual(events.map(m => m.slice(1).map(Number)),stages.map(n => [n,kind,n,n]),scenario);
  // Pure ArkUI controls have no Swift release events. Older empty pipelines
  // created no file at all. Require the native log for the Swift arm.
  const nativeLog = kind+'-release.log';
  const captured = fs.existsSync(path.join(dir,nativeLog));
  const log = kind === 0 || captured ? read(nativeLog) : '';
  const refs = [...log.matchAll(/LabRefs: remaining=(\d+)/g)];
  const released = (log.match(/OHCounter: released/g) || []).length;
  const mounted = [...log.matchAll(/OHSwiftUI: mount=(\d+) seq=1 firstUs=\d+/g)];
  assert.equal(released, kind === 0 ? 500 : 0, scenario);
  assert.equal(refs.length,released);
  assert(refs.every(m => +m[1] === 0));
  assert.equal(mounted.length,released);
  assert(mounted.every((m,i) => Number(m[1]) === i+1));
  const samples = [...stages,'idle'].map(stage => {
    const mem = read(kind+'-'+stage+'.mem');
    const fields = [...mem.matchAll(/^\s*(Graph|ark ts heap|native heap|brk heap:|mmap heap:|Total)\s+(\d+)\s/gm)];
    const values = Object.fromEntries(fields.map(m => [m[1].replace(/:$/,''),Number(m[2])]));
    assert(Number.isInteger(values['native heap']) && Number.isInteger(values.Total),scenario+' '+stage);
    return {stage,...values};
  });
  report[scenario] = {samples, cycles:500, swiftReleases:captured ? released : null,
    nativeDelta200to500:samples[5]['native heap']-samples[2]['native heap']};
}
assert(Object.keys(report).length);
console.log(JSON.stringify(report,null,2));
