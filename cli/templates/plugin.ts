import type { HvigorPlugin, HvigorNode } from '@ohos/hvigor';
import { OhosPluginId, OhosHapContext } from '@ohos/hvigor-ohos-plugin';
import { execFileSync } from 'child_process';
import { join } from 'path';

export function ohSwiftUI(): HvigorPlugin {
  return {
    pluginId: 'org.oh-swift-ui.swift',
    apply(node: HvigorNode) {
      node.afterNodeEvaluate(() => {
        const hap: OhosHapContext = node.getContext(OhosPluginId.OHOS_HAP_PLUGIN);
        if (!hap) throw new Error('OH-SwiftUI requires a HAP module');
        const moduleDir = hap.getModulePath();
        node.registerTask({
          name: 'default@CompileSwift',
          dependencies: ['default@PreBuild'],
          postDependencies: ['default@BuildNativeWithCmake'],
          run() {
            const driver = join(moduleDir, 'oh-swift-ui', 'oh-swift-ui.cjs');
            execFileSync(process.execPath,
              [driver, 'build', '--swift-only', '--variant', hap.getBuildMode()],
              { cwd: moduleDir, stdio: 'inherit', windowsHide: true });
          }
        });
      });
    }
  };
}
