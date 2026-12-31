// Run after assembleHap. Inspect what was shipped, including NDK's final strip step.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const root = path.resolve(__dirname, '..');
const product = process.argv[2] || 'default';
assert(['baseline', 'default', 'prebuilt', 'openswiftui'].includes(product));
const nativeHost = product !== 'default' || process.argv[3] === '--native-host';
if (nativeHost) assert(!process.argv[3] || process.argv[3] === '--native-host');
const generated = nativeHost ? null : process.argv[3] || path.join(root, 'examples/QuickStart/entry');
if (generated) assert.equal(product, 'default');
const dir = path.resolve(generated || path.join(root, 'tests/NativeHost/entry'), 'build', product);
const hap = path.join(dir, 'outputs', product, 'entry-' + product + '-unsigned.hap');
const run = (program, args) => execFileSync(program, args, { encoding: 'utf8', windowsHide: true, maxBuffer: 32 * 1024 * 1024 });
const entries = run('tar', ['-tf', hap]).trim().split(/\r?\n/);
const prefix = 'libs/arm64-v8a/';
const expected = {
  'libquickstart.so': ['libace_napi.z.so', 'libace_ndk.z.so', 'libnative_drawing.so',
    'libhilog_ndk.z.so', 'libanswer.so', 'libc++_shared.so', 'libc.so'],
  'libanswer.so': ['libswiftCore.so', 'libc.so'],
  'libswiftCore.so': ['libc++_shared.so', 'libc.so'],
  'libc++_shared.so': ['libc.so']
};
const legacy = generated && !fs.existsSync(path.resolve(generated, 'oh-swift-ui/module.json'));
const metadata = generated && require(path.resolve(generated, legacy ? 'ohswiftui/module.json' : 'oh-swift-ui/module.json'));
const page = metadata?.template === 'openswiftui';
if (!nativeHost && !process.argv[3]) assert(page && metadata.har, 'QuickStart must use the HAR template');
const usesOpenSwiftUI = product === 'openswiftui' || page;
if (generated) {
  expected[legacy ? 'libohswiftui.so' : 'liboh_swift_ui.so'] = expected['libquickstart.so']
    .filter(name => !metadata.har || name !== 'libanswer.so').concat(page ? ['libEGL.so', 'libuv.so', 'libimage_source.so', 'libpixelmap.so'] : []);
  delete expected['libquickstart.so'];
}
if (usesOpenSwiftUI) {
  expected['libanswer.so'] = ['libFoundation.so', 'libFoundationEssentials.so', 'libFoundationInternationalization.so',
    'libswiftDispatch.so', 'libdispatch.so', 'libBlocksRuntime.so', 'libswiftCore.so', 'libswiftGlibc.so',
    'libswift_Concurrency.so', 'libswift_StringProcessing.so', 'libswiftSynchronization.so',
    'libswiftSwiftOnoneSupport.so', 'libohcrypto.so', 'libc++_shared.so', 'libc.so'];
  for (const lib of [...expected['libanswer.so'], 'libswift_RegexParser.so', 'lib_FoundationICU.so']) {
    if (!['libohcrypto.so', 'libc.so'].includes(lib)) expected[lib] ??= null;
  }
}
assert(entries.includes('ets/modules.abc'));
const actual = entries.filter(name => name.endsWith('.so'));
assert.deepEqual(actual.sort(), product === 'baseline' ? [] : Object.keys(expected).map(name => prefix + name).sort());
if (actual.length) {
  const location = generated && path.resolve(generated, legacy ? 'ohswiftui/local.json' : 'oh-swift-ui/local.json');
  const home = process.env.OHSWIFT_HOME || (location && fs.existsSync(location) && require(location).home) ||
    path.join(root, '.ohswiftui-local');
  const native = process.env.OHSWIFT_NATIVE || require(path.resolve(home, 'paths.json')).native;
  const elf = path.join(native, 'llvm/bin', process.platform === 'win32' ? 'llvm-readelf.exe' : 'llvm-readelf');
  const files = path.join(dir, 'verified');
  fs.mkdirSync(files, { recursive: true });
  run('tar', ['-xf', hap, '-C', files, ...actual]);
  for (const [lib, deps] of Object.entries(expected)) {
    const file = path.join(files, prefix, lib);
    const info = run(elf, ['-h', '-d', file]);
    assert.match(info, /Machine:\s+AArch64/);
    const needed = [...info.matchAll(/\(NEEDED\).+?\[(.+?)\]/g)].map(match => match[1]);
    if (deps) assert.deepEqual(needed.sort(), deps.slice().sort(), lib + ' dependencies: ' + needed);
    else for (const name of needed) {
      assert.ok(Object.hasOwn(expected, name) || ['libc.so', 'libtime_service_ndk.so'].includes(name),
        lib + ' requires a missing dependency ' + name);
    }
    for (const [, value] of info.matchAll(/\((?:RUNPATH|RPATH)\).+?\[(.+?)\]/g)) {
      assert.equal(value, '$ORIGIN', lib);
    }
    if (lib === 'libanswer.so') {
      const symbols = run(elf, ['--dyn-syms', '--wide', file]);
      for (const name of [...(page ? [] : ['ohswiftui_answer']), 'oh_counter_create', 'oh_counter_destroy',
        'oh_counter_click', 'oh_counter_touch', ...(page ? ['oh_swift_node_create', 'oh_counter_frame', 'oh_counter_resize',
          'oh_page_asset', 'oh_page_abi', 'oh_page_observe', 'oh_page_listen', 'oh_page_update', 'oh_page_flush', 'oh_page_read'] : usesOpenSwiftUI ?
          ['oh_counter_frame', 'oh_counter_resize', 'oh_trails_create', 'oh_trails_update', 'oh_trails_destroy',
           'oh_settings_create', 'oh_settings_update', 'oh_settings_destroy'] :
          ['oh_counter_read'])]) {
        assert.match(symbols, new RegExp('FUNC\\s+GLOBAL\\s+\\S+\\s+\\d+\\s+' + name + '\\b'));
      }
      console.log(lib, createHash('sha256').update(fs.readFileSync(file)).digest('hex'));
    }
  }
}
console.log(product + ': ' + fs.statSync(hap).size + ' bytes, ' + actual.length + ' native libraries');
