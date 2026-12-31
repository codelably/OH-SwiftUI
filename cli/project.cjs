'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const stage = 'templates/stage/';
const host = '../kits/oh-swift-ui/src/main/';
const read = file => fs.readFileSync(file, 'utf8');
const asset = file => read(path.join(__dirname, file));
const template = name => asset('templates/' + name);
const json = value => JSON.stringify(value, null, 2) + '\n';
const hash = value => createHash('sha256').update(Buffer.isBuffer(value) ? value : value.replace(/\r\n/g, '\n')).digest('hex');
const kitName = '@codelably/oh-swift-ui';
const manifest = 'oh-swift-ui/module.json';
const location = 'oh-swift-ui/local.json';
const native = { path: './src/main/cpp/oh-swift-ui/CMakeLists.txt', abiFilters: ['arm64-v8a'] };
const nativeDependency = { 'liboh_swift_ui.so': 'file:./src/main/cpp/types/liboh_swift_ui' };
const pluginImport = "import { ohSwiftUI } from './oh-swift-ui/plugin';";

const archiveName = 'oh-swift-ui/oh-swift-ui.har';
const harDependency = { [kitName]: 'file:./' + archiveName };
const same = (a,b) => Buffer.isBuffer(a) && Buffer.isBuffer(b) ? a.equals(b) : a === b;

function kitArchive(file) {
  const version = require('../package.json').version;
  const archive = path.resolve(file ?? path.join(__dirname, '../dist/oh-swift-ui-' + version + '.har'));
  check(archive.endsWith('.har') && fs.existsSync(archive), '找不到 HAR 文件 ' + archive + '，请先构建 Kit 或安装完整 CLI');
  const run = require('node:child_process').execFileSync;
  const pkg = JSON.parse(run('tar', ['-xOf', archive, 'package/oh-package.json5'], {windowsHide:true}));
  check(pkg.name === kitName && pkg.version === version, '请使用与 CLI 同版本的 ' + kitName);
  return fs.readFileSync(archive);
}
const panelFiles = ['src/main/swift/Answer.swift', 'src/main/swift/Counter.swift', 'src/main/ets/pages/SwiftPanel.ets'];

function check(ok, message) {
  if (!ok) throw new Error(message);
}

function framework(kind, editable, har, legacy, archive, oldPage) {
  const page = kind === 'openswiftui';
  const driver = legacy ? 'ohswiftui' : 'oh-swift-ui';
  const lib = legacy ? 'libohswiftui' : 'liboh_swift_ui';
  const cpp = 'src/main/cpp/' + driver + '/';
  const files = {};
  if (har) files[archiveName] = archive;
  files[driver + '/.gitignore'] = '/local.json\n';
  files[driver + '/plugin.ts'] = template('plugin.ts').replaceAll('oh-swift-ui', driver);
  files[driver + '/' + driver + '.cjs'] = asset('oh-swift-ui.cjs');
  files[driver + '/swift-ohos.json'] = asset('../toolchain/swift-ohos.json');
  files[cpp + 'stage.cmake'] = template('stage.cmake');
  files[cpp + 'CMakeLists.txt'] = template(har ? 'runtime.cmake' : 'CMakeLists.txt').replaceAll('oh_swift_ui', lib.slice(3));
  if (!har) {
    if (legacy) files[cpp + 'CMakeLists.txt'] += '\ntarget_compile_definitions(ohswiftui PRIVATE OH_SWIFT_LEGACY)\n';
    const types = 'src/main/cpp/types/' + lib + '/';
    files[types + 'index.d.ts'] = page ? asset(host + 'cpp/types/liboh_swift_ui/index.d.ts') : template('index.d.ts');
    files[types + 'oh-package.json5'] = json({ name: lib + '.so', version: '0.1.0', types: './index.d.ts' });
    for (const name of ['bridge.cpp','counter.h','counter.cpp','counter_surface.h','counter_surface.cpp','page_paint.h']) {
      files[cpp + name] = asset(host + 'cpp/' + name);
    }
    if (page) {
      files['src/main/ets/pages/SwiftNode.ets'] = asset(host + 'ets/SwiftNode.ets').replace('liboh_swift_ui', lib);
      if (oldPage) files['src/main/ets/pages/SwiftPage.ets'] = "export { SwiftNode as SwiftPage } from './SwiftNode';\n";
      files[cpp + 'counter_frame.h'] = asset(host + 'cpp/counter_frame.h');
      files[cpp + 'page_resources.h'] = asset(host + 'cpp/page_resources.h');
      files[cpp + 'page_queue.h'] = asset(host + 'cpp/page_queue.h');
    }
  }
  if (page) {
    files[driver + '/page.cjs'] = asset('page.cjs');
    files[driver + '/OpenSwiftUI.rev'] = asset('../toolchain/openswiftui/OpenSwiftUI.rev');
    files['src/main/swift/Index.swift'] = template('Index.swift');
    for (const name of ['Controls.swift', 'SwiftNode.swift', 'PageHost.swift']) {
      files[driver + '/framework/' + name] = asset('../runtime/openswiftui/' + name);
    }
  } else {
    files['src/main/ets/pages/SwiftPanel.ets'] = template('SwiftPanel.ets').replace('liboh_swift_ui', lib);
    for (const name of ['Answer.swift', 'Counter.swift']) {
      files['src/main/swift/' + name] = template('starter/' + name);
    }
    for (const name of ['Bridge.swift', 'CounterBridge.swift']) {
      files['src/main/swift/' + name] = asset('../runtime/starter/' + name);
    }
  }
  const managed = {};
  for (const [file, content] of Object.entries(files)) {
    if (!editable.includes(file)) managed[file] = hash(content);
  }
  files[driver + '/module.json'] = json({ schema: 1, template: kind, har, version: require('../package.json').version,
    toolchain: JSON.parse(files[driver + '/swift-ohos.json']).version, managed });
  return files;
}

