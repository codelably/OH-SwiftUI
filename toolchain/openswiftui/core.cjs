'use strict';
const fs = require('node:fs'), path = require('node:path'), cp = require('node:child_process');
const root = path.resolve(__dirname, '../..'), work = path.join(root, '.ohswiftui-local/openswiftui'),
      out = path.join(work, 'page/arm64-v8a');
const paths = require('../../.ohswiftui-local/paths.json');
const frontend = process.env.OHSWIFT_FRONTEND || paths.frontend;
const native = process.env.OHSWIFT_NATIVE || paths.native;
const pins = JSON.parse(fs.readFileSync(path.join(__dirname, 'Package.resolved'))).pins;
const {target, minApi} = require('../../toolchain/swift-ohos.json');
if (!fs.existsSync(out)) throw Error('Run node toolchain/openswiftui/build.cjs --page before selecting openswiftui');
process.chdir(out);
const read = file => fs.readFileSync(file, 'utf8'), write = (file, data) => fs.writeFileSync(file, data);
const abs = p => path.resolve(p);
const run = (exe, args, opts = {}) =>
    cp.execFileSync(exe, args, {encoding: 'utf8', windowsHide: true, ...opts});
const files = (dir, re) =>
    fs.readdirSync(dir, {recursive: true}).filter(p => re.test(p)).sort().map(p => path.join(dir, p));
function sources(name) {
  let {location, state: {revision}} = pins.find(p => p.identity === name.toLowerCase());
  const repo = name;
  // swift-log 1.18 requires a newer compiler. Use the Swift 6.0 compatible release on OHOS.
  if (name === 'swift-log') {
    revision = '96a2f8a0fa41e9e09af4585e2724c4e825410b91';
    name = 'swift-log-1.6.2'
  }
  const dir = path.join(work, repo);
  const git = (...args) => run(
      'git',
      ['-C', dir, '-c', 'safe.directory=' + dir.replaceAll('\\', '/'), '-c', 'core.autocrlf=false', ...args]);
  if (!fs.existsSync(path.join(dir, '.git'))) run('git', ['init', '-q', dir]);
  try {
    git('rev-parse', '--quiet', '--verify', revision + '^{commit}')
  } catch {
    git('fetch', '--depth', '1', location, revision)
  }
  const tar = path.join(work, name + '.tar');
  git('archive', '--output=' + tar, revision, 'Sources', 'Package.swift',
      ...git('ls-tree', '--name-only', revision).split('\n').filter(p => p.startsWith('LICENSE')));
  fs.mkdirSync(name, {recursive: true});
  const links = git('ls-tree', '-r', revision, 'Sources')
                    .split('\n')
                    .filter(l => l.startsWith('120000'))
                    .map(l => l.split('\t')[1]);
  run('tar', ['-xf', tar, '-C', name, ...links.map(l => '--exclude=' + l)]);
  for (const l of links) {
    const dst = path.resolve(name, l),
          src = path.resolve(path.dirname(dst), git('show', revision + ':' + l).trim());
    if (!src.startsWith(abs(name) + path.sep)) throw Error(src);
    fs.mkdirSync(path.dirname(dst), {recursive: true});
    fs.copyFileSync(src, dst);
  }
}
const base = 'target-sdk/compat/accepted/', cf = base + 'out/upper-testing/installed/lib/swift',
      co = base + 'conan-home/p/b/swift480ecf9955709/p/lib/swift',
      dispatch = base + 'out/dispatch-installed/lib/swift';
