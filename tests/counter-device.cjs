// Run on a dedicated device, NativeHost home screen visible. Do not touch during the test.
const assert = require('node:assert/strict');
const { bundle, pid, status, shell, pause, capture: screenshot, layout, input, point, click, cleanup } =
  require('./native-host-device.cjs');
const usesOpenSwiftUI = process.argv.includes('--openswiftui');
const evidence = process.argv.includes('--capture');
const capture = name => screenshot((usesOpenSwiftUI ? 'openswiftui-' : 'default-') + name);
let lastVersion = 0;
let lastCount = -1;
let buttonWidth = 0;
function verify(expected) {
  const nodes = layout();
  const title = '点击次数：' + expected;
  assert.equal(nodes.counterValue?.text, title, 'ArkUI text');
  const frames = shell('hilog -x -P ' + pid + ' -T OHCounter | tail -n 1');
  assert.ok(frames.endsWith('frame=0 ' + title), 'Expected successful drawing of ' + title + ', got ' + frames);
  if (usesOpenSwiftUI) {
    const line = shell('hilog -x -P ' + pid + ' -T OHViewGraph | tail -n 1');
    const match = line.match(/v=(\d+) y=(\d+) h=(\d+) w=(\d+) lines=(\d+) argb=([\da-f]+) pressed=0 flush=0 点击次数：(\d+)$/i);
    assert.ok(match, line);
    assert.equal(Number(match[7]), expected);
    assert.equal(Number(match[2]), expected % 2 ? 100 : 90);
    assert.ok(Math.abs(Number(match[3]) - (expected % 2 ? 80 : 90)) <= 1, line);
    buttonWidth = Number(match[4]);
    assert.equal(Number(match[5]), 2, line);
    assert.equal(match[6].toLowerCase(), 'ff146352');
    if (expected > lastCount) assert.ok(Number(match[1]) > lastVersion, line);
    if (expected === 1 || (evidence && lastCount === -1)) console.log(line);
    lastCount = expected;
    lastVersion = Number(match[1]);
  }
  return nodes;
}

function referencePage() {
  function read() {
    const nodes = layout();
    assert.ok(nodes.counterCanvas && !nodes.counterButton && !nodes.counterInput);
    const line = shell('hilog -x -P ' + pid + ' -T OHViewGraph | tail -n 1');
    const match = line.match(/v=(\d+) y=160 h=60 w=(\d+) lines=1 .*pressed=0 flush=0/);
    assert.ok(match, line);
    return { nodes, version: Number(match[1]), width: Number(match[2]) };
  }
  click(layout().openReference);
  const first = read();
  if (evidence) capture('reference-before');
  click(first.nodes.counterCanvas, .5, .86);
  const next = read();
  assert.ok(next.version > first.version);
  if (evidence) capture('reference-after');
  click(next.nodes.resizeCounter);
  const narrow = read();
  assert.ok(narrow.width < first.width);
  input('keyEvent Back');
  click(layout().openReference);
  click(read().nodes.closeCounter);
  assert.ok(layout().openCounter);
  console.log('ContentView tap, resize and remount passed');
}

function run() {
  if (usesOpenSwiftUI) referencePage();
  click(layout().openCounter);
  let nodes = verify(0);
  const canvas = nodes.counterCanvas;
  const originalWidth = buttonWidth;
  const increaseX = usesOpenSwiftUI ? 0.25 : 0.5;
  if (evidence) capture('before');
  for (const kind of ['canvas', 'native']) {
    const base = kind === 'canvas' ? 0 : 100;
    for (let i = 1; i <= 100; i++) {
      if (kind === 'canvas') click(canvas, increaseX, 0.71);
      else click(nodes.counterButton);
      if (usesOpenSwiftUI && kind === 'canvas' && i === 1) {
        nodes = verify(1);
        if (evidence) capture('after');
        if (process.argv.includes('--single')) return;
      }
      if (i % 10 === 0) {
        nodes = verify(base + i);
        console.log(kind, i, nodes.counterValue.text);
      }
    }
  }
  click(canvas, 0.5, 0.25);
  input('swipe ' + point(canvas, increaseX, 0.71) + ' ' + point(canvas, increaseX, 0.2) + ' 600');
  if (usesOpenSwiftUI) {
    click(canvas, 0.5, 0.75);
    input('swipe ' + point(canvas, .25, .75) + ' ' + point(canvas, .75, .75) + ' 600');
  }
  input('swipe ' + point(nodes.counterButton) + ' ' + point(nodes.counterValue) + ' 600');
  verify(200);
  click(nodes.resizeCounter);
  nodes = verify(200);
  assert.ok(nodes.counterCanvas.width < canvas.width);
  if (usesOpenSwiftUI) {
    assert.ok(buttonWidth > 0 && buttonWidth < originalWidth);
    if (evidence) capture('compact');
  }
  click(nodes.counterCanvas, 0.12, 0.71);
  verify(201);
  input('keyEvent Home');
  pause(900);
  assert.match(shell(status), /state #BACKGROUND/);
  assert.match(shell('aa start -a EntryAbility -b ' + bundle + ' -W'), /start ability successfully/);
  nodes = verify(201);
  click(nodes.resizeCounter);
  nodes = verify(201);
  assert.equal(nodes.counterCanvas.width, canvas.width);
  if (usesOpenSwiftUI) assert.equal(buttonWidth, originalWidth);
  click(nodes.counterCanvas, usesOpenSwiftUI ? 0.4 : 0.9, 0.71);
  verify(202);
  if (usesOpenSwiftUI) {
    click(nodes.counterCanvas, .75, .75);
    verify(0);
    console.log('Independent reset button passed');
  }
  console.log('Outside, drag, resize and foreground restoration passed');
  input('keyEvent Back');
  for (let i = 1; i <= 20; i++) {
    click(layout().openCounter);
    nodes = verify(0);
    click(nodes.closeCounter);
    assert.ok(shell('hilog -x -P ' + pid + ' -T OHCounter | tail -n 1').endsWith('released'));
    if (i % 5 === 0) console.log('Unmounted', i);
  }
  assert.ok(layout().openCounter);
  console.log('NativeHost counter passed');
}

try { run(); } finally { cleanup(); }
