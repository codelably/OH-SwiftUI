// Run with a single connected test device at NativeHost's home screen.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pid, shell, pause, capture, layout, input, point, click, cleanup } = require('./native-host-device.cjs');

const evidence = name => { if (process.argv.includes('--capture')) capture('trails-' + name); };
function tap(nodes, id) {
  assert.ok(nodes[id], 'Missing ' + id + ' in ' + Object.keys(nodes));
  click(nodes[id]);
  pause(430);
  return layout();
}
function count(nodes, n) {
  assert.equal(nodes.trailCount?.text, n + ' 条路线');
}
function detail(nodes, id) {
  const result = tap(nodes, 'trail-' + id);
  assert.ok(result.detailSummary?.text.startsWith('路线 ' + id + ' ·'), JSON.stringify(result));
  return result;
}

function run() {
  let nodes = tap(layout(), 'openTrails');
  count(nodes, 36);
  const wide = nodes.trailList.width;
  evidence('list');
  assert.equal(nodes['save-2'].text, '收藏');
  nodes = tap(nodes, 'save-2');
  assert.equal(nodes['save-2'].text, '已收藏');
  nodes = tap(nodes, 'savedTrails');
  count(nodes, 10);
  assert.ok(!nodes['trail-3']);
  nodes = tap(nodes, 'addTrail');
  count(nodes, 11);
  nodes = detail(nodes, 37);
  nodes = tap(nodes, 'deleteTrail');
  count(nodes, 10);
  assert.ok(!nodes['trail-37']);
  nodes = tap(nodes, 'resizeTrails');
  assert.ok(nodes.trailList.width < wide);
  nodes = tap(nodes, 'trailTheme');
  assert.equal(nodes.trailTheme.text, '浅色');
  evidence('compact');
  nodes = detail(nodes, 2);
  evidence('detail');
  nodes = tap(nodes, 'detailSave');
  assert.equal(nodes.detailSave.text, '收藏');
  input('keyEvent Back');
  pause(600);
  nodes = layout();
  count(nodes, 9);
  assert.ok(!nodes['trail-2']);
  nodes = tap(nodes, 'allTrails');
  count(nodes, 36);
  assert.equal(nodes['save-2'].text, '收藏');
  nodes = tap(nodes, 'resizeTrails');
  assert.equal(nodes.trailList.width, wide);
  nodes = tap(nodes, 'trailTheme');
  assert.equal(nodes.trailTheme.text, '深色');
  console.log('Filter, add/delete, independent IDs, theme, detail and system back passed');

  const area = nodes.trailList;
  const swipe = (from, to) => {
    input('swipe ' + point(area, .45, from) + ' ' + point(area, .45, to) + ' 1200');
    pause(1200);
  };
  const history = shell('hilog -x -P ' + pid + ' -T OHTrails').split(/\r?\n/).filter(line => line.includes('frameUs='));
  swipe(.85, .17);
  nodes = layout();
  const key = Object.keys(nodes).find(k => /^trail-\d+$/.test(k) && nodes[k].y > area.y &&
    nodes[k].y + nodes[k].height < area.y + area.height && nodes[k].height > 60);
  assert.ok(key && !nodes['trail-1'], 'List did not scroll');
  const rowID = Number(key.slice(6));
  nodes = detail(nodes, rowID);
  nodes = tap(nodes, 'backToList');
  assert.ok(nodes[key], 'Lost scroll position');
  swipe(.15, .85);
  swipe(.85, .15);
  swipe(.15, .85);
  nodes = tap(layout(), 'closeTrails');
  const repeats = process.argv.includes('--repeat') ? 20 : 1;
  for (let mount = 0; mount < repeats; ++mount) {
    nodes = tap(nodes, 'openTrails');
    count(nodes, 36);
    assert.equal(nodes['save-2'].text, '收藏');
    nodes = tap(nodes, 'closeTrails');
    assert.ok(nodes.openTrails);
    if ((mount + 1) % 5 === 0) console.log('Remounted', mount + 1);
  }
  console.log('Scroll, hit testing, back and remount passed', rowID);
  // Exclude samples from prior runs in the same process without clearing the device log.
  const lines = shell('hilog -x -P ' + pid + ' -T OHTrails').split(/\r?\n/)
    .filter(line => !history.includes(line)).join('\n');
  const samples = [...lines.matchAll(/frameUs=([\d,]+)/g)].flatMap(m => m[1].split(',').map(Number));
  assert.ok(samples.length >= 30 && samples.every(x => x > 0), 'Missing scroll samples');
  const sorted = [...samples].sort((a,b) => a-b);
  const result = { n: sorted.length, medianUs: (sorted[Math.floor((sorted.length - 1)/2)] +
    sorted[Math.floor(sorted.length/2)]) / 2, p95Us: sorted[Math.ceil(sorted.length * .95)-1] };
  console.log(result);
  fs.writeFileSync(path.join(__dirname,'../.ohswiftui-local/openswiftui/scroll.json'),
    JSON.stringify({ ...result, samples }));
}
try { run(); } finally { cleanup(); }
