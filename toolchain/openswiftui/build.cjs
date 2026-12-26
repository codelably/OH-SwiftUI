// Standalone OpenSwiftUI cross-compile. Does not alter upstream checkouts or the sample HAP.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../..');
const local = path.join(root, '.ohswiftui-local');
const work = path.join(local, 'openswiftui');
const page = process.argv.includes('--page');
const out = path.join(work, page ? 'page' : 'ohos', 'arm64-v8a');
const full = page || process.argv.includes('--scan');
const lock = require('../../toolchain/swift-ohos.json');
const paths = require('../../.ohswiftui-local/paths.json');
const native = process.env.OHSWIFT_NATIVE || paths.native;
const frontend = process.env.OHSWIFT_FRONTEND || paths.frontend;
const sdk = path.join(local, lock.version);
const resource = path.join(sdk, 'resource');
const runtime = path.join(sdk, 'providers/driver/build/swift/lib/swift/ohos/libswiftCore.so');
const sysroot = path.join(native, 'sysroot');
const bin = name => path.join(native, 'llvm/bin', name + (process.platform === 'win32' ? '.exe' : ''));
const read = name => fs.readFileSync(path.join(__dirname, name), 'utf8').trim();
const pins = JSON.parse(read('Package.resolved')).pins;
const compute = pins.find(p => p.identity === 'compute');
const rev = read('OpenSwiftUI.rev');
const run = (exe, args, cwd = out) => execFileSync(exe, args, {
  cwd, windowsHide: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit']
});
fs.mkdirSync(out, {recursive:true});
run(process.execPath, ['cli/oh-swift-ui.cjs', 'doctor'], root);
function extract(name, url, ref, paths) {
  assert.match(ref, /^[0-9a-f]{40}$/);
  const submodule = path.join(work, 'Compute/Submodules/swift-runtime-headers');
  const dir = name === 'SwiftHeaders' && fs.existsSync(path.join(submodule, '.git'))
    ? submodule : path.join(work, name);
  if (!fs.existsSync(path.join(dir, '.git'))) run('git', ['init', '-q', dir]);
  const git = args => run('git', ['-c', 'safe.directory=' + dir.replaceAll('\\', '/'), ...args], dir);
  try {
    git(['rev-parse', '--verify', '--quiet', ref + '^{commit}']);
  } catch {
    git(['fetch', '--depth', '1', url, ref]);
  }
  assert.equal(git(['rev-parse', '--verify', ref + '^{commit}']).trim(), ref);
  const archive = path.join(work, name + '.tar');
  git(['-c', 'core.autocrlf=false', 'archive', '--format=tar', '--output=' + archive, ref, '--', ...paths]);
  const dest = path.join(out, name);
  fs.mkdirSync(dest, {recursive:true});
  run('tar', ['-xf', archive, '-C', dest]);
  console.log(name, ref);
  return dest;
}
const ui = extract('OpenSwiftUI', 'https://github.com/OpenSwiftUIProject/OpenSwiftUI.git', rev,
  full ? ['LICENSE', 'Package.swift', 'Sources/OpenSwiftUICore', 'Sources/OpenSwiftUI_SPI']
       : ['LICENSE', 'Sources/OpenSwiftUICore/Data/Util']);
const dir = extract('Compute', compute.location, compute.state.revision, ['LICENSE', 'Sources']);
const src = path.join(dir, 'Sources');
const cx = path.join(src, 'ComputeCxx');
const headers = extract('SwiftHeaders', 'https://github.com/jcmosc/swift-runtime-headers.git',
  '626688ce65f43a83d5822532e1c9e85f92e21106', ['include', 'stdlib']);
const common = ['--target=aarch64-linux-ohos', '--sysroot=' + sysroot, '-D__OHOS_API__=' + lock.minApi,
  '-ffile-prefix-map=' + root + '=/OH-SwiftUI'];
const flags = [...common, '-fPIC', '-O1', '-std=c++20', '-D_GNU_SOURCE', '-DCOMPILED_WITH_SWIFT',
  '-DPURE_BRIDGING_MODE', '-I' + __dirname, '-include', path.join(__dirname, 'reverse.hpp'),
  ...['Platform/include','SwiftCorelibsCoreFoundation/include','Utilities/include',
    'ComputeCxx/include','ComputeCxx/internalInclude','ComputeCxx'].map(p => '-I' + path.join(src,p)),
  ...['include','stdlib/include','stdlib/public/SwiftShims'].map(p => '-I' + path.join(headers,p))];
