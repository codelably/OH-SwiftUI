#!/usr/bin/env node
'use strict';

// Shared by the repository CLI and the copy installed beside a module's Hvigor plugin.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { parseArgs } = require('node:util');
const installed = fs.existsSync(path.join(__dirname, 'swift-ohos.json'));
const lock = require(installed ? './swift-ohos.json' : '../toolchain/swift-ohos.json');
const root = path.resolve(__dirname, '..');
const packaged = !installed && !fs.existsSync(path.join(root, 'scripts/build.ps1'));
const location = path.join(__dirname, 'local.json');
const userHome = require('node:os').homedir();
const defaultHome = fs.existsSync(path.join(userHome, '.ohswiftui', 'paths.json')) &&
  !fs.existsSync(path.join(userHome, '.oh-swift-ui', 'paths.json')) ? '.ohswiftui' : '.oh-swift-ui';
const local = path.resolve(process.env.OHSWIFT_HOME ||
  (installed && fs.existsSync(location) ? JSON.parse(fs.readFileSync(location, 'utf8')).home :
    packaged || installed ? path.join(userHome, defaultHome) : path.join(root, '.ohswiftui-local')));
const sdk = path.join(local, lock.version);
const resource = path.join(sdk, 'resource');
const rt = path.join(resource, 'ohos', 'aarch64', 'swiftrt.o');
const core = path.join(sdk, 'providers/driver/build/swift/lib/swift/ohos/libswiftCore.so');
const entry = installed ? root : path.join(root, 'tests/NativeHost/entry');
const swiftDir = path.join(entry, 'src/main/swift');
const prebuilt = path.join(entry, 'src/main/prebuilt', lock.abi);
const page = installed && require('./module.json').template === 'openswiftui';
const libraries = env => ['libanswer.so', ...(env.page?.runtime || ['libswiftCore.so'])];
const exe = process.platform === 'win32' ? '.exe' : '';
const digest = data => createHash('sha256').update(data).digest('hex');
const hashFile = file => digest(fs.readFileSync(file));
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const write = (file, data) => fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
const mkdir = dir => fs.mkdirSync(dir, { recursive: true });

function check(condition, message) {
  if (!condition) throw new Error(message);
}

function run(bin, args) {
  return execFileSync(bin, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true,
    maxBuffer: 32 * 1024 * 1024 });
}

function detectNative() {
  const dirs = (process.env.PATH || '').split(path.delimiter);
  const bin = dirs.find(dir => dir && fs.existsSync(path.join(dir, 'hvigorw.bat')));
  const roots = [process.env.DEVECO_SDK_HOME, bin && path.resolve(bin, '../sdk'),
    path.join(process.env.ProgramFiles || 'C:/Program Files', 'Huawei/DevEco Studio/sdk')];
  return roots.filter(Boolean).map(dir => path.join(dir, 'default/openharmony/native'))
    .find(dir => fs.existsSync(path.join(dir, 'oh-uni-package.json')));
}

