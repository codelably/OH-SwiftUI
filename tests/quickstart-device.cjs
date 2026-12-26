// Run on a dedicated device, QuickStart home screen visible. Do not touch during the test.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const bundle = 'com.codelably.ohswiftui.quickstart';
function capture(name) {
  assert.match(shell(status), /state #FOREGROUND/);
  const remote = file + '.jpeg';
  try {
    shell('snapshot_display -f ' + remote);
    hdc('file','recv',remote,require('node:path').resolve(__dirname,'../.ohswiftui-local',
        name + '.jpeg'));
  } finally { shell('rm -f ' + remote); }
}
const file = '/data/local/tmp/quickstart-' + randomUUID() + '.json';
const runHdc = (...args) => execFileSync('hdc', args, { encoding: 'utf8', timeout: 15000, windowsHide: true }).trim();
const targets = runHdc('list', 'targets').split(/\r?\n/).filter(t => t && t !== '[Empty]');
const target = process.env.OHSWIFTUI_TEST_TARGET || (targets.length === 1 ? targets[0] : '');
assert.ok(target && targets.includes(target), 'Connect one device or set OHSWIFTUI_TEST_TARGET to a connected target');
const hdc = (...args) => runHdc('-t', target, ...args);
const shell = cmd => hdc('shell', cmd);
const pid = shell('pidof ' + bundle);
assert.match(pid, /^\d+$/, 'Start QuickStart first');
const status = "aa dump -a | grep -F -A 3 'bundle name [" + bundle + "]'";
const pause = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

function layout() {
  assert.equal(shell('pidof ' + bundle), pid, 'QuickStart restarted');
  assert.match(shell(status), /state #FOREGROUND/);
  const dump = shell('uitest dumpLayout -b ' + bundle + ' -p ' + file);
  assert.ok(dump.includes(file), dump);
  const nodes = {};
  function visit({ attributes: a, children }) {
    if (a.id && a.visible === 'true') {
      const [x, y, right, bottom] = a.bounds.match(/-?\d+/g).map(Number);
      nodes[a.id] = { x, y, width: right - x, height: bottom - y, text: a.text,
        focused: a.focused === 'true', enabled: a.enabled === 'true', checked: a.checked === 'true' };
    }
    children.forEach(visit);
  }
  visit(JSON.parse(shell('cat ' + file)));
  return nodes;
}

function input(command) {
  const response = shell(status + " | grep -q 'state #FOREGROUND' && uitest uiInput " + command);
  assert.match(response, /No Error/, 'QuickStart lost focus or input failed');
}

function point(rect, x = 0.5, y = 0.5) {
  assert.ok(rect && rect.width > 0 && rect.height > 0, 'Missing visible control');
  return Math.round(rect.x + rect.width * x) + ' ' + Math.round(rect.y + rect.height * y);
}

function click(...args) { input('click ' + point(...args)); }

function cleanup() { shell('rm -f ' + file); }
module.exports = { bundle, pid, status, shell, pause, capture, layout, input, point, click, cleanup };