// Only adjust the extracted copy. Clang 15 requires explicit dependent return types.
for (const item of fs.readdirSync(src, {recursive: true}).filter(p => /\.(cpp|h)$/.test(p))) {
  const file = path.join(src, item);
  const input = fs.readFileSync(file, 'utf8');
  const output = input.replace(/^(?:vector|ForwardList|indirect_pointer_vector)<.+>::(?:iterator|reference|const_reference)(?= \w+<|$)/gm, 'typename $&')
    .replace(/IAG_SWIFT_NAME\(TreeElement\.(?:Values|Children)\.next\([^)]+\)\)/g, '')
    .replaceAll('OutputEdge(output)', 'OutputEdge{output}')
    .replace(/(IAGClosureStorage|IAGAttributeInfo|IAGTreeElement(?:Value|Child)Iterator|ValueLayoutReader)\(([^\n;]+)\);/g, '$1{$2};')
    .replace('Observer(callback, observer_id)', 'Observer{callback, static_cast<uint64_t>(observer_id)}')
    .replace(/new NodeCache::Item\(([^;]+)\);/g, 'new NodeCache::Item{$1};')
    .replace('infos.reserve(descriptors.size());', [
      'infos.reserve(descriptors.size());',
      '        vector<const void *, 8, uint64_t> addresses;',
      '        for (auto descriptor : descriptors) addresses.push_back(descriptor);'
    ].join('\n'))
    .replace('static_cast<const void *[]>(descriptors.data())', 'addresses.data()')
    .replace(/DataItem\(RangeItem\(([^()]+)\)\)/g, 'DataItem{RangeItem{$1}}')
    .replace(/(ExistentialItem|HeapRefItem)\(RangeItem\((.+)\), (true|false|&type)\)/g, '$1{RangeItem{$2}, $3}')
    .replace('#include <ptrauth.h>', '#if TARGET_OS_MAC && TARGET_OS_OSX\n#include <ptrauth.h>\n#endif')
    .replace(/InputEdge::Comparator\(([^;()]+)\);/g, 'InputEdge::Comparator{$1};')
    .replace(/(\b(?:input_options|options) & IAGInputOptionsUnprefetched)(?=\};|,\s*IAGInputOptionsUnprefetched \| IAGInputOptionsAlwaysEnabled\};)/g,
      'static_cast<IAGInputOptions>($1)')
    .replace('new (&new_node->value) T(args...);', 'new (&new_node->value) T{args...};')
    .replaceAll('std::ranges::reverse_view(', 'ohswiftui::reversed(');
  if (output !== input) fs.writeFileSync(file, output);
}
function compile(file, object) {
  run(bin('clang++'), [...flags, '-c', file, '-o', object]);
  console.log(object, 'OK');
}
const sw = ['-frontend', '-parse-as-library', '-package-name', 'OpenSwiftUI', '-module-name', 'OHCoreProbe',
  '-target', lock.target, '-sdk', sysroot, '-resource-dir', resource, '-I', path.join(resource, 'ohos'),
  '-module-cache-path', path.join(out,'module-cache')];
const core = path.join(ui, 'Sources/OpenSwiftUICore');
run(frontend, [...sw, '-c', '-O', '-o', 'State.o', path.join(core,'Data/Util/VersionSeed.swift'),
  path.join(core,'Data/Util/BloomFilter.swift'), path.join(root,'tests/openswiftui/probe.swift')]);
console.log('State.o OK');
const objects = ['State.o'];
for (const file of ['Utilities/Heap.cpp', 'Utilities/HashTable.cpp', 'ComputeCxx/UniqueID/IAGUniqueID.cpp',
  'ComputeCxx/Graph/KeyTable.cpp', path.join(root,'tests/openswiftui/probe.cpp')]) {
  const object = path.basename(file, '.cpp') + '.o';
  compile(path.resolve(src, file), object);
  objects.push(object);
}
fs.copyFileSync(runtime, path.join(out,'libswiftCore.so'));
fs.copyFileSync(path.join(native,'llvm/lib/aarch64-linux-ohos/libc++_shared.so'), path.join(out,'libc++_shared.so'));
run(bin('clang++'), [...common, '-pie', '-Wl,--no-undefined', '-Wl,-rpath,$ORIGIN',
  path.join(resource, 'ohos/aarch64/swiftrt.o'), ...objects, '-L.', '-lswiftCore', '-lohcrypto', '-o', 'foundation-probe']);