function setup(opts) {
  const configFile = path.join(local, 'paths.json');
  const pinned = path.join(sdk, 'paths.json');
  const config = fs.existsSync(pinned) ? read(pinned) : fs.existsSync(configFile) ? read(configFile) : {};
  const payload = path.join(root, 'dist/windows-x64.tar.gz');
  if (packaged && !opts.archive && fs.existsSync(payload)) {
    const sha = fs.readFileSync(payload + '.sha256', 'utf8').trim();
    const compiler = path.join(sdk, 'bin/swift-frontend.exe');
    const pageDir = path.join(sdk, 'page-sdk');
    if (config.payload !== sha || !fs.existsSync(compiler) || !fs.existsSync(core) ||
        !fs.existsSync(path.join(pageDir, 'page.json'))) {
      check(hashFile(payload) === sha, '离线工具链校验失败，请重新安装完整 CLI');
      mkdir(sdk);
      run('tar', ['-xf', payload, '-C', sdk]);
    }
    // SwiftGlibc's module map also requires assert.h at a fixed relative path.
    // Forward it to the local NDK when the archive omits the full sysroot.
    if (fs.existsSync(path.join(pageDir, 'compat-headers/fts.h'))) {
      const header = path.join(pageDir, 'target-sdk/sysroot/ohos/usr/include/assert.h');
      if (!fs.existsSync(header)) {
        mkdir(path.dirname(header));
        fs.writeFileSync(header, '#include <assert.h>\n', { flag: 'wx' });
      }
    }
    config.payload = sha;
    config.frontend = compiler;
    config.pageSDK = pageDir;
  } else if (opts.archive || !fs.existsSync(core)) {
    const archive = path.resolve(opts.archive || process.env.OHSWIFT_ARCHIVE ||
      (!packaged && !installed ? path.join(root, '.OH-SwiftUI/swift-ohos', lock.archive) : lock.archive));
    check(fs.existsSync(archive), '请指定 --archive ' + lock.archive);
    check(hashFile(archive) === lock.sha256, 'OHOS 工具链归档 SHA-256 与锁定版本不符');
    mkdir(sdk);
    run('tar', ['-xf', archive, '-C', sdk, 'resource/shims', 'resource/ohos/aarch64/swiftrt.o',
      ...lock.modules.map(name => 'resource/ohos/' + name + '.swiftmodule'),
      'providers/driver/build/swift/lib/swift/ohos/libswiftCore.so', 'LICENSE', 'NOTICE']);
  }
  if (!installed && !packaged && !config.frontend && !process.env.OHSWIFT_FRONTEND) {
    const host = path.join(root, '.OH-SwiftUI/host/bin/swift-frontend.exe');
    if (fs.existsSync(host)) config.frontend = host;
  }
  if (opts.frontend) config.frontend = path.resolve(opts.frontend);
  if (opts.native) config.native = path.resolve(opts.native);
  if (opts['page-sdk']) config.pageSDK = path.resolve(opts['page-sdk']);
  if (config.pageSDK && !installed) {
    const revision = fs.readFileSync(path.join(__dirname, '../toolchain/openswiftui/OpenSwiftUI.rev'), 'utf8').trim();
    require('./page.cjs').loadPageSDK(config.pageSDK, lock, revision);
  }
  const env = environment(config, true);
  config.native = env.native;
  config.frontend = env.frontend;
  write(pinned, config);
  write(configFile, config);
}

function environment(opts, withCompiler) {
  const pinned = path.join(sdk, 'paths.json');
  const configPath = fs.existsSync(pinned) ? pinned : path.join(local, 'paths.json');
  const localPaths = fs.existsSync(configPath) ? read(configPath) : {};
  const native = opts.native || process.env.OHSWIFT_NATIVE || localPaths.native || detectNative();
  check(native && fs.existsSync(path.join(native, 'oh-uni-package.json')),
    '未找到鸿蒙 NDK，请通过 --native 指定 SDK 的 native 目录');
  const ndk = read(path.join(native, 'oh-uni-package.json'));
  check(Number(ndk.apiVersion) >= lock.minApi, 'NDK 需要 API ' + lock.minApi + ' 或更高版本');
  const tool = name => path.resolve(native, 'llvm/bin', name + exe);
  const env = { native: path.resolve(native), ndk: ndk.version, clang: tool('clang'), elf: tool('llvm-readelf') };
  for (const file of [env.clang, env.elf, path.join(native, 'sysroot')]) {
    check(fs.existsSync(file), '缺少 NDK 文件 ' + file);
  }
  if (!withCompiler) return env;
  const modules = lock.modules.map(name => path.join(resource, 'ohos', name + '.swiftmodule', lock.target + '.swiftmodule'));
  for (const file of [rt, core, ...modules, path.join(resource, 'shims/module.modulemap')]) {
    check(fs.existsSync(file), '缺少 ' + file + '，请先运行 setup');
  }
  check(hashFile(core) === lock.runtimeSha256, 'Swift 运行库校验失败，请重新执行 setup');
  env.frontend = opts.frontend || process.env.OHSWIFT_FRONTEND || localPaths.frontend || 'swift-frontend' + exe;
  try {
    env.version = run(env.frontend, ['-version']).split(/\r?\n/)[0];
  } catch {
    throw new Error('无法启动 swift-frontend，请通过 --frontend 指定 Swift ' + lock.swift + ' 编译器');
  }
  check(env.version.includes('Swift version ' + lock.swift + ' '), '需要 Swift ' + lock.swift + '，实际为 ' + env.version);
  if (page) {
    const dir = path.resolve(opts.pageSDK || process.env.OHSWIFTUI_SDK || localPaths.pageSDK || path.join(sdk, 'page-sdk'));
    const revision = fs.readFileSync(path.join(__dirname, 'OpenSwiftUI.rev'), 'utf8').trim();
    env.page = require('./page.cjs').loadPageSDK(dir, lock, revision);
  }
  return env;
}

