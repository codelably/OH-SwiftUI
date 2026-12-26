// Run in a fresh Settings Lab window. Pass a specific local emulator, never a physical device.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const target = process.argv[2];
assert.match(target ?? '', /^127\.0\.0\.1:\d+$/, 'Pass the emulator hdc target');
const bundle = 'com.codelably.ohswiftui.settingslab';
const file = '/data/local/tmp/ohswiftui-lab-' + randomUUID() + '.json';
const shell = cmd => execFileSync('hdc', ['-t', target, 'shell', cmd],
  { encoding: 'utf8', timeout: 15000, windowsHide: true }).trim();
const pause = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const device = shell('param get const.product.devicetype');
assert.match(device, /^(phone|2in1)$/);
assert.match(shell('param get const.product.cpu.abilist'), /x86_64/);

function layout() {
  assert.ok(shell('uitest dumpLayout -b ' + bundle + ' -p ' + file).includes(file));
  const items = {};
  function visit({attributes: a, children}) {
    if (a.visible === 'true' && a.id) {
      const [l,t,r,b] = a.bounds.match(/-?\d+/g).map(Number);
      items[a.id] = {l,t,r,b, x: Math.round((l+r)/2), y: Math.round((t+b)/2), text: a.text,
        enabled: a.enabled === 'true', checked: a.checked === 'true', focused: a.focused === 'true'};
    }
    children.forEach(visit);
  }
  const root = JSON.parse(shell('cat ' + file)).children.find(c => c.attributes.bundleName === bundle);
  assert.ok(root && root.attributes.focused === 'true', 'Keep Settings Lab focused');
  const [l,t,r,b] = root.attributes.bounds.match(/-?\d+/g).map(Number);
  items.window = {l,t,r,b};
  visit(root);
  return items;
}

// Requires the temporary Settings Lab IME to be selected on an isolated test phone.
// No changes to system settings are made by this test.
function preview() {
  assert.equal(device, 'phone');
  assert.match(shell('ime -g'), /com\.codelably\.ohswiftui\.previewinput\b/);
  let n = layout();
  assert.ok(!n['settings-name'].text && !n['settings-city'].text);
  const strings = require('../../examples/QuickStart/entry/src/main/resources/base/element/settings.json').string;
  const editing = strings.find(s => s.name === 'settings_editing').value;
  assert.equal(n.settingsTitle.text, strings.find(s => s.name === 'settings_title').value);
  for (const field of ['name', 'city']) {
    const before = n.profilePreview.text;
    const target = n['settings-' + field];
    assert.match(shell('uitest uiInput click ' + target.x + ' ' + target.y), /No Error/);
    const start = Date.now();
    for (const [ms, phase] of [[1700,'ni'],[5750,'cancel'],[9350,'hao'],[13700,'commit']]) {
      pause(Math.max(0, start + ms - Date.now()));
      n = layout();
      const composing = phase === 'ni' || phase === 'hao';
      const committed = phase === 'commit';
      assert.equal(n.settingsStatus.text === editing, composing, phase);
      assert.equal(n[field + 'Length'].text, committed ? '1 / 24' : '0 / 24');
      assert.equal(n.profilePreview.text, committed ? (field === 'name' ? '好' : '好 · 好') : before);
      assert.equal(n.saveSettings.enabled, !composing && (field === 'city' || committed));
      assert.equal(n.revertSettings.enabled, n.saveSettings.enabled);
      console.log('PASS', field, phase, 'save enabled', n.saveSettings.enabled);
    }
  }
}

function run() {
  let n = layout();
  function act(cmd) {
    assert.match(shell('uitest uiInput ' + cmd), /No Error/);
    pause(520);
    n = layout();
  }
  function click(id) {
    const a = n[id];
    assert.ok(a?.enabled && a.r > a.l && a.b > a.t, 'Expected enabled ' + id);
    act('click ' + a.x + ' ' + a.y);
  }
  assert.ok(n.settingsTitle && !n.largeText.checked && !n.saveSettings?.enabled && !n['settings-name'].text);
  const first = n.settingsTitle.b - n.settingsTitle.t;
  if (n.settingsLanguage.text === 'English') click('settingsLanguage');
  click('largeText');
  assert.ok(n.largeText.checked && n.settingsTitle.text === 'Profile');
  const a = n.previewLabel, b = n.previewSource;
  assert.ok(a && b && (a.r <= b.l || a.b <= b.t), 'Overlapping preview labels');
  assert.ok(a.l >= n['settings-name'].l - 1 && b.r <= n['settings-name'].r + 1, 'Labels outside card');
  const large = n.settingsTitle.b - n.settingsTitle.t;
  assert.ok(large > first);
  console.log('PASS', device, 'title px', first, large, 'label rows', a.b <= b.t ? 2 : 1);
  if (!n.revertSettings || n.revertSettings.b >= n.window.b - 2) {
    act('swipe ' + a.x + ' ' + a.y + ' ' + a.x + ' ' + n['settings-name'].y + ' 1250');
  }
  assert.ok(n.saveSettings && !n.saveSettings.enabled);
  click('revertSettings');
  assert.ok(!n.largeText.checked);
  if (device === '2in1') {
    click('largeText');
    assert.ok(n.largeText.checked);
    const w = n.window;
    const initialCenter = n['settings-name'].x;
    assert.ok(w.l > 0 && w.t > 0, 'Use a floating window');
    function resize(x, y) {
      const p = n.window;
      shell('uinput -M -g ' + [p.r - 2, p.b - 2, x - 2, y - 2, 750].join(' '));
      pause(650);
      n = layout();
    }
    try {
      resize(w.r - Math.round((w.r - w.l) * 0.2), w.b - 100);
      assert.ok(n.window.r - n.window.l < w.r - w.l && n.largeText.checked);
      assert.ok(n['settings-name'].x < initialCenter);
      const toggle = n.largeText;
      assert.ok(toggle.x < n.window.r && toggle.y < n.window.b);
      click('largeText');
      assert.ok(!n.largeText.checked);
      console.log('PASS resize, draft and hit testing, window px', w.r-w.l, n.window.r-n.window.l);
    } finally {
      if (n.window.r !== w.r || n.window.b !== w.b) resize(w.r, w.b);
    }
  }
}
try {
  if (process.argv.includes('--preview')) preview();
  else run();
} finally { shell('rm -f ' + file); }
