// Fresh openswiftui launch on one dedicated test device. Use an English keyboard.
// This test replaces the test device's clipboard with test data.
const assert = require('node:assert/strict');
const { pid, shell, pause, layout, input, point, click, cleanup } = require('./quickstart-device.cjs');
const base = '../examples/QuickStart/entry/src/main/resources/';
function messages(locale) {
  const entries = require(base + locale + '/element/settings.json').string;
  const result = Object.fromEntries(entries.map(({name, value}) => [name, value]));
  assert.equal(Object.keys(result).length, entries.length);
  return result;
}
const zh = messages('base');
const en = messages('en');
assert.deepEqual(Object.keys(zh).sort(), Object.keys(en).sort());

function currentWindow() {
  const windows = shell("hidumper -s WindowManagerService -a '-a'");
  const id = windows.match(/^Focus window:\s*(\d+)/m)?.[1];
  assert.ok(id && windows.split('\n').some(line => {
    const fields = line.trim().split(/\s+/);
    return fields[0].startsWith('quickstart') && fields[2] === pid && fields[3] === id;
  }), 'QuickStart must own the focused window');
  return id;
}

function accessibility(strings, checked) {
  const tree = shell("hidumper -s WindowManagerService -a '-w " + currentWindow() + " -accessibility'");
  function node(id) {
    const item = tree.split('compid: ').find(s => s.startsWith(id + '\n') || s.startsWith(id + '\r\n'));
    assert.ok(item, 'Missing accessibility node ' + id);
    return item.split('childTree:')[0];
  }
  for (const [id, label, hint] of [['name', strings.settings_name, strings.settings_name_hint],
                                  ['city', strings.settings_city, strings.settings_city_hint]]) {
    const field = node('settings-' + id);
    assert.ok(field.includes('accessibilityText: ' + label) && field.includes('hint: ' + hint), id);
  }
  const toggle = node('largeText');
  assert.ok(toggle.includes('accessibilityText: ' + strings.settings_large));
  assert.ok(toggle.includes('checkable: 1') && toggle.includes('checked: ' + Number(checked)));
  assert.ok(node('saveSettings').includes('text: ' + strings.settings_save));
}

function run() {
  let nodes = layout();
  function refresh() {
    pause(400);
    nodes = layout();
    // A keyboard window transition can yield a transient empty accessibility tree.
    for (let retry = 0; retry < 3 && !Object.keys(nodes).length; ++retry) {
      pause(250);
      nodes = layout();
    }
  }
  function tap(id) { click(nodes[id]); refresh(); }
  function key(code) { input('keyEvent ' + code); }
  function tab(id, reverse = false) {
    key(reverse ? '2047 2049' : '2049');
    refresh();
    assert.ok(nodes[id]?.focused, 'Expected keyboard focus on ' + id);
  }
  function tabToCity() {
    key(2049);
    refresh();
    // The first Tab after a touch can activate keyboard navigation.
    if (nodes['settings-name'].focused) tab('settings-city');
    assert.ok(nodes['settings-city'].focused);
  }
  tap('openSettings');
  const lang = nodes.settingsTitle.text === zh.settings_title ? zh : en;
  const other = lang === zh ? en : zh;
  assert.equal(nodes.settingsTitle.text, lang.settings_title);
  assert.ok(!nodes.saveSettings.enabled && !nodes.revertSettings.enabled);
  assert.ok(!nodes['settings-name'].text && !nodes['settings-city'].text && !nodes.largeText.checked,
    'Restart the sample to begin with an empty test session');
  accessibility(lang, false);
  tap('settings-name');
  assert.ok(nodes['settings-name'].focused);
  key(2017); // a
  key('2072 2017'); // Ctrl+A
  key(2018); // replace selection with b
  refresh();
  assert.equal(nodes['settings-name'].text, 'b');
  assert.equal(nodes.nameLength.text, '1 / 24');
  key('2072 2017');
  key('2072 2019'); // Ctrl+C
  tabToCity();
  key('2072 2038'); // Ctrl+V
  refresh();
  assert.ok(nodes['settings-city'].text === 'b', 'Paste did not copy the selected fixture');
  assert.equal(nodes.cityLength.text, '1 / 24');
  tab('settings-name', true);
  tab('settings-city');
  tab('largeText');
  tab('saveSettings');
  assert.equal(nodes.profilePreview.text, 'b · b');
  assert.ok(nodes.saveSettings.enabled && nodes.revertSettings.enabled);
  const events = shell('hilog -x -P ' + pid + ' -T OHSettings');
  for (const event of ['selection active', 'focus=name', 'focus=city', 'paste']) {
    assert.ok(events.includes(event), event);
  }
  console.log('PASS selection, replacement, paste, Tab / Shift+Tab and Swift preview');
  const title = nodes.settingsTitle.height;
  const preview = nodes.profilePreview.height;
  tap('largeText');
  assert.ok(nodes.largeText.checked && nodes.settingsTitle.height > title && nodes.profilePreview.height > preview);
  console.log('PASS title and preview heights (px)', title, nodes.settingsTitle.height, preview, nodes.profilePreview.height);
  tap('settingsLanguage');
  assert.equal(nodes.settingsTitle.text, other.settings_title);
  assert.equal(nodes.settingsStatus.text, other.settings_draft);
  assert.equal(nodes.profilePreview.text, 'b · b');
  accessibility(other, true);
  console.log('PASS localized resources and accessibility tree in both languages');
  currentWindow();
  assert.ok(nodes.saveSettings.enabled);
  shell('uinput -M -b ' + point(nodes.saveSettings) + ' 0');
  refresh();
  assert.equal(nodes.settingsStatus.text, other.settings_saved);
  assert.ok(!nodes.saveSettings.enabled && !nodes.revertSettings.enabled);
  tap('largeText');
  assert.ok(!nodes.largeText.checked);
  tap('revertSettings');
  assert.ok(nodes.largeText.checked && !nodes.revertSettings.enabled);
  tap('largeText');
  assert.ok(nodes.revertSettings.enabled);
  tap('closeSettings');
  tap('openSettings');
  assert.equal(nodes.profilePreview.text, 'b · b');
  assert.ok(nodes.largeText.checked && !nodes.revertSettings.enabled);
  assert.equal(nodes.settingsTitle.text, lang.settings_title);
  tap('settings-name');
  key('2072 2017');
  input('text abcdefghijklmnopqrstuvwxy');
  refresh();
  assert.equal(nodes.nameLength.text, '25 / 24');
  tabToCity();
  tab('largeText');
  assert.equal(nodes.settingsStatus.text, lang.settings_limit);
  assert.ok(!nodes.saveSettings.enabled && nodes.revertSettings.enabled);
  tap('revertSettings');
  assert.equal(nodes['settings-name'].text, 'b');
  assert.equal(nodes.profilePreview.text, 'b · b');
  console.log('PASS rejected overlength draft and restored saved text');
  key('Back');
  refresh();
  assert.ok(nodes.openSettings);
  console.log('PASS mouse double-click save, revert, discard, reopen and system back');
}

try { run(); } finally { cleanup(); }
