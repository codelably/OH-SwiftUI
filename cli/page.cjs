'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

function loadPageSDK(dir, lock, revision) {
  const file = path.join(dir, 'page.json');
  if (!fs.existsSync(file)) throw Error('缺少 OpenSwiftUI 页面 SDK，请执行 setup --page-sdk DIR 或设置 OHSWIFTUI_SDK');
  const meta = JSON.parse(fs.readFileSync(file));
  if (meta.schema !== 1 || meta.version !== lock.version || meta.target !== lock.target ||
      meta.revision !== revision) {
    throw Error('OpenSwiftUI 页面 SDK 版本不匹配');
  }
  if (meta.pageABI !== 4) throw Error('页面 SDK ABI 不匹配，预期 4，实际 ' +
    (meta.pageABI ?? '未声明') + '。请安装配套 CLI 并执行 oh-swift-ui setup');
  if (!meta.runtime.includes('libswiftCore.so') || !meta.objects.includes('OpenSwiftUICore.o') ||
      meta.runtime.some(name => !/^lib\w+\.so$/.test(name)) ||
      meta.objects.some(name => !/^(?:(?:scan|native)\/)?[\w.+-]+\.o$/.test(name)) ||
      [...meta.objects, ...meta.runtime, 'OpenSwiftUICore.swiftmodule', 'OHGlue.swift'].some(name => !meta.hashes[name])) {
    throw Error('OpenSwiftUI 页面 SDK 清单不完整');
  }
  for (const [name, expected] of Object.entries(meta.hashes)) {
    const input = path.join(dir, name);
    if (!fs.existsSync(input) || createHash('sha256').update(fs.readFileSync(input)).digest('hex') !== expected) {
      throw Error('OpenSwiftUI 页面 SDK 文件校验失败 ' + name);
    }
  }
  return { ...meta, dir };
}

// Keep the compatibility probes on the same target, import paths and feature flags as Hvigor.
function pageArgs({dir, inc, uiFlags}, lock, work, native) {
  const input = name => path.join(dir, name);
  // The release uses the developer's NDK instead of redistributing a full sysroot.
  const external = fs.existsSync(input('compat-headers/fts.h'));
  const sysroot = external ? path.join(native, 'sysroot') : input('target-sdk/sysroot/ohos');
  return ['-frontend', '-D', 'SWIFT_PACKAGE', '-parse-as-library', '-target', lock.target,
    '-swift-version', '5', '-Xcc', '-w', '-enable-experimental-feature', 'Extern', '-package-name', 'OpenSwiftUI',
    '-module-name', 'OpenSwiftUI', '-sdk', sysroot,
    ...(external ? ['-I', input('compat-headers')] : []),
    '-resource-dir', input('target-sdk/resource'), '-module-cache-path', path.join(work, 'module-cache'),
    ...inc.flatMap(d => ['-I', input(d)]), ...uiFlags, '-D', 'OH_SWIFT_PAGE'];
}

// Keep the resource bytes out of the Swift AST. The linker places read-only
// data in libanswer.so, so the HAR and device probe use the same assets.
function imageFiles(dir) {
  const folder = path.join(dir, 'Images');
  if (!fs.existsSync(folder)) return [];
  const names = new Set();
  return fs.readdirSync(folder).sort().filter(n => /\.(png|jpe?g)$/i.test(n)).map(n => {
    const key = path.parse(n).name;
    if (!/^[a-zA-Z0-9_-]+$/.test(key) || names.has(key)) throw Error('Swift 图片名称无效或重复 ' + n);
    names.add(key);
    return path.join(folder, n);
  });
}

function imageRegistry(work, images) {
  const file = path.join(work, 'images.cpp');
  const code = ['#include <cstring>', '#include <cstdint>'];
  const cases = images.map((file, i) => {
    const bytes = fs.readFileSync(file);
    if (!bytes.length || bytes.length > 8 * 1024 * 1024) throw Error('图片为空或超过 8 MiB ' + file);
    const symbol = 'oh_image_' + i;
    // A relative name avoids interpolating developer paths in assembly.
    fs.writeFileSync(path.join(work, symbol + '.bin'), bytes);
    code.push('extern "C" __attribute__((visibility("hidden"))) const unsigned char ' + symbol + '[];',
      'asm(R"( .pushsection .rodata\n.balign 8\n.hidden ' + symbol + '\n' + symbol +
      ':\n.incbin "' + symbol + '.bin"\n.popsection )");');
    return 'if (!strcmp(name,"' + path.parse(file).name + '")) { *size = ' + bytes.length + '; return ' + symbol + '; }';
  });
  code.push('extern "C" const unsigned char *oh_page_asset(const char *name, uint32_t *size) {',
    ...cases, '*size = 0; return nullptr; }');
  fs.writeFileSync(file, code.join('\n'));
  return file;
}

// Compile only the developer's sources and the small host adapter. Never write into the SDK.
function compilePage(run, env, lock, work, variant, sources, images) {
  const {dir, objects, runtime} = env.page;
  const input = name => path.join(dir, name);
  const object = path.join(work, 'OpenSwiftUI.o');
  const list = path.join(work, 'sources.txt');
  fs.writeFileSync(list, sources.join('\n') + '\n');
  run(env.frontend, [...pageArgs(env.page, lock, work, env.native), '-filelist', list,
    '-c', variant === 'debug' ? '-Onone' : '-O', '-o', object]);
  for (const name of runtime) fs.copyFileSync(input(name), path.join(work, name));
  run(path.join(path.dirname(env.clang), 'clang++' + path.extname(env.clang)), [
    '--target=aarch64-linux-ohos', '--sysroot=' + path.join(env.native, 'sysroot'),
    '-D__OHOS_API__=' + lock.minApi, '-shared', '-Wl,--no-undefined,--gc-sections,-soname,libanswer.so,-rpath,$ORIGIN',
    '-fPIC', '-I' + work, imageRegistry(work, images),
    input('target-sdk/resource/ohos/aarch64/swiftrt.o'), object, ...objects.map(input), '-L' + work,
    '-lFoundation', '-lFoundationEssentials', '-lFoundationInternationalization', '-lswiftDispatch',
    '-ldispatch', '-lBlocksRuntime', '-lswiftCore', '-lswiftGlibc', '-lswift_Concurrency',
    '-lswift_StringProcessing', '-lswiftSynchronization', '-lswiftSwiftOnoneSupport', '-lohcrypto',
    '-o', path.join(work, 'libanswer.so')]);
}
// Only Index and files directly in Views are entry points. Helpers and models
// need no special annotations and the Swift compiler checks the initializers.
function registry(dir, sources, work) {
  const names = new Set(['Index']);
  for (const source of sources) {
    if (path.dirname(source) !== path.join(dir, 'Views')) continue;
    const name = path.basename(source, '.swift');
    if (!/^[A-Z][a-zA-Z0-9_]{0,127}$/.test(name) || names.has(name)) {
      throw Error('SwiftNode 视图文件名应为唯一的大写字母开头的类型名，Index 已保留。请检查 ' + source);
    }
    names.add(name);
  }
  const cases = [...names].map(n => '    case "' + n + '": return AnyView(' + n + '())');
  const file = path.join(work, 'SwiftNodeRegistry.swift');
  const code = ['import OpenSwiftUICore', '@MainActor enum SwiftNodeRegistry {',
    '  static func make(_ name: String) -> AnyView? {', '    switch name {', ...cases,
    '    default: return nil', '    }', '  }', '}', ''].join('\n');
  if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== code) fs.writeFileSync(file, code);
  return file;
}
module.exports = {loadPageSDK, pageArgs, compilePage, registry, imageFiles};
