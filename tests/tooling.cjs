// No device, keys or Swift SDK needed for project generation and upgrade tests.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const root = path.resolve(__dirname, '..');
const cli = process.env.OHSWIFT_CLI || path.join(root, 'cli/oh-swift-ui.cjs');
const base = process.argv[2] || path.join(root, '.ohswiftui-local');
fs.mkdirSync(base, {recursive:true});
const work = fs.mkdtempSync(path.join(base, 'projects-'));
const read = file => fs.readFileSync(file,'utf8');
const write = (file, data) => fs.writeFileSync(file, data);
function run(ok, ...args) {
  const result = spawnSync(process.execPath,[cli,...args],{encoding:'utf8', windowsHide:true});
  assert.equal(result.status, ok ? 0 : 1, args + '\n' + result.stdout + result.stderr);
  return result.stdout + result.stderr;
}
const starter = ['--template', 'starter'];
const fresh = path.join(work,'Fresh');
const old = path.join(work,'Existing');
const mod = path.join(old,'entry');
const file = name => path.join(mod,name);
const bundle = 'com.example.hello';
const badArchive = path.join(work,'invalid.tar.gz');
write(badArchive,'invalid archive');
assert.match(run(false,'setup','--archive',badArchive), /SHA-256/);
assert.match(run(true,'--version'), /oh-swift-ui .*Swift .*aarch64/);
run(false, 'init', fresh, '--bundle', 'bad id', ...starter);
run(true, 'init', fresh, '--bundle', bundle, ...starter, '--dry-run');
assert.ok(!fs.existsSync(fresh));
run(true, 'init', fresh, '--bundle', bundle, ...starter);
run(false, 'init', fresh, '--bundle', bundle, ...starter);
assert.equal(JSON.parse(read(path.join(fresh,'AppScope/app.json5'))).app.bundleName, bundle);
assert.deepEqual(JSON.parse(read(path.join(fresh,'build-profile.json5'))).app.signingConfigs, []);
assert.equal(read(path.join(fresh,'build-profile.json5')),read(path.join(fresh,'build-profile.template.json5')));
assert.match(run(true,'upgrade',path.join(fresh,'entry')), /当前版本/);