const inc = [
  'target-sdk/resource/ohos', 'target-sdk/resource', 'target-sdk/compat/essentials', cf + '/ohos', cf, co,
  co + '/harmonyos', dispatch, dispatch + '/ohos/aarch64',
  ...['ComputeCxx', 'SwiftCorelibsCoreFoundation', 'Platform', 'Utilities'].map(
      x => 'Compute/Sources/' + x + '/include'),
  '.', 'OpenCombine/Sources/COpenCombineHelpers/include', 'OpenRenderBox/Sources/OpenRenderBoxCxx/include',
  'OpenSwiftUI/Sources/OpenSwiftUI_SPI'
];
const ui = 'OpenSwiftUI/Sources/OpenSwiftUICore';
const manifest = read('OpenSwiftUI/Package.swift'), min = manifest.match(/let minimumVersion = "([^"]+)"/)[1];
const macros = Array.from(
    manifest.matchAll(/AvailabilityMacro=(\w+):([^"]*)/g),
    ([, n, v]) => n + ':' + (v.startsWith('\\(') ? min : v));
const uiFlags = [
  ...macros.flatMap(m => ['-define-availability', m]),
  ...['OPENSWIFTUI', 'OPENSWIFTUI_RELEASE_2024', 'OPENSWIFTUI_COMPUTE', 'OPENSWIFTUI_OPENCOMBINE',
      'OPENSWIFTUI_SWIFT_LOG', ...[2021, 2022, 2023, 2024].map(y => 'OPENSWIFTUI_SUPPORT_' + y + '_API')]
      .flatMap(m => ['-D', m]),
  '-enable-upcoming-feature', 'BareSlashRegexLiterals', '-enable-upcoming-feature',
  'InternalImportsByDefault', '-enable-upcoming-feature', 'InferSendableFromCaptures',
  '-experimental-spi-only-imports'
];
function command(name, exe, args) {
  const log = 'scan/' + name + '.log';
  const result = cp.spawnSync(exe, args, {encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024});
  const data = (result.stderr || '').replaceAll(out, '.');
  write(log, data);
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const lines = data.split(/\r?\n/).filter(
        l => l.includes(': error:') || l.includes('While ') || l.includes('failed:'));
    throw Error(
        name + ' ' + result.status + ' (' + lines.length + ')\n' +
        (lines.length ? lines.slice(0, 10).join('\n') : data.slice(-600)));
  }
  console.log(name + ' OK');
}
function swift(
    name, pkg = name, options = [], ver = '5', inputs = files(pkg + '/Sources/' + name, /\.swift$/)) {
  const list = 'scan/' + name + '.txt';
  // Relative input names keep Swift's #file literals free of workstation paths.
  write(list, inputs.map(file => path.relative(out, abs(file))).join('\n') + '\n');
  const args = [
    '-frontend',
    '-file-prefix-map', root + '=/OH-SwiftUI',
    '-D',
    'SWIFT_PACKAGE',
    '-parse-as-library',
    '-target',
    target,
    '-swift-version',
    ver,
    '-enable-experimental-feature',
    'Extern',
    '-package-name',
    pkg.replaceAll('-', '_'),
    '-module-name',
    name,
    '-sdk',
    abs('target-sdk/sysroot/ohos'),
    '-resource-dir',
    abs('target-sdk/resource'),
    '-module-cache-path',
    abs('target-sdk/cache'),
    ...inc.flatMap(d => ['-I', abs(d)]),
    ...options,
    '-filelist',
    list
  ];
  const mode = process.argv[3];
  const emit = mode === 'check' ? ['-typecheck'] :
      mode === 'imports'        ? ['-resolve-imports'] :
      mode === 'module' ? ['-emit-module', '-o', name + '.swiftmodule'] :
                          ['-c', name === 'OpenSwiftUICore' ? '-Osize' : '-Onone', '-o', name + '.o', '-emit-module-path', name + '.swiftmodule'];
  command(name, frontend, [...args, ...emit]);
}
function edit(file, pattern, value) {
  const s = read(file);
  write(file, s.replace(pattern, value))
}
const bin = name => path.join(native, 'llvm/bin/' + name + '.exe');
const ndk =
    ['--target=aarch64-linux-ohos', '--sysroot=' + path.join(native, 'sysroot'), '-D__OHOS_API__=' + minApi,
     '-ffile-prefix-map=' + root + '=/OH-SwiftUI'];
function nativeObjects() {
  const roots = [
    'OpenCombine/Sources/COpenCombineHelpers', 'OpenRenderBox/Sources/OpenRenderBoxCxx',
    'OpenSwiftUI/Sources/OpenSwiftUI_SPI'
  ];
  edit(roots[2] + '/Util/ProtocolDescriptor.c', /\$s11OpenSwiftUI/g, '$s15OpenSwiftUICore');
  const src = roots.flatMap(d => files(d, /\.(cpp|c)$/));
  src.push(roots[1] + '/UUID/ORBUUID.mm');
  const flags = [
    ...ndk, '-fPIC', '-O1', '-D_GNU_SOURCE', '-fblocks', '-fdata-sections', '-ffunction-sections',
    '-D__COREFOUNDATION_FORSWIFTFOUNDATIONONLY__=1',
    ...[cf, dispatch, ...roots, ...roots.map(p => p + '/include'), __dirname].map(p => '-I' + p)
  ];
  let failed = 0;
  fs.mkdirSync('native', {recursive: true});
  for (const file of src) {
    const cpp = !file.endsWith('.c'), name = path.basename(file), obj = 'native/' + name + '.o';
    if (process.argv[3] === 'retry' && fs.existsSync(obj) &&
        fs.statSync(obj).mtimeMs >= fs.statSync(file).mtimeMs)
      continue;
    try {
      command(
          name, bin(cpp ? 'clang++' : 'clang'),
          [...flags, ...(cpp ? ['-x', 'c++', '-std=c++20'] : []), '-c', file, '-o', obj])
    } catch (e) {
      console.error(e.message.split('\n')[1]);
      failed++
    }
  }
  if (failed) throw Error(failed + ' native failures');
  write('scan/objects.txt', src.map(f => 'native/' + path.basename(f) + '.o').join('\n'));
}
function adapt() {
  // Change only the exported copy. Swift 6.0 rejects trailing parameter and argument commas.
  for (const file of files(ui, /\.swift$/)) {
    const original = read(file);
    let s =
        original.replace(/,(?=[ \t]*\r?\n\s*\))/g, '')
            .replace(/^nonisolated public struct /gm, 'public struct ')
            .replace('isolation: (any Actor)? = #isolation', 'isolation: (any Actor)? = MainActor.shared');
    // Keep the variadic API, dispatch one query per witness to avoid Swift 6.0 SILGenPack.
    if (path.basename(file) === 'StyleContext.swift' && !s.includes('static func acceptsOne')) {
      s = s.replaceAll(
               'static func acceptsAny<each Q>(_ queries: repeat (each Q).Type) -> Bool where repeat each Q: StyleContext',
               'static func acceptsOne<Q: StyleContext>(_ query: Q.Type) -> Bool')
              .replace('for query in repeat each queries {', 'do {')
              .replace('QueryVisitor<repeat each Q>', 'QueryVisitor<Q>')
              .replace(
                  'QueryVisitor<each U>: StyleContextVisitor where repeat each U: StyleContext',
                  'QueryVisitor<U: StyleContext>: StyleContextVisitor')
              .replace('C.acceptsAny(repeat (each U).self)', 'C.acceptsOne(U.self)');
    }
    if (file.endsWith('AnyStyleContext.swift')) {
      s = s.replace(
               'base.acceptsAny(repeat each queries)',
               'for query in repeat each queries { if base.acceptsOne(query) { return true } }\n        return false')
              .replaceAll(
                  'static func acceptsAny<each Q>(_ queries: repeat (each Q).Type) -> Bool where repeat each Q: StyleContext',
                  'static func acceptsOne<Q: StyleContext>(_ query: Q.Type) -> Bool')
              .replace('Context.acceptsAny(repeat each queries)', 'Context.acceptsOne(query)')
              .replace('Context.acceptsAny(query)', 'Context.acceptsOne(query)');
    }
    if (file.endsWith('DisplayListStdoutRenderer.swift')) {
      s = s.split('// Appended to DisplayListStdoutRenderer.swift')[0].trimEnd();
      if (!s.includes('case ohControl(')) {
        s = s.replace('private enum StdoutRenderCommand {',
                      '$&\n    case ohControl(CGRect, OHControl)')
             .replace('case let .text(frame, runs, _, _):',
                      'case let .ohControl(_, control): control.title\n        $&')
             .replace('case let .text(frame, runs, alignment, layoutDirection):',
                      'case .ohControl: break\n            $&')
             .replace('case let .text(text, _):',
                      'case let .platformView(control as OHControl):\n            commands.append(.ohControl(frame, control))\n        $&');
      }
      if (!s.includes('consumer(list.ohFills()')) {
        s = s.replace(
            'print(options.outputFormatter.format(list, version: version))',
            'if let consumer = (host as? OHDisplayHost)?.onFrame { consumer(list.ohFills(), Int64(version.value)) } else { print(options.outputFormatter.format(list, version: version)) }');
      }
      // Preserve graph identity through flattening. The array position is only a paint order.
      s = s.replace('case ohControl(CGRect, OHControl)', 'case ohControl(CGRect, OHControl, UInt32)')
          .replace('.ohControl(_, control):', '.ohControl(_, control, _):')
          .replace('content: content,\n                frame:', 'content: content, identity: item.identity.value,\n                frame:')
          .replace('content: DisplayList.Content,\n        frame:', 'content: DisplayList.Content, identity: UInt32,\n        frame:')
          .replace('.ohControl(frame, control))', '.ohControl(frame, control, identity))');
      // A removed conditional child can survive one graph pass inside a zero-opacity
      // effect. It must contribute neither pixels nor a hit target.
      s = s.replace('case let .platformView(control as OHControl):',
                    'case let .platformView(control as OHControl) where opacity > 0:');
      if (!s.includes('identity: item.identity.value') || !s.includes('OHControl) where opacity > 0:'))
        throw Error('Unsupported display list visitor');
      s += '\n' + read(path.join(__dirname, 'DisplayList.inc.swift')) + '\n';
    }
    if (file.endsWith('StdoutRendererHost.swift')) {
      // Preserve the graph and its State storage across surface changes.
      s = s.replace('package let options: _RendererConfiguration.StdoutOptions',
                    'package var options: _RendererConfiguration.StdoutOptions')
          .replace('package let environment: EnvironmentValues', 'package var environment: EnvironmentValues')
          .replace('package func requestUpdate(after delay: Double) {}', [
            'package var onInvalidate: (() -> Void)?',
            '    package func beginTransaction() { onInvalidate?() }',
            '    package func requestUpdate(after delay: Double) {',
            '        if delay == 0 { onInvalidate?() }',
            '    }'
          ].join('\n'));
      if (!s.includes('package var onInvalidate:')) throw Error('Unsupported renderer host');
    }
    if (file.endsWith('StdoutRendererHost.swift') && !s.includes('protocol OHDisplayHost')) {
      s = s.replace(
               'final package class StdoutRendererHost<Content>:',
               'package protocol OHDisplayHost { var onFrame: (([OHFill], Int64) -> Void)? { get } }\nfinal package class StdoutRendererHost<Content>: OHDisplayHost,')
              .replace(
                  'package let viewGraph:',
                  'package var onFrame: (([OHFill], Int64) -> Void)?\n    package let viewGraph:');
    }
    if (file.endsWith('StrongHash.swift') && !s.includes('func digestBytes')) {
      s = s.replace(
               'package struct StrongHasher {',
               '@_extern(c, "oh_ui_digest")\nprivate func digestBytes(_ data: UnsafeRawPointer?, _ length: Int, _ output: UnsafeMutableRawPointer)\n\npackage struct StrongHasher {')
              .replace(
                  /    #if OPENSWIFTUI_SWIFT_CRYPTO[\s\S]*?    package mutating func combineBitPattern/,
                  [
                    '    private var bytes = [UInt8]()', '    package init() {}',
                    '    package mutating func finalize() -> StrongHash {',
                    '        var result = StrongHash()', '        bytes.withUnsafeBytes { buffer in',
                    '            withUnsafeMutableBytes(of: &result.words) { digestBytes(buffer.baseAddress, buffer.count, $0.baseAddress!) }',
                    '        }', '        return result', '    }',
                    '    mutating func combineBytes(_ ptr: UnsafeRawBufferPointer) { bytes.append(contentsOf: ptr) }',
                    '    package mutating func combineBytes(_ ptr: UnsafeRawPointer, count: Int) {',
                    '        combineBytes(UnsafeRawBufferPointer(start: ptr, count: count))', '    }',
                    '    package mutating func combineBitPattern'
                  ].join('\n'))
              .replace('CC_SHA1_Update(&state, ptr, 20)', 'combineBytes(ptr, count: 20)');
    }
    if (s !== original) write(file, s);
  }
  edit(
      'OpenRenderBox/Sources/OpenRenderBoxCxx/Color/ORBColorMode.cpp', /ORBColorMode mode\) \{/g,
      'ORBColorMode raw) {\n    const int32_t mode = raw.rawValue;');
}
uiFlags.push('-D', 'OPENSWIFTUI_XCFRAMEWORK_BUILD');
function nativeHostSources() {
  const entry = path.join(root, 'tests/NativeHost/entry/src');
  return [
    path.join(entry, 'main/swift/Answer.swift'), path.join(root, 'runtime/starter/Bridge.swift'),
    ...files(path.join(root, 'runtime/openswiftui'), /\.swift$/),
    ...files(path.join(entry, 'openswiftui/swift'), /\.swift$/)
  ];
}
function app() {
  const checkout = path.join(work, 'OpenSwiftUI');
  const rev = read(path.join(__dirname, 'OpenSwiftUI.rev')).trim();
  const glue = run('git', [
    '-C', checkout, '-c', 'safe.directory=' + checkout.replaceAll('\\', '/'), 'show',
    rev + ':Sources/OpenSwiftUI/Util/OpenSwiftUIGlue.swift'
  ]);
  write(
      'OHGlue.swift',
      glue.replace('import COpenSwiftUI', '')
          .replace('_TestApp.host != nil', 'false')
          .replace(
              'environment.configureForPlatform(traitCollection: nil)',
              '// OHOS uses the default environment.'));
  swift('OpenSwiftUI', 'OpenSwiftUI', uiFlags, '5', ['OHGlue.swift', ...nativeHostSources()]);
}
const libs = [
  '-L.', '-lFoundation', '-lFoundationEssentials', '-lFoundationInternationalization', '-lswiftDispatch',
  '-ldispatch', '-lBlocksRuntime', '-lswiftCore', '-lswiftGlibc', '-lswift_Concurrency',
  '-lswift_StringProcessing', '-lswiftSynchronization', '-lswiftSwiftOnoneSupport', '-lohcrypto'
];
const rt = 'target-sdk/resource/ohos/aarch64/swiftrt.o';
function dependencies() {
  const objects = [
    'OpenSwiftUICore',
    'OpenRenderBox',
    'OpenRenderBoxShims',
    'OpenCoreGraphics',
    'OpenCoreGraphicsShims',
    'OpenQuartzCore',
    'OpenQuartzCoreShims',
    'OpenCombine',
    'OpenObservation',
    'Logging',
    'Compute',
    'OpenAttributeGraphShims',
    'Support',
    'image',
    'log',
    'SymbolicName',
    'Heap',
    'HashTable',
    'Digest'
  ].map(n => n + '.o');
  const compute =
      files('Compute/Sources/ComputeCxx', /\.cpp$/)
          .map(p => 'scan/' + path.relative('Compute/Sources/ComputeCxx', p).replace(/[\\/]/g, '_') + '.o');
  return [...objects, ...compute, ...read('scan/objects.txt').trim().split(/\r?\n/)];
}
function link() {
  command(
      'Digest', bin('clang++'),
      [...ndk, '-fPIC', '-std=c++20', '-O1', '-c', path.join(__dirname, 'Digest.cpp'), '-o', 'Digest.o']);
  command('libanswer', bin('clang++'), [
    ...ndk, '-shared', '-Wl,--no-undefined,--gc-sections,--error-limit=0,-soname,libanswer.so,-rpath,$ORIGIN',
    rt, 'OpenSwiftUI.o', ...dependencies(), ...libs, '-o', 'libanswer.so'
  ]);
}
// Four SDK libraries contain the SDK builder's absolute search directories.
// Keep the original ELF offsets and rewrite only that exact dynamic string in the HAP copy.
function stageLibrary(file, destination, elf) {
  const search = elf.match(/\((?:RUNPATH|RPATH)\).+?\[(.+?)\]/)?.[1];
  if (!search || search === '$ORIGIN') {
    if (!fs.existsSync(destination) || fs.statSync(file).mtimeMs > fs.statSync(destination).mtimeMs)
      fs.copyFileSync(file, destination);
    return;
  }
  if (!search.endsWith(':$ORIGIN') || !search.startsWith('/storage/Users/'))
    throw Error('Unexpected RUNPATH in ' + file);
  const bytes = fs.readFileSync(file);
  const key = Buffer.from(search + '\0');
  const at = bytes.indexOf(key);
  if (at < 0 || bytes.lastIndexOf(key) !== at) throw Error('Ambiguous RUNPATH in ' + file);
  bytes.fill(0, at, at + key.length);
  bytes.write('$ORIGIN', at);
  if (!fs.existsSync(destination) || !fs.readFileSync(destination).equals(bytes)) write(destination, bytes);
  const check = run(bin('llvm-readelf'), ['-d', destination]);
  if (check !== elf.replace(search, '$ORIGIN')) throw Error('Unexpected dynamic section change in ' + file);
}
// Only the page and glue are rebuilt during daily edit/run cycles.
function stage() {
  const dest = abs(process.argv[3]);
  if (!fs.existsSync('OpenSwiftUICore.o') ||
      fs.statSync(path.join(__dirname, 'DisplayList.inc.swift')).mtimeMs > fs.statSync('OpenSwiftUICore.o').mtimeMs)
    throw Error('Run node toolchain/openswiftui/build.cjs --page from the project root first');
  const inputs = [
    __filename, 'OpenSwiftUICore.o', path.join(__dirname, 'Digest.cpp'),
    ...nativeHostSources()
  ];
  if (!fs.existsSync('libanswer.so') ||
      inputs.some(p => fs.statSync(p).mtimeMs > fs.statSync('libanswer.so').mtimeMs)) {
    app();
    link()
  }
  stageRuntime(dest);
}
function stageRuntime(dest, includeApp = true) {
  fs.mkdirSync(dest, {recursive: true});
  const system = new Set(
      ['libc.so', 'libc++_shared.so', 'libohcrypto.so', 'libtime_service_ndk.so', 'libhilog_ndk.z.so']);
  const pending = new Set(['libanswer.so']);
  for (const file of pending) {
    const elf = run(bin('llvm-readelf'), ['-d', file]);
    for (const [, dep] of elf.matchAll(/NEEDED.*?\[([^\]]+)\]/g)) {
      if (!system.has(dep)) pending.add(dep);
    }
    if (!includeApp && file === 'libanswer.so') continue;
    const destination = path.join(dest, file);
    stageLibrary(file, destination, elf);
  }
  if (!includeApp) pending.delete('libanswer.so');
  console.log('OpenSwiftUI staged', pending.size, 'libraries');
  return [...pending];
}
// Export a relocatable page SDK. Neither the sample object nor its shared library
// is part of the application link. The native objects must keep their link order.
function sdk() {
  const renderer = path.join(ui, 'Render/DisplayList');
  if (!read(path.join(renderer, 'StdoutRendererHost.swift')).includes('package var onInvalidate:') ||
      !read(path.join(renderer, 'StdoutRendererHost.swift')).includes('package var environment: EnvironmentValues') ||
      !read(path.join(renderer, 'DisplayListStdoutRenderer.swift')).includes('package var swiftNodeFontScale:') ||
      ['StdoutRendererHost.swift','DisplayListStdoutRenderer.swift'].some(name =>
        fs.statSync(path.join(renderer, name)).mtimeMs > fs.statSync('OpenSwiftUICore.o').mtimeMs))
    throw Error('Rebuild the ABI 4 renderer before exporting the page SDK');
  const lock = require('../../toolchain/swift-ohos.json');
  const revision = read(path.join(__dirname, 'OpenSwiftUI.rev')).trim();
  const dest = path.join(root, '.ohswiftui-local', lock.version, 'page-sdk');
  const runtime = stageRuntime(dest, false);
  const objects = dependencies();
  const modules = files('.', /^\w+\.swiftmodule$/).filter(name => name !== 'OpenSwiftUI.swiftmodule');
  const notices = path.join(dest, 'licenses');
  fs.mkdirSync(notices, {recursive: true});
  for (const name of ['LICENSE', 'NOTICE']) {
    fs.copyFileSync(path.join(root, '.ohswiftui-local', lock.version, name), path.join(notices, name));
  }
  for (const name of ['Compute', 'OpenAttributeGraph', 'OpenCombine', 'OpenCoreGraphics',
    'OpenObservation', 'OpenRenderBox', 'OpenSwiftUI', 'swift-log-1.6.2']) {
    const license = name.startsWith('swift-log') ? 'LICENSE.txt' : 'LICENSE';
    fs.copyFileSync(path.join(name, license), path.join(notices, name + '.txt'));
  }
  for (const file of [...objects, ...modules, 'OHGlue.swift', 'target-sdk/sysroot',
    'target-sdk/resource', 'target-sdk/compat', ...inc.filter(d => d !== '.' && !d.startsWith('target-sdk/'))]) {
    fs.cpSync(file, path.join(dest, file), {recursive: true});
  }
  const hashes = {};
  for (const file of [...objects, ...modules, rt, 'OHGlue.swift', ...runtime]) {
    hashes[file] = require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(dest, file))).digest('hex');
  }
  write(path.join(dest, 'page.json'), JSON.stringify({
    schema: 1, pageABI: 4, version: lock.version, target, revision, inc, uiFlags, objects, runtime, hashes
  }, null, 2));
  console.log('OpenSwiftUI SDK:', dest);
}
const tasks = {
  sdk,
  stage,
  app,
  link,
  probe() {
    command('page-probe', bin('clang++'), [
      ...ndk, '-std=c++17', '-pie', '-Wl,--no-undefined,-rpath,$ORIGIN',
      path.join(root, 'tests/openswiftui/PageProbe.cpp'), '-L.', '-lanswer', ...libs, '-o', 'page-probe'
    ])
  },
  compute() {
    for (const [file, id] of [
             ['IAGAttribute', 'IAGAttribute'], ['IAGGraphTracing', 'IAGNamedTraceEventID']]) {
      edit(
          'Compute/Sources/ComputeCxx/include/ComputeCxx/' + file + '.h',
          'typedef uint32_t ' + id + ' IAG_SWIFT_STRUCT', 'typedef struct { uint32_t rawValue; } ' + id);
    }
    swift('Compute', 'Compute', [], '6', [
      ...files('Compute/Sources/Compute', /\.swift$/), path.join(__dirname, 'TreeIterators.swift'),
      path.join(__dirname, 'AttributeABI.swift')
    ]);
    swift('OpenAttributeGraphShims', 'OpenAttributeGraph', ['-D', 'OPENATTRIBUTEGRAPH_COMPUTE']);
  },
  adapt,
  native: nativeObjects,
  deps() {
    for (const name of ['OpenRenderBox', 'OpenObservation', 'OpenCombine']) sources(name)
  },
  box() {
    edit(
        'OpenRenderBox/Sources/OpenRenderBoxCxx/include/OpenRenderBox/ORBColorMode.h',
        'typedef int32_t ORBColorMode ORB_SWIFT_STRUCT', 'typedef struct { int32_t rawValue; } ORBColorMode');
    swift('OpenRenderBox');
    swift('OpenRenderBoxShims', 'OpenRenderBox')
  },
  obs() {
    swift('OpenObservation')
  },
  logger() {
    sources('swift-log');
    edit('swift-log-1.6.2/Sources/Logging/Logging.swift', 'UnsafeMutablePointer<FILE>', 'OpaquePointer');
    swift('Logging', 'swift-log-1.6.2', [], '5')
  },
  page() {
    this.deps();
    this.compute();
    this.box();
    this.obs();
    this.logger();
    this.combine();
    this.adapt();
    this.native();
    this.core();
    this.app();
    this.link();
    this.probe();
  },
  combine() {
    swift('OpenCombine')
  },
  core() {
    swift('OpenSwiftUICore', 'OpenSwiftUI', uiFlags)
  },
};
for (const task of process.argv[2].split(',')) tasks[task]();
