// Materialize only the CLI-managed parts of a source checkout. Application files
// and the developer's signing profile always belong to the sample.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const project = path.join(root, 'examples/QuickStart');
const entry = path.join(project, 'entry');
// A contributor may have prepared the SDK in this checkout or installed the
// offline CLI once for all projects. Honor an explicit OHSWIFT_HOME first.
if (!process.env.OHSWIFT_HOME) {
  const home = require('node:os').homedir();
  const version = require('../toolchain/swift-ohos.json').version;
  const sdk = [path.join(root, '.ohswiftui-local'), path.join(home, '.oh-swift-ui'), path.join(home, '.ohswiftui')]
    .find(dir => fs.existsSync(path.join(dir, version, 'paths.json')) || fs.existsSync(path.join(dir, 'paths.json')));
  if (sdk) process.env.OHSWIFT_HOME = sdk;
}
const cli = (...args) => execFileSync(process.execPath,
  [path.join(root, 'cli/oh-swift-ui.cjs'), ...args], { stdio: 'inherit', windowsHide: true });

if (fs.existsSync(path.join(entry, 'oh-swift-ui/module.json'))) {
  // The CLI checks the previous hashes before refreshing its files.
  cli('upgrade', entry, '--apply');
} else {
  const dirs = ['oh-swift-ui', 'src/main/cpp/oh-swift-ui'];
  for (const dir of dirs) {
    if (fs.existsSync(path.join(entry, dir))) throw new Error('Incomplete CLI installation in ' + dir);
  }
  const cache = path.join(root, '.ohswiftui-local');
  fs.mkdirSync(cache, { recursive: true });
  const work = fs.mkdtempSync(path.join(cache, 'sample-'));
  try {
    const app = path.join(work, 'QuickStart');
    const config = JSON.parse(fs.readFileSync(path.join(project, 'AppScope/app.json5'), 'utf8'));
    cli('init', app, '--bundle', config.app.bundleName);
    for (const dir of dirs) {
      const dest = path.join(entry, dir);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.renameSync(path.join(app, 'entry', dir), dest);
    }
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}