function inspect(dir, env) {
  const files = {};
  for (const name of libraries(env)) {
    const file = path.join(dir, name);
    const elf = run(env.elf, ['-h', '-d', file]);
    check(/Machine:\s+AArch64/.test(elf) && /Type:\s+DYN/.test(elf), name + ' 并非 ARM64 动态库');
    check(elf.includes('Library soname: [' + name + ']'), name + ' 缺少预期的 SONAME');
    const deps = [...elf.matchAll(/\(NEEDED\).+?\[(.+?)\]/g)].map(match => match[1]);
    const paths = [...elf.matchAll(/\((?:RUNPATH|RPATH)\).+?\[(.+?)\]/g)].map(match => match[1]);
    check(paths.every(value => value === '$ORIGIN'), '发现不可移植的运行库搜索路径 ' + paths);
    const allowed = env.page ? [...env.page.runtime, 'libc.so', 'libc++_shared.so', 'libohcrypto.so',
      'libtime_service_ndk.so', 'libhilog_ndk.z.so'] : name === 'libanswer.so' ? ['libswiftCore.so', 'libc.so'] : ['libc++_shared.so', 'libc.so'];
    for (const dep of deps) check(allowed.includes(dep), name + ' 依赖未打包的库 ' + dep);
    if (name === 'libanswer.so') {
      const symbols = run(env.elf, ['--dyn-syms', '--wide', file]);
      for (const name of ['oh_counter_create', 'oh_counter_destroy',
        'oh_counter_click', 'oh_counter_touch', ...(env.page ? ['oh_swift_node_create', 'oh_counter_frame', 'oh_counter_resize',
          'oh_page_asset', 'oh_page_abi', 'oh_page_observe', 'oh_page_flush', 'oh_page_read'] :
          ['ohswiftui_answer', 'oh_counter_read'])]) {
        check(new RegExp('FUNC\\s+GLOBAL\\s+\\S+\\s+\\d+\\s+' + name + '\\b').test(symbols),
          '缺少 Swift 导出函数 ' + name + '，预编译模式请重新执行 stage-prebuilt');
      }
      check(deps.includes('libswiftCore.so'), 'Swift 核心库未链接');
    }
    files[name] = { sha256: hashFile(file), dependencies: deps };
  }
  check(files['libswiftCore.so'].sha256 === lock.runtimeSha256, 'Swift 核心库与锁定版本不匹配');
  return files;
}

function compile(env, work, variant) {
  const sources = fs.readdirSync(swiftDir, { recursive: true }).filter(name => name.endsWith('.swift')).sort()
    .map(name => path.join(swiftDir, name));
  check(sources.length > 0, '未找到 Swift 源文件 ' + swiftDir);
  if (!installed && !packaged) {
    sources.push(path.join(root, 'runtime/starter/Bridge.swift'), path.join(root, 'runtime/starter/CounterBridge.swift'));
  }
  if (env.page) {
    sources.push(require('./page.cjs').registry(swiftDir, sources, work));
    sources.unshift(path.join(env.page.dir, 'OHGlue.swift'),
      path.join(__dirname, 'framework/Controls.swift'), path.join(__dirname, 'framework/SwiftNode.swift'),
      path.join(__dirname, 'framework/PageHost.swift'));
  }
  const manifest = path.join(work, 'manifest.json');
  const images = env.page ? require('./page.cjs').imageFiles(swiftDir) : [];
  const inputs = [__filename, rt, ...sources, ...images, ...(env.page ? [require.resolve('./page.cjs')] : [])];
  const key = digest(JSON.stringify([lock, env, variant, inputs.map(file => [file, hashFile(file)])]));
  if (fs.existsSync(manifest)) {
    const old = read(manifest);
    if (old.key === key && libraries(env).every(name => {
      const file = path.join(work, name);
      return fs.existsSync(file) && hashFile(file) === old.files[name].sha256;
    })) {
      console.log('Swift cache hit');
      return;
    }
  }
  console.log('Swift compile: ' + sources.map(file => path.basename(file)).join(', '));
  if (env.page) require('./page.cjs').compilePage(run, env, lock, work, variant, sources, images);
  else compileStarter(env, work, variant, sources);
  const files = inspect(work, env);
  write(manifest, { key, target: lock.target, swift: lock.version, variant, ndk: env.ndk, files });
}

