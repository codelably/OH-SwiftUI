// Compile each expression in its own module invocation. A missing API must not
// hide another failure, and a frontend crash is never an "unsupported" result.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync, spawnSync} = require('node:child_process');
const {loadPageSDK, pageArgs} = require('../cli/page.cjs');
const lock = require('../toolchain/swift-ohos.json');

const cases = [
  ['Text', 'Text("Hello")'],
  ['lineLimit', 'Text("Hello").lineLimit(2)'],
  ['Image', 'Image(systemName: "star")'],
  ['Button', 'Button("Tap") {}'],
  ['Divider', 'Divider()'],
  ['Spacer', 'HStack { Text("A"); Spacer(minLength: 8); Text("B") }'],
  ['VStack', 'VStack(spacing: 8) { Text("A"); Text("B") }'],
  ['HStack', 'HStack(spacing: 8) { Text("A"); Text("B") }'],
  ['ZStack', 'ZStack { Text("A"); Text("B") }'],
  ['ScrollView', 'ScrollView { Text("A") }'],
  ['LazyVStack', 'LazyVStack { Text("A") }'],
  ['State', 'Button(String(count)) { count += 1 }', '@State private var count = 0'],
  ['Binding', 'Button(String(value)) { value += 1 }', '@Binding var value: Int'],
  ['Environment', 'Text(enabled ? "on" : "off")', '@Environment(\\.isEnabled) var enabled'],
  ['padding', 'Text("A").padding(8)'],
  ['frame', 'Text("A").frame(width: 220, height: 60)'],
  ['background', 'Text("A").background(Color.blue)'],
  ['foregroundStyle', 'Text("A").foregroundStyle(Color.red)'],
  ['font', 'Text("A").font(.system(size: 20))'],
  ['cornerRadius', 'Text("A").cornerRadius(8)'],
  ['onTapGesture', 'Text("A").onTapGesture {}'],
  ['disabled', 'Button("A") {}.disabled(true)'],
  ['onAppear', 'Text("A").onAppear {}'],
  ['onDisappear', 'Text("A").onDisappear {}'],
  ['List', 'List { Text("A") }'],
  ['ForEach', 'ForEach([1, 2], id: \\.self) { n in Text(String(n)) }'],
  ['TextField', 'TextField("Name", text: $name)', '@State private var name = ""'],
  ['Toggle', 'Toggle("On", isOn: $enabled)', '@State private var enabled = false'],
  ['Slider', 'Slider(value: $value, in: 0...1)', '@State private var value = 0.5'],
  ['Picker', 'Picker("A", selection: $value) { Text("A") }', '@State private var value = 0'],
  ['NavigationStack', 'NavigationStack { Text("A") }'],
  ['NavigationLink', 'NavigationLink(destination: Text("B")) { Text("A") }'],
  ['sheet', 'Text("A").sheet(isPresented: $shown) { Text("B") }', '@State private var shown = false'],
  ['alert', 'Text("A").alert("Alert", isPresented: $shown) { Button("OK") {} }', '@State private var shown = false']
];

// Keep the original denominator stable across releases.
const extensions = [
  ['SwiftNodeContext', 'Button("Submit") { node.send("submit", node.input) }', '@Environment(\\.swiftNode) private var node'],
  ['SwiftNodeScale', 'Text("Size").environment(\\.swiftNodeFontScale, 1.5)'],
  ['OnChange', 'Text("Count").onChange(of: count) { _, _ in }', '@State private var count = 0'],
  ['Color', 'Color.red'],
  ['ImageFit', 'Image("tea").resizable().scaledToFit()'],
  ['ImageFill', 'Image("tea").resizable().scaledToFill()'],
  ['Opacity', 'Color.blue.opacity(0.5)'],
  ['Overlay', 'Color.red.overlay(Color.blue.frame(width: 20, height: 20))'],
  ['ClipShape', 'Color.blue.clipShape(RoundedRectangle(cornerRadius: 12))'],
  ['WeightedFont', 'Text("Tea").font(.system(size: 20, weight: .bold))']
];

const root = path.resolve(__dirname, '..');
const home = path.resolve(process.env.OHSWIFT_HOME || path.join(root, '.ohswiftui-local'));
const sdk = path.join(home, lock.version);
const pinned = path.join(sdk, 'paths.json');
const config = JSON.parse(fs.readFileSync(fs.existsSync(pinned) ? pinned : path.join(home, 'paths.json')));
const frontend = process.env.OHSWIFT_FRONTEND || config.frontend;
const version = execFileSync(frontend, ['-version'], {encoding:'utf8'}).split(/\r?\n/)[0];
if (!version.includes('Swift version ' + lock.swift + ' ')) throw Error(version);
const revision = fs.readFileSync(path.join(__dirname, '../toolchain/openswiftui/OpenSwiftUI.rev'), 'utf8').trim();
const page = loadPageSDK(path.resolve(process.env.OHSWIFTUI_SDK || config.pageSDK || path.join(sdk, 'page-sdk')), lock, revision);
const work = path.join(home, 'compatibility', lock.abi);
fs.mkdirSync(work, {recursive:true});
const controls = path.join(root, 'runtime/openswiftui/Controls.swift');
const args = pageArgs(page, lock, work, process.env.OHSWIFT_NATIVE || config.native);
const results = [];
for (const [name, expression, property = ''] of [...cases, ...extensions]) {
  const source = path.join(work, 'Probe' + name + '.swift');
  const object = source + '.o';
  fs.writeFileSync(source, 'import OpenSwiftUICore\nstruct Probe: View {\n  ' + property +
    '\n  var body: some View {\n    ' + expression + '\n  }\n}\n');
  if (fs.existsSync(object)) fs.unlinkSync(object);
  const run = spawnSync(frontend, [...args, '-c', '-Onone', controls, path.join(root, 'runtime/openswiftui/SwiftNode.swift'), source, '-o', object],
    {windowsHide:true, encoding:'utf8', timeout:60000, maxBuffer:4194304});
  if (run.error) throw run.error;
  fs.writeFileSync(source + '.log', run.stderr);
  const diagnostic = run.stderr.split(/\r?\n/).find(line => line.includes(': error:'));
  if (run.status === 0) {
    const header = fs.readFileSync(object).subarray(0, 20);
    if (header.readUInt32BE() !== 0x7f454c46 || header.readUInt16LE(18) !== 183) throw Error(object);
  } else if (run.status !== 1 || !diagnostic?.includes(path.basename(source) + ':')) {
    throw Error(name + ': ' + run.stderr.slice(0, 1200));
  }
  const error = diagnostic?.split(': error: ')[1];
  results.push({name, expression, property, compiled: run.status === 0, error});
  console.log(name, error || 'OK');
}
const additional = results.splice(cases.length);
fs.writeFileSync(path.join(work, 'results.json'), JSON.stringify({version, revision, target:lock.target, results, additional}, null, 2));
console.log(additional.filter(r => r.compiled).length + '/' + extensions.length + ' additional probes compiled');
require('node:assert/strict').deepEqual(additional.filter(r => !r.compiled), []);
console.log(results.filter(r => r.compiled).length + '/' + cases.length + ' compiled');
const missing = ['ScrollView','LazyVStack','List','TextField','Toggle','Slider','Picker',
  'NavigationStack','NavigationLink','sheet','alert'];
require('node:assert/strict').deepEqual(results.filter(r => !r.compiled).map(r => r.name), missing,
  'Compiler results changed. Check the failing probes and update the public compatibility matrix.');
