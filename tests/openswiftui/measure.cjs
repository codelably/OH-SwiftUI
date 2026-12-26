// QuickStart only. Run on a dedicated device after installing the selected signed product.
'use strict';
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const product = process.argv[2];
assert(['baseline', 'default', 'openswiftui'].includes(product));
const root = path.resolve(__dirname, '../..');
fs.mkdirSync(path.join(root, '.ohswiftui-local/openswiftui'), { recursive: true });
const bundle = 'com.codelably.ohswiftui.quickstart';
const hdc = (...args) => execFileSync('hdc', args, { encoding: 'utf8', windowsHide: true, timeout: 20000 }).trim();
const shell = command => hdc('shell', command);
const pause = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const foreground = () => assert.match(shell("aa dump -a | grep -F -A 3 'bundle name [" + bundle + "]'"), /state #FOREGROUND/);
const percentile = (values, q) => [...values].sort((a,b) => a-b)[Math.ceil(values.length*q)-1];
const metrics = values => ({
  n: values.length, median: (percentile(values, 0.5) + [...values].sort((a,b) => a-b)[Math.floor(values.length/2)]) / 2,
  p95: percentile(values, 0.95)
});
assert.match(hdc('list', 'targets'), /^\S+$/);
foreground();
const pid = () => {
  const id = shell('pidof ' + bundle);
  assert.match(id, /^\d+$/);
  return id;
};
const checkProduct = () => assert.ok(shell('hilog -x -P ' + pid() + ' -T OHQuickStart | tail -n 1').includes(product + ' answer=42'));
const pss = () => Number(shell('hidumper --mem ' + pid()).match(/^\s*Total\s+(\d+)\s+/m)[1]);
if (process.argv.includes('--frames')) {
  assert.equal(product, 'openswiftui');
  const logs = shell('hilog -x -P ' + pid() + ' -T OHViewGraph');
  const frames = logs.split(/\r?\n/).filter(line => line.includes('drawUs='));
  assert.ok(frames.every(line => /flush=0(?:\s|$)/.test(line)), 'Native Drawing flush failed');
  // The standalone ContentView has no mirrored ArkUI title.
  const counts = new Set(frames.flatMap(line => {
    const count = line.match(/点击次数：(\d+)$/);
    return count ? [Number(count[1])] : [];
  }));
  for (let value = 0; value <= 202; ++value) assert.ok(counts.has(value), 'Missing frame for count ' + value);
  fs.writeFileSync(path.join(root,'.ohswiftui-local/openswiftui/viewgraph.log'),logs + '\n');
  const times = frames.map(line => Number(line.match(/drawUs=(\d+) v=\d+/)[1]));
  assert(times.length >= 100, 'Run counter-device.cjs --openswiftui first');
  console.log(JSON.stringify({ drawToFlushUs: metrics(times) }));
  fs.writeFileSync(path.join(root,'.ohswiftui-local/openswiftui/frames.json'),JSON.stringify({times, ...metrics(times)}));
} else {
  checkProduct();
  const times = [];
  for (let i = 0; i < 10; ++i) {
    foreground();
    shell('aa force-stop ' + bundle);
    pause(500);
    const report = shell('aa start -a EntryAbility -b ' + bundle + ' -W');
    assert.match(report, /StartMode:\s*Cold/);
    times.push(Number(report.match(/TotalTime:\s*(\d+)/)[1]));
    pause(800);
    checkProduct();
  }
  pause(2000);
  foreground();
  checkProduct();
  const dir = path.join(root,'examples/QuickStart/entry/build',product,'outputs',product);
  const bytes = kind => fs.statSync(path.join(dir,'entry-'+product+'-'+kind+'.hap')).size;
  const result = { product, signed: bytes('signed'), unsigned: bytes('unsigned'),
    codeKiB: Number(shell('du -sk /data/app/el1/bundle/public/' + bundle).match(/^\d+/)[0]),
    homePssKiB: pss(), coldMs: metrics(times), times };
  checkProduct();
  console.log(JSON.stringify(result));
  fs.writeFileSync(path.join(root,'.ohswiftui-local/openswiftui/cost-'+product+'.json'),JSON.stringify(result,null,2));
}