function application(bundle, name, kind, dependency) {
  check(typeof bundle === 'string' && /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/.test(bundle)
    && bundle.length <= 128, '请用 --bundle 指定应用包名，例如 com.example.hello');
  const app = JSON.parse(asset(stage + 'AppScope/app.json5'));
  app.app.bundleName = bundle;
  const profile = JSON.parse(asset(stage + 'build-profile.template.json5'));
  const files = {
    '.gitignore': '/build-profile.json5\n.idea/\n.hvigor/\n.cxx/\n.preview/\n.ohswiftui-local/\noh_modules/\nbuild/\nlocal.properties\n*.p12\n*.p7b\n*.cer\n*.jks\n',
    'AppScope/app.json5': json(app),
    'AppScope/resources/base/element/string.json': json({ string: [{ name: 'app_name', value: name }] }),
    'build-profile.json5': json(profile),
    'build-profile.template.json5': json(profile),
    'entry/build-profile.json5': json({ apiType: 'stageMode', buildOption: { externalNativeOptions: native },
      targets: [{ name: 'default' }] }),
    'entry/hvigorfile.ts': "import { hapTasks } from '@ohos/hvigor-ohos-plugin';\n" + pluginImport +
      '\n\nexport default { system: hapTasks, plugins: [ohSwiftUI()] };\n',
    'entry/oh-package.json5': json({ name: 'entry', version: '1.0.0', dependencies: dependency }),
    'entry/src/main/ets/pages/Index.ets': template(kind === 'openswiftui' ? 'PageIndex.ets' : 'Index.ets')
      .replace('./SwiftNode', dependency[kitName] ? kitName : './SwiftNode')
  };
  for (const file of ['hvigorfile.ts', 'hvigor/hvigor-config.json5', 'oh-package.json5',
    'AppScope/resources/base/media/app_icon.svg', 'AppScope/resources/base/profile/configuration.json',
    'entry/src/main/module.json5', 'entry/src/main/ets/EntryAbility.ets',
    'entry/src/main/resources/base/profile/main_pages.json','entry/src/main/resources/base/element/color.json']) {
    files[file] = asset(stage + file);
  }
  return files;
}

// Use the TypeScript parser shipped with Hvigor. Never execute project scripts during planning.
function typescript() {
  const dirs = (process.env.PATH || '').split(path.delimiter);
  const wrapper = process.platform === 'win32' ? 'hvigorw.bat' : 'hvigorw';
  const dir = dirs.find(d => d && fs.existsSync(path.join(d, wrapper)));
  const ts = dir && path.resolve(dir, '../hvigor/hvigor/node_modules/typescript');
  check(ts && fs.existsSync(ts), 'add 需要命令行工具自带的 TypeScript，请检查 PATH 中的 hvigorw');
  return require(ts);
}