const info = run(bin('llvm-readelf'), ['-h','-d','foundation-probe']);
assert.match(info, /Machine:\s+AArch64/);
assert.match(info, /Shared library: \[libswiftCore\.so\]/);
console.log('Linked', path.join(out, 'foundation-probe'));
// Compile the actual graph translation unit independently. It is not part of the probe executable.
compile(path.join(cx, 'Graph/Graph.cpp'), 'Graph.o');
assert.match(run(bin('llvm-readelf'), ['-h','Graph.o']), /Machine:\s+AArch64/);

// Require all graph objects, modules and links to succeed. The Core scan is diagnostic.
if (full) {
  const {execFile} = require('node:child_process');
  const execute = require('node:util').promisify(execFile);
  const queue = fs.readdirSync(cx, { recursive: true }).filter(p => p.endsWith('.cpp')).sort();
  const graphObjects = queue.map(name => 'scan/' + name.replace(/[\\/]/g, '_') + '.o');
  const results = {};
  const scan = path.join(out, 'scan');
  fs.mkdirSync(scan, {recursive:true});
  async function check(name, exe, args) {
    try {
      await execute(exe, args, {cwd: out, windowsHide: true, maxBuffer: 4 * 1024 * 1024});
      results[name] = 'OK';
    } catch (error) {
      const first = error.stderr?.split(/\r?\n/).find(line => line.includes('error:'));
      if (name === 'OpenSwiftUICore' && error.stderr) {
        fs.writeFileSync(path.join(scan,'imports.txt'), error.stderr.replaceAll(out,'.'));
      }
      if (!first) throw error;
      results[name] = first.replaceAll(out, '.');
    }
  }
  async function worker() {
    while (queue.length) {
      const name = queue.shift();
      const file = name.replaceAll('\\','/');
      // Ensure unique_ptr sees complete nested types when Clang 15 emits cleanup code.
      const includes = /^(Attribute|Graph|Subgraph|Errors|Trace|Comparison)\//.test(file)
        ? ['-include','Graph/KeyTable.h', '-include','Graph/TraceRecorder.h'] : [];
      await check(file, bin('clang++'), [...flags, ...includes, '-c', path.join(cx, name),
        '-o', path.join(scan, file.replaceAll('/', '_') + '.o')]);
    }
  }
  async function audit() {
    await Promise.all(Array.from({length: 5}, worker));
    const count = Object.values(results).filter(item => item === 'OK').length;
    console.log('ComputeCxx:', count + '/' + Object.keys(results).length, 'compiled');
    if (count === graphObjects.length) {
      const swift = buildGraph(graphObjects);
      const fileList = path.join(scan, 'core-files.txt');
      fs.writeFileSync(fileList, swiftFiles(core).join('\n') + '\n');
      if (page) {
        execFileSync(process.execPath, [path.join(__dirname,'core.cjs'), 'page,sdk'], {
          cwd: root, windowsHide: true, stdio: 'inherit'
        });
        results.OpenSwiftUICore = 'OK';
      } else {
        await check('OpenSwiftUICore', frontend, [...swift, '-resolve-imports', '-filelist', fileList]);
        console.log('OpenSwiftUICore import scan (diagnostic only):', results.OpenSwiftUICore === 'OK' ? 'OK' : 'BLOCKED');
      }
    } else {
      process.exitCode = 1;
    }
    const report = Object.entries(results).sort();
    fs.writeFileSync(path.join(scan,'results.json'), JSON.stringify(Object.fromEntries(report), null, 2));
    for (const [name, result] of report) if (result !== 'OK') console.log(name, result);
  }
  audit().catch(error => { console.error(error.stack); process.exitCode = 1; });
}

function swiftFiles(folder) {
  return fs.readdirSync(folder, { recursive: true }).filter(name => name.endsWith('.swift'))
    .sort().map(name => path.join(folder, name));
}