function compileStarter(env, work, variant, sources) {
  const object = path.join(work, 'Answer.o');
  const sysroot = path.join(env.native, 'sysroot');
  run(env.frontend, ['-frontend', '-c', '-parse-as-library', variant === 'debug' ? '-Onone' : '-O',
    '-module-name', installed ? 'SwiftApp' : 'QuickAnswer',
    '-target', lock.target, '-sdk', sysroot, '-resource-dir', resource, '-I', path.join(resource, 'ohos'),
    '-module-cache-path', path.join(work, 'module-cache'), '-o', object, ...sources]);
  fs.copyFileSync(core, path.join(work, 'libswiftCore.so'));
  run(env.clang, ['--target=aarch64-linux-ohos', '--sysroot=' + sysroot, '-D__OHOS_API__=' + lock.minApi,
    '-fPIC', '-shared', '-Wl,--no-undefined,-soname,libanswer.so', '-Wl,-rpath,$ORIGIN',
    rt, object, '-L' + work, '-lswiftCore', '-o', path.join(work, 'libanswer.so')]);
}

function build(opts) {
  check(!page || ((!opts.mode || opts.mode === 'source') && !opts.out && !opts.work),
    'OpenSwiftUI 页面仅支持源码构建到模块目录');
  const mode = opts.mode || 'source';
  check(['prebuilt', 'source'].includes(mode), '未知模式 ' + mode);
  const env = environment(opts, mode === 'source');
  const variant = opts.variant || 'release';
  check(['debug', 'release'].includes(variant), '构建模式仅支持 debug 和 release');
  const suffix = installed ? [mode, variant, lock.abi] : [mode, lock.abi];
  const out = path.resolve(opts.out || path.join(entry, 'build/swift', ...suffix));
  const work = path.resolve(opts.work || path.join(entry, 'build/swift-cache', ...suffix));
  mkdir(work);
  const from = mode === 'source' ? work : prebuilt;
  if (mode === 'source') {
    compile(env, work, variant);
  } else {
    check(fs.existsSync(path.join(prebuilt, 'manifest.json')), '缺少预编译示例，请获取预编译包或运行 stage-prebuilt');
    const expected = read(path.join(prebuilt, 'manifest.json'));
    const actual = inspect(prebuilt, env);
    check(expected.target === lock.target && expected.swift === lock.version &&
      libraries(env).every(name => expected.files[name].sha256 === actual[name].sha256), '预编译产物校验失败');
  }
  mkdir(out);
  if (installed) fs.writeFileSync(path.join(out, 'libraries.txt'), libraries(env).join('\n') + '\n');
  for (const name of [...libraries(env), ...(opts.work ? [] : ['manifest.json'])]) {
    const dest = path.join(out, name);
    const src = path.join(from, name);
    if (!fs.existsSync(dest) || hashFile(src) !== hashFile(dest)) fs.copyFileSync(src, dest);
  }
  console.log('Swift ' + mode + ' → ' + out);
}