function integration(load, dependency, migrate = false) {
  const ts = typescript();
  const files = {};
  function parse(file, isScript = false) {
    const source = load(file);
    const prefix = isScript ? '' : 'export default ';
    const ast = ts.createSourceFile(file + '.ts', prefix + source, ts.ScriptTarget.Latest, true);
    const exports = ast.statements.filter(ts.isExportAssignment);
    check(!ast.parseDiagnostics.length && exports.length === 1 && (isScript || ast.statements.length === 1),
      '无法安全解析 ' + file + '，未修改文件');
    const root = exports[0].expression;
    function get(obj, name) {
      check(obj && ts.isObjectLiteralExpression(obj) && obj.properties.every(p => ts.isPropertyAssignment(p)
        && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name))), file + ' 需要静态对象配置');
      const props = obj.properties.filter(p => p.name.text === name);
      check(props.length < 2, file + ' 存在重复配置 ' + name);
      return props[0]?.initializer;
    }
    // Insert before existing properties so comments, trailing commas and unrelated options survive.
    function insert(obj, value) {
      const array = ts.isArrayLiteralExpression(obj);
      check(array || ts.isObjectLiteralExpression(obj), file + ' 需要静态数组或对象');
      const at = obj.getStart(ast) + 1 - prefix.length;
      const sep = (array ? obj.elements : obj.properties).length ? ', ' : ' ';
      files[file] = source.slice(0, at) + ' ' + value + sep + source.slice(at);
    }
    return { root, get, insert, source };
  }
  if (migrate) {
    const file = 'oh-package.json5';
    const pkg = parse(file);
    const dep = pkg.get(pkg.get(pkg.root, 'dependencies'), kitName);
    check(dep && ts.isStringLiteral(dep) && dep.text.startsWith('file:'), '请检查原 HAR 依赖');
    const start = dep.getStart() - 'export default '.length;
    files[file] = pkg.source.slice(0, start) + JSON.stringify(dependency[kitName]) +
      pkg.source.slice(dep.end - 'export default '.length);
    return files;
  }
  const mod = parse('src/main/module.json5');
  const type = mod.get(mod.get(mod.root, 'module'), 'type')?.text;
  check(['entry','feature'].includes(type), '请选择 Stage HAP 模块目录，例如 MyApp/entry');
  const profile = parse('build-profile.json5');
  const get = profile.get;
  check(get(profile.root, 'apiType')?.text === 'stageMode', '仅支持 Stage 模型');
  const targets = get(profile.root, 'targets');
  check(targets && ts.isArrayLiteralExpression(targets), '缺少静态 targets 配置');
  const names = targets.elements.map(target => get(target, 'name')?.text);
  check(names.includes('default') && names.every(name => ['default', 'ohosTest'].includes(name)) &&
    new Set(names).size === names.length, '目前仅支持一个 default 生产目标');
  check(!/\bexternalNativeOptions\b/.test(profile.source) && load('src/main/cpp/CMakeLists.txt', true) === undefined,
    '已有原生构建配置，请保留原有 CMake 设置，未自动合并');
  const build = get(profile.root, 'buildOption');
  const value = JSON.stringify({ externalNativeOptions: native });
  if (build) {
    check(!get(build, 'externalNativeOptions'), '已有原生构建配置');
    profile.insert(build, value.slice(1,-1));
  } else profile.insert(profile.root, '"buildOption": ' + value);

  const pkg = parse('oh-package.json5');
  const deps = pkg.get(pkg.root, 'dependencies');
  if (deps) {
    for (const name of [kitName, 'liboh_swift_ui.so', 'libohswiftui.so']) {
      check(!pkg.get(deps, name), '已存在依赖 ' + name);
    }
    pkg.insert(deps, JSON.stringify(dependency).slice(1,-1));
  } else pkg.insert(pkg.root, '"dependencies": ' + JSON.stringify(dependency));

  const file = 'hvigorfile.ts';
  const script = parse(file, true);
  check(script.get(script.root, 'system')?.text === 'hapTasks' && !/\bohSwiftUI\b/.test(script.source),
    '需要标准 hapTasks 默认导出且尚未注册 ohSwiftUI');
  const plugins = script.get(script.root, 'plugins');
  check(!plugins || ts.isArrayLiteralExpression(plugins), 'plugins 需使用数组字面量');
  script.insert(plugins || script.root, plugins ? 'ohSwiftUI()' : 'plugins: [ohSwiftUI()]');
  files[file] = pluginImport + (script.source.includes('\r\n') ? '\r\n' : '\n') + files[file];
  return files;
}