function buildGraph(graphObjects) {
  const shims = pins.find(p => p.identity === 'openattributegraph');
  const adapter = extract('OpenAttributeGraph', shims.location, shims.state.revision,
    ['LICENSE', 'Sources/OpenAttributeGraphShims']);
  const archive = path.resolve(process.env.OHSWIFT_ARCHIVE || path.join(root,'.OH-SwiftUI/swift-ohos',lock.archive));
  assert.equal(require('node:crypto').createHash('sha256').update(fs.readFileSync(archive)).digest('hex'),
    lock.sha256, 'Wrong OHOS SDK archive');
  // SwiftGlibc and the Foundation modules need the matching target sysroot and module maps.
  const target = path.join(out, 'target-sdk');
  const compat = 'compat/accepted/';
  const cf = compat + 'out/upper-testing/installed/lib/swift';
  const conan = compat + 'conan-home/p/b/swift480ecf9955709/p/lib/swift';
  const dispatch = compat + 'out/dispatch-installed/lib/swift';
  const providers = ['providers/driver/build/swift/lib/swift/ohos',
    'providers/unified-default', 'providers/dispatch-product'];
  fs.mkdirSync(target, {recursive: true});
  run('tar', ['-xf', archive, '-C', target, 'sysroot/ohos/usr/include', 'resource',
    'compat/essentials', cf, conan, dispatch, ...providers, 'instrument/lib/swift/ohos/libswiftRegexBuilder.so']);
  const includes = ['resource/ohos','resource','compat/essentials',cf + '/ohos',cf,conan,
    conan + '/harmonyos',dispatch,dispatch + '/ohos/aarch64'].map(name => path.join(target,name));
  for (const name of ['ComputeCxx','SwiftCorelibsCoreFoundation','Platform','Utilities']) {
    includes.push(path.join(src, name, 'include'));
  }
  const swift = (name, language, pkg = name) => ['-frontend','-parse-as-library','-target',lock.target,
    '-file-prefix-map', root + '=/OH-SwiftUI',
    '-swift-version',language,'-enable-experimental-feature','Extern','-package-name',pkg,'-module-name',name,
    '-sdk',path.join(target,'sysroot/ohos'),'-resource-dir',path.join(target,'resource'),
    '-module-cache-path',path.join(target,'cache'), ...includes.flatMap(dir => ['-I',dir])];
  const sources = swiftFiles(path.join(src,'Compute'));
  // Avoid Swift 6.0 SILGen's _ObjectiveCBridgeable crash on imported swift_wrapper types.
  // Keep the upstream UTF-8 byte conversion, which works without NSString.
  for (const file of sources) {
    const input = fs.readFileSync(file, 'utf8');
    const output = input.replaceAll('\r\n','\n').replace('import Foundation\n','import FoundationEssentials\nimport CoreFoundation\n')
      .replace('AnyAttribute) -> Void,\n    ) {','AnyAttribute) -> Void\n    ) {')
      .replace(/guard let cString = self\.cString[\s\S]*?\n        return cfString\n/,
        'let utf8 = Array(self.utf8)\n        return CFStringCreateWithBytes(nil, utf8, utf8.count, CFStringBuiltInEncodings.UTF8.rawValue, false)\n');
    if (output !== input) fs.writeFileSync(file, output);
  }
  function module(name, options, files) {
    run(frontend, [...options, '-emit-module', '-o', name + '.swiftmodule', ...files]);
    run(frontend, [...options, '-c', '-O', '-o', name + '.o', ...files]);
    console.log(name, files.length, 'Swift files OK');
  }
  module('Compute', swift('Compute','6'), [...sources,path.join(__dirname,'TreeIterators.swift')]);
  const shimName = 'OpenAttributeGraphShims';
  module(shimName, [...swift(shimName,'5','OpenAttributeGraph'),'-I',out,'-D','OPENATTRIBUTEGRAPH_COMPUTE'],
    swiftFiles(path.join(adapter,'Sources',shimName)));
  run(frontend, [...swift('ComputeCxxSwiftSupport','6','Compute'),'-c','-O','-o','Support.o',
    ...swiftFiles(path.join(src,'ComputeCxxSwiftSupport'))]);
  compile(path.join(src,'Platform/image.cpp'), 'image.o');
  compile(path.join(__dirname,'SymbolicName.cpp'), 'SymbolicName.o');
  run(bin('clang'), [...common,'-fPIC','-O1','-D_GNU_SOURCE','-I' + path.join(src,'Platform/include'),
    '-c',path.join(src,'Platform/log.c'),'-o','log.o']);
  const libs = [...providers.map(folder => '-L' + path.join(target,folder)),
    '-lFoundation','-lFoundationEssentials','-lFoundationInternationalization','-lswiftDispatch',
    '-ldispatch','-lBlocksRuntime','-lswiftCore','-lswiftGlibc','-lswift_Concurrency',
    '-lswift_StringProcessing','-lswiftSynchronization','-lohcrypto'];
  const link = [...common,'-Wl,--no-undefined',path.join(resource,'ohos/aarch64/swiftrt.o')];
  run(bin('clang++'), [...link,'-shared','-Wl,-soname,libCompute.so','Compute.o','Support.o',
    'OpenAttributeGraphShims.o','SymbolicName.o','Heap.o','HashTable.o','image.o','log.o',
    ...graphObjects,...libs,'-o','libCompute.so']);
  run(frontend, [...swift('GraphProbe','5','OpenSwiftUI'),'-I',out,'-c','-O','-o','GraphProbe.o',
    path.join(core,'Data/Util/VersionSeed.swift'),path.join(core,'Data/Util/UniqueID.swift'),
    path.join(root,'tests/openswiftui/GraphProbe.swift')]);
  run(bin('clang++'), [...link,'-pie','-Wl,-rpath,$ORIGIN','GraphProbe.o','-L.','-lCompute',...libs,'-o','graph-probe']);
  for (const folder of providers) {
    const base = path.join(target,folder);
    for (const name of fs.readdirSync(base).filter(p => p.endsWith('.so'))) {
      fs.copyFileSync(path.join(base,name), path.join(out,name));
    }
  }
  const probeInfo = run(bin('llvm-readelf'), ['-h','-d','graph-probe']);
  assert.match(probeInfo, /Machine:\s+AArch64/);
  assert.match(probeInfo, /Shared library: \[libCompute\.so\]/);
  console.log('Linked',path.join(out,'graph-probe'));
  const cg = pins.find(p => p.identity === 'opencoregraphics');
  const graphics = extract('OpenCoreGraphics',cg.location,cg.state.revision,['LICENSE','Sources']);
  const modules = ['OpenCoreGraphics','OpenCoreGraphicsShims','OpenQuartzCore','OpenQuartzCoreShims'];
  for (const name of modules) {
    module(name,[...swift(name,'6','OpenCoreGraphics'),'-I',out],swiftFiles(path.join(graphics,'Sources',name)));
  }
  run(frontend,[...swift('GeometryProbe','6'),'-I',out,'-c','-O','-o','GeometryProbe.o',
    path.join(root,'tests/openswiftui/GeometryProbe.swift')]);
  run(bin('clang++'),[...link,'-pie','-Wl,-rpath,$ORIGIN','GeometryProbe.o',...modules.map(n => n + '.o'),
    ...libs,'-o','geometry-probe']);
  console.log('Linked',path.join(out,'geometry-probe'));
  // Swift 6.0 rejects a trailing comma after the last call argument.
  const modifier = path.join(core,'Animation/Transaction/TransactionModifier.swift');
  const source = fs.readFileSync(modifier,'utf8');
  const compatible = source.replace(/body: body,(?=\r?\n        \))/, 'body: body');
  assert.notEqual(compatible,source,'Check upstream TransactionModifier syntax');
  fs.writeFileSync(modifier, compatible);
  // Mirror the locked manifest's default IGNORE_AVAILABILITY setting for non-Apple hosts.
  const manifest = fs.readFileSync(path.join(ui,'Package.swift'),'utf8');
  const minimum = manifest.match(/let minimumVersion = "([^"]+)"/)[1];
  const macros = Array.from(manifest.matchAll(/AvailabilityMacro=(\w+):([^"]*)/g), ([,name,value]) =>
    name + ':' + (value.startsWith('\\(') ? minimum : value));
  assert(macros.includes('OpenSwiftUI_v5_0:' + minimum));
  return [...swift('OpenSwiftUICore','5','OpenSwiftUI'),'-I',out,'-I',path.join(ui,'Sources/OpenSwiftUI_SPI'),
    ...macros.flatMap(m => ['-define-availability',m]),
    '-D','OPENSWIFTUI','-D','OPENSWIFTUI_RELEASE_2024',
    ...[2021,2022,2023,2024].flatMap(year => ['-D','OPENSWIFTUI_SUPPORT_' + year + '_API'])];
}