// Assemble a plain Stage HAP with comments, existing resources and a user-owned route.
for (const name of ['AppScope','build-profile.json5','hvigor','hvigorfile.ts','oh-package.json5',
  'entry/src/main/module.json5','entry/src/main/resources','entry/src/main/ets/EntryAbility.ets']) {
  fs.cpSync(path.join(fresh,name),path.join(old,name),{recursive:true});
}
const page = file('src/main/ets/pages/Index.ets');
const original = "@Entry\n@ComponentV2\nstruct Index {\n  build() {\n    Column() {\n      Text('Existing page')\n    }\n  }\n}\n";
fs.mkdirSync(path.dirname(page), {recursive:true});
write(page, original);
const profile = file('build-profile.json5');
const stage = "{ // keep this comment\n  apiType: 'stageMode', buildOption: {}, targets: [{name:'default'},],\n}\n";
write(profile, stage);
write(file('oh-package.json5'), "{ name:'entry', version:'1.0.0', dependencies: { /* keep */ }, }\n");
write(file('hvigorfile.ts'), "import { hapTasks } from '@ohos/hvigor-ohos-plugin';\nexport default { system: hapTasks, plugins: [ /* keep */ ] };\n");
const projectProfile = read(path.join(old,'build-profile.json5'));
const before = () => fs.readdirSync(old,{recursive:true}).sort().map(f => {
  const p = path.join(old,f);
  return [f,fs.statSync(p).isFile() ? read(p) : ''];
});
const initial = before();
if (process.argv[3]) {
  const har = path.resolve(process.argv[3]);
  const newApp = path.join(work, 'KitPage');
  run(false, 'init', newApp, '--bundle', bundle, '--har', har, '--template', 'starter');
  run(false, 'init', newApp, '--bundle', bundle, '--har', har + '.missing');
  run(true, 'init', newApp, '--bundle', bundle);
  // The public sample must use the same integration as an ordinary CLI consumer.
  const sample = path.join(root, 'examples/QuickStart');
  for (const file of ['build-profile.template.json5', 'entry/build-profile.json5',
    'entry/oh-package.json5', 'entry/hvigorfile.ts']) {
    const normalized = dir => read(path.join(dir, file)).replace(/\r\n/g, '\n');
    assert.equal(normalized(sample), normalized(newApp), 'QuickStart differs from CLI init: ' + file);
  }
  const main = path.join(sample, 'entry/src/main');
  const page = read(path.join(main, 'ets/pages/Index.ets'));
  assert.match(page, /import \{ SwiftNode \} from '@codelably\/oh-swift-ui'/);
  assert.doesNotMatch(page, /libquickstart|NodeContent/);
  assert.deepEqual(fs.readdirSync(main, { recursive: true }).filter(f => /\.(c|cc|cpp|h|hpp)$/.test(f)), []);
  console.log('PASS QuickStart uses the public HAR, with no application-side C++ host');
  const existing = path.join(work, 'KitExisting');
  fs.cpSync(old, existing, {recursive:true});
  const entry = path.join(existing, 'entry');
  assert.match(run(true, 'add', entry, '--dry-run'), /仅预览/);
  assert.ok(!fs.existsSync(path.join(entry, 'oh-swift-ui')));
  run(true, 'add', entry);
  const route = path.join(entry, 'src/main/ets/pages/Index.ets');
  assert.equal(read(route), original);
  write(route, "import { SwiftNode } from '@codelably/oh-swift-ui';\n" +
    original.replace("Text('Existing page')", 'SwiftNode()'));
  for (const dir of [entry, path.join(newApp, 'entry')]) {
    assert.match(read(path.join(dir, 'oh-package.json5')), /file:\.\/oh-swift-ui\/oh-swift-ui.har/);
    assert.deepEqual(fs.readFileSync(path.join(dir,'oh-swift-ui/oh-swift-ui.har')), fs.readFileSync(har));
    assert.match(read(path.join(dir, 'src/main/ets/pages/Index.ets')), /@codelably\/oh-swift-ui/);
    assert.ok(!fs.existsSync(path.join(dir, 'src/main/ets/pages/SwiftNode.ets')));
    assert.ok(!fs.existsSync(path.join(dir, 'src/main/cpp/oh-swift-ui/bridge.cpp')));
    assert.match(run(true, 'upgrade', dir, '--apply'), /当前版本/);
  }
  console.log('PASS Kit HAR init, add and upgrade without duplicate host sources');
}
const ui = path.join(work, 'Page');
const extra = path.join(work, 'Embedded');
const uiModule = path.join(ui, 'entry');
const pageDriver = require(path.join(path.dirname(cli), 'page.cjs'));
const images = path.join(work, 'Images');
fs.mkdirSync(images);
for (const name of ['tea.png', 'tea-tin.JPG', 'details_2.jpeg', 'notes.txt']) write(path.join(images, name), 'test');
assert.deepEqual(pageDriver.imageFiles(work).map(file => path.basename(file)), ['details_2.jpeg', 'tea-tin.JPG', 'tea.png']);
write(path.join(images, 'tea.jpeg'), 'duplicate');
assert.throws(() => pageDriver.imageFiles(work), /重复/);
fs.unlinkSync(path.join(images, 'tea.jpeg'));
write(path.join(images, 'bad name.png'), 'invalid');
assert.throws(() => pageDriver.imageFiles(work), /无效/);
const badSDK = path.join(work, 'bad-sdk');
fs.mkdirSync(badSDK);
write(path.join(badSDK, 'page.json'), '{}');
assert.throws(() => pageDriver.loadPageSDK(badSDK, {}, 'unknown'), /版本不匹配/);
write(path.join(badSDK, 'page.json'), JSON.stringify({schema: 1, revision: 'test', pageABI: 2}));
assert.throws(() => pageDriver.loadPageSDK(badSDK, {}, 'test'), /ABI 不匹配，预期 3，实际 2/);
const extraModule = path.join(extra, 'entry');
const options = ['--template', 'openswiftui'];
run(false, 'init', ui, '--bundle', bundle, '--template', 'unknown');
run(true, 'init', ui, '--bundle', bundle, ...options, '--dry-run');
assert.ok(!fs.existsSync(ui));
run(true, 'init', ui, '--bundle', bundle, ...options);
const index = path.join(uiModule, 'src/main/swift/Index.swift');
assert.match(read(index), /@State.*Hello World[\s\S]*onTapGesture[\s\S]*Welcome/);
assert.match(read(path.join(uiModule, 'src/main/ets/pages/Index.ets')), /SwiftNode\(\)/);
write(index, read(index).replace('Welcome', 'Custom greeting'));
run(false, 'upgrade', uiModule, '--template', 'starter', '--apply');
assert.match(run(true, 'upgrade', uiModule, '--apply'), /当前版本/);
assert.match(read(index), /Custom greeting/);
fs.cpSync(old, extra, {recursive:true});
assert.match(run(true, 'add', extraModule, ...options, '--dry-run'), /仅预览/);
assert.ok(!fs.existsSync(path.join(extraModule, 'oh-swift-ui')));
assert.match(run(true, 'add', extraModule, ...options, '--apply'), /SwiftNode\(\)/);
const route = path.join(extraModule, 'src/main/ets/pages/Index.ets');
assert.equal(read(route), original);
assert.equal(read(path.join(extra, 'build-profile.json5')), projectProfile);
write(route, "import { SwiftNode } from './SwiftNode';\n" + original.replace("Text('Existing page')", 'SwiftNode()'));
console.log('PASS OpenSwiftUI page creation, upgrade, integration and route preservation');
assert.match(run(true,'add',mod,...starter,'--dry-run'), /仅预览/);
assert.deepEqual(before(),initial);
write(profile,stage.replace('buildOption: {}','buildOption: {externalNativeOptions: {}}'));
assert.match(run(false,'add',mod,...starter,'--apply'),/原生构建/);
write(profile,stage);
const panel = file('src/main/ets/pages/SwiftPanel.ets');
write(panel,'user content');
const collision = before();
assert.match(run(false,'add',mod,...starter,'--apply'), /文件冲突/);
assert.deepEqual(before(),collision);
fs.unlinkSync(panel);
run(true,'add',mod,...starter,'--apply');
assert.equal(read(page),original);
assert.equal(read(path.join(old,'build-profile.json5')),projectProfile);
assert.match(read(profile),/keep this comment/);
assert.match(read(file('oh-package.json5')),/keep/);
assert.match(read(file('hvigorfile.ts')),/ohSwiftUI\(\).*keep/);
assert.match(run(false,'add',mod,...starter,'--apply'),/已接入/);
console.log('PASS init, add preview, conflicts, comments, existing page and root profile preserved');