module.exports = function project(command, dir, opts, home) {
  const init = command === 'init';
  const upgrade = command === 'upgrade';
  const allowed = init ? ['bundle','dry-run'] : ['apply','dry-run'];
  if (!upgrade) allowed.push('template', 'har');
  check(Object.keys(opts).every(key => allowed.includes(key)) && !(opts.apply && opts['dry-run']), '工程命令参数冲突，请查看 --help');
  const apply = upgrade ? opts.apply : !opts['dry-run'];
  const exists = fs.existsSync(dir);
  check(!exists || fs.statSync(dir).isDirectory(), '目标不是目录');
  if (init) check(!exists || !fs.readdirSync(dir).length, 'init 只写入空目录或新目录');
  else check(exists, '找不到模块目录 ' + dir);
  const prefix = init ? 'entry/' : '';
  const files = {};
  const changes = new Set();
  function load(file) {
    const segments = file.split('/');
    let target = dir;
    for (const segment of segments) {
      target = path.join(target, segment);
      const stat = fs.lstatSync(target, { throwIfNoEntry: false });
      check(!stat || !stat.isSymbolicLink(), '拒绝写入链接路径 ' + target);
    }
    if (!fs.existsSync(target)) return undefined;
    return file.endsWith('.har') ? fs.readFileSync(target) : read(target);
  }
  const legacy = !init && !!load('ohswiftui/module.json');
  const metadata = legacy ? 'ohswiftui/module.json' : manifest;
  const machine = legacy ? 'ohswiftui/local.json' : location;
  const text = upgrade && load(metadata);
  if (upgrade) check(text, '找不到模块清单，请先运行 add');
  const before = upgrade ? JSON.parse(text) : {};
  const har = upgrade ? !!before.har : opts.har !== undefined || !opts.template;
  const kind = before.template ?? opts.template ?? (har ? 'openswiftui' : 'starter');
  check(!har || kind === 'openswiftui', '--har 仅支持 openswiftui 模板');
  const dependency = har ? harDependency : nativeDependency;
  check(['starter', 'openswiftui'].includes(kind), '模板仅支持 starter 和 openswiftui');
  if (init) Object.assign(files, application(opts.bundle, path.basename(dir), kind, dependency));
  const editable = kind === 'openswiftui' ? ['src/main/swift/Index.swift'] : panelFiles;
  const oldPage = !!before.managed?.['src/main/ets/pages/SwiftPage.ets'];
  const kit = framework(kind, editable, har, legacy, har && kitArchive(opts.har), oldPage);
  if (upgrade) {
    check(before.schema === 1 && before.managed, '无法识别模块版本');
    for (const file of Object.keys(before.managed)) {
      check(Object.hasOwn(kit, file) && !editable.includes(file) && file !== metadata, '不支持自动移除 ' + file);
      const current = load(file);
      check(current !== undefined && hash(current) === before.managed[file], '托管文件缺失或已手动修改，请先核对 ' + file);
      changes.add(file);
    }
    if (har && !before.managed[archiveName]) {
      Object.assign(files, integration(load, dependency, true));
      changes.add('oh-package.json5');
      console.log('升级后请将已有 ArkTS 页面中的 SwiftPage 改为 SwiftNode。');
    }
    changes.add(metadata);
    for (const file of editable) delete kit[file];
  } else if (!init) {
    check(!load(metadata), '模块已接入，请使用 upgrade');
    Object.assign(files, integration((file, optional = false) => {
      const source = load(file);
      check(optional || source, '缺少模块文件 ' + file);
      return source;
    }, dependency));
    Object.keys(files).forEach(file => changes.add(file));
  }
  for (const [file, value] of Object.entries(kit)) files[prefix + file] = value;
  files[prefix + machine] = json({ home });
  if (upgrade) changes.add(machine);

  const plan = [];
  for (const [file, content] of Object.entries(files)) {
    const old = load(file);
    check(old === undefined || changes.has(file), '文件冲突，未覆盖 ' + file);
    if (!same(old, content)) plan.push({ file, old, content });
  }
  console.log(command + ' ' + dir);
  for (const item of plan) console.log((item.old === undefined ? '+ ' : '~ ') + item.file);
  if (!plan.length) return console.log('模块已是当前版本');
  if (!apply) return console.log(upgrade ? '仅预览，添加 --apply 写入' : '仅预览，移除 --dry-run 写入');
  const written = [];
  try {
    for (const item of plan) {
      const dest = path.join(dir, item.file);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      check(same(load(item.file), item.old), '文件在预览后发生变化 ' + item.file);
      fs.writeFileSync(dest, item.content, { flag: item.old === undefined ? 'wx' : 'w' });
      written.push(item);
    }
  } catch (error) {
    for (const item of written.reverse()) {
      const dest = path.join(dir, item.file);
      if (same(load(item.file), item.content)) {
        if (item.old === undefined) fs.unlinkSync(dest);
        else fs.writeFileSync(dest, item.old);
      }
    }
    throw error;
  }
  console.log('完成。Swift 源码位于 ' + prefix + 'src/main/swift/');
  const component = kind === 'openswiftui' ? 'SwiftNode' : 'SwiftPanel';
  if (command === 'add' && har) return console.log("在页面中 import { SwiftNode } from '@codelably/oh-swift-ui'，使用 SwiftNode()");
  if (command === 'add') console.log("在同目录页面中 import { " + component + " } from './" + component + "'，使用 " + component + "()");
};