function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    har: { type: 'string' }, template: { type: 'string' }, 'page-sdk': { type: 'string' },
    archive: { type: 'string' }, frontend: { type: 'string' }, native: { type: 'string' },
    mode: { type: 'string' }, out: { type: 'string' }, work: { type: 'string' }, 'swift-only': { type: 'boolean' },
    module: { type: 'string' }, variant: { type: 'string' }, bundle: { type: 'string' },
    apply: { type: 'boolean' }, 'dry-run': { type: 'boolean' }, help: { type: 'boolean' }, version: { type: 'boolean' }
  } });
  const [cmd] = positionals;
  if (cmd === 'toolchain' && positionals.length === 1) {
    console.log('项目锁定 ' + lock.version + ' | ' + lock.target);
    const versions = fs.existsSync(local) ? fs.readdirSync(local).filter(name =>
      /^\d+\.\d+\.\d+-ohos\.\d+$/.test(name) && fs.existsSync(path.join(local, name, 'resource/ohos/aarch64/swiftrt.o'))) : [];
    console.log('已安装 ' + (versions.join(', ') || '无，请运行 setup'));
    return;
  }
  if (values.version || cmd === 'version') {
    const version = installed ? require('./module.json').version : require('../package.json').version;
    console.log('oh-swift-ui ' + version + ' | Swift ' + lock.swift + ' | ' + lock.version + ' | ' + lock.target + ' | API ' + lock.minApi);
    return;
  }
  if (values.help || !cmd || cmd === 'help') {
    console.log('oh-swift-ui setup [--archive FILE] [--frontend FILE] [--native DIR] [--page-sdk DIR]\n' +
      'oh-swift-ui doctor | toolchain | version | stage-prebuilt\n' +
      'oh-swift-ui build --swift-only [--variant debug|release] [--mode source|prebuilt]');
    if (!installed) console.log('oh-swift-ui init DIR --bundle com.example.app [--template starter|openswiftui] [--har FILE] [--dry-run]\n' +
      'oh-swift-ui add MODULE [--dry-run] [--template starter|openswiftui] [--har FILE]\noh-swift-ui upgrade MODULE [--apply]\n' +
      'oh-swift-ui doctor | build --swift-only --module MODULE');
    return;
  }
  if (!installed && ['init','add','upgrade'].includes(cmd)) {
    check(positionals.length === 2 && positionals[1].trim(), '请指定一个目标目录');
    return require('./project.cjs')(cmd, path.resolve(positionals[1]), values, local);
  }
  check(positionals.length === 1, '请指定一个命令');
  check(!values.har && !values.template && (!values['page-sdk'] || cmd === 'setup'), '请检查模板参数或页面 SDK 参数');
  if (values.module) {
    check(!installed && ['doctor', 'build'].includes(cmd), '--module 仅用于根目录 doctor 或 build');
    const driver = fs.existsSync(path.resolve(values.module, 'oh-swift-ui/module.json')) ? 'oh-swift-ui' : 'ohswiftui';
    const dir = path.resolve(values.module, driver);
    check(fs.existsSync(path.join(dir, 'swift-ohos.json')), '模块尚未接入，请先运行 add');
    const args = [path.join(dir, driver + '.cjs'), cmd];
    for (const [name, value] of Object.entries(values)) {
      if (name !== 'module') args.push('--' + name, ...(value === true ? [] : [value]));
    }
    execFileSync(process.execPath, args, { stdio: 'inherit', windowsHide: true });
    return;
  }
  check(!values.apply && !values['dry-run'] && !values.bundle, '该命令不接受工程写入选项');
  if (packaged && (cmd === 'build' || cmd === 'stage-prebuilt')) {
    throw new Error('请在已接入的模块中运行 node oh-swift-ui/oh-swift-ui.cjs，或为 build 指定 --module');
  }
  if (cmd === 'setup') setup(values);
  if (cmd === 'doctor' || cmd === 'setup') {
    const env = environment(values, true);
    if (env.page) console.log('OpenSwiftUI ' + env.page.revision + ' | ' + env.page.dir);
    console.log(env.version + ' | NDK ' + env.ndk + ' | ' + lock.target);
  } else if (cmd === 'stage-prebuilt') {
    build({ ...values, mode: 'source', out: prebuilt, work: undefined });
  } else if (cmd === 'build' && values['swift-only']) {
    build(values);
  } else {
    throw new Error('使用 setup、doctor、build --swift-only 或 stage-prebuilt');
  }
}
try {
  main();
} catch (error) {
  console.error('[OH-SwiftUI] ' + error.message);
  process.exitCode = 1;
}