// Simulate an older managed release. Upgrade may refresh the plugin but never user code.
const plugin = file('oh-swift-ui/plugin.ts');
const metadata = file('oh-swift-ui/module.json');
const current = read(plugin);
const previous = current + '// previous version\n';
const manifest = JSON.parse(read(metadata));
delete manifest.template; // dev.1 did not have a template identifier
assert.equal(manifest.version, require('../package.json').version);
const answer = file('src/main/swift/Answer.swift');
write(answer, read(answer).replace('40 + 2','40 + 3'));
write(plugin, previous);
assert.match(run(false,'upgrade',mod,'--apply'),/已手动修改/);
assert.equal(read(plugin),previous);
manifest.managed['oh-swift-ui/plugin.ts'] = createHash('sha256').update(previous.replace(/\r\n/g,'\n')).digest('hex');
write(metadata, JSON.stringify(manifest));
run(true,'upgrade',mod);
assert.equal(read(plugin),previous);
run(true,'upgrade',mod,'--apply');
assert.equal(read(plugin),current);
assert.match(read(answer),/40 \+ 3/);
assert.match(run(true,'upgrade',mod,'--apply'),/当前版本/);
write(page, "import { SwiftPanel } from './SwiftPanel';\n" + original.replace('    }\n  }', '      SwiftPanel()\n    }\n  }'));
console.log('PASS upgrade protects edits, refreshes managed files and is idempotent');
if (process.argv[2]) console.log(work);
else if (path.dirname(work) === base && /^projects-[a-zA-Z0-9]{6}$/.test(path.basename(work))) {
  fs.rmSync(work, {recursive:true});
}
