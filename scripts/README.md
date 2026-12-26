# 从源码构建 OH-SwiftUI

应用开发者可直接按[使用指南](../README.md)安装离线包。以下步骤供维护者在 Windows x64 上从仓库根目录运行。默认分支为 `master`，构建无需检出 HCompass。

## 源码位置

| 目录 | 职责 |
| --- | --- |
| [kits/oh-swift-ui](../kits/oh-swift-ui) | HAR、ArkUI 组件、Node-API、渲染和事件处理 |
| [cli](../cli) | CLI、Stage 工程模板、Hvigor 插件和 Swift 编译驱动 |
| [runtime](../runtime) | Swift 控件、视图生命周期与原生桥接 |
| [toolchain](../toolchain) | 工具链版本、校验信息和 OpenSwiftUI 页面 SDK 构建 |
| [examples/QuickStart](../examples/QuickStart) | 可独立在 DevEco Studio 中打开的示例工程 |
| [tests](../tests) | 工程生成、升级、编译兼容性和设备回归 |

改动跨语言接口时，同步核对 [Swift 入口](../runtime/openswiftui/PageHost.swift)、[C 接口](../kits/oh-swift-ui/src/main/cpp/counter_frame.h) 和 [HAR 加载逻辑](../kits/oh-swift-ui/src/main/cpp/page_runtime.cpp)。

## 准备环境

需要 PowerShell 7、Node.js 24、Git、DevEco Studio 和 API 23 SDK。确保命令行可找到 `ohpm`、`hvigorw`、`java` 和 `tar`。使用与[版本清单](../toolchain/swift-ohos.json)匹配的 OHOS 工具链归档和 Windows Swift 前端。下列路径按本机安装位置替换。

```powershell
node cli/oh-swift-ui.cjs setup --archive C:\SDK\swift-6.0.3-ohos.1-aarch64.tar.gz --frontend C:\Swift\bin\swift-frontend.exe --native C:\SDK\openharmony\native
node cli/oh-swift-ui.cjs doctor
node toolchain/openswiftui/build.cjs --page
```

最后一步会按锁定的提交获取上游源码并生成页面 SDK。已有对应版本构建缓存时可复用。归档、编译器、构建缓存、签名和生成包均留在本机。

## 构建与验证

```powershell
npm.cmd test
.\scripts\build-kit.ps1
.\scripts\pack.ps1
.\scripts\build.ps1 -Product openswiftui -Unsigned
```

- `npm.cmd test` 检查项目生成和升级逻辑，无需预先构建 HAR。
- `build-kit.ps1` 在临时 Stage 工程中构建 Release HAR。`pack.ps1` 将配套的 HAR、Swift 编译器和页面 SDK 打入离线安装包。产物位于 `dist/`。单独执行 `npm pack` 仅生成精简包。
- `build.ps1` 构建 QuickStart。开发机签名保存在被 Git 忽略的 `examples/QuickStart/build-profile.json5` 中。
- 完整的无签名集成测试运行 `.\tests\tooling.ps1`，另需通过 `OHSWIFT_PREVIOUS_CLI` 提供历史 dev.1 安装包。其他参数见 [CI 配置](../.github/workflows/swift-stage.yml)。

## 版本管理

一次变更可同时修改 CLI、HAR、运行时和 SDK。发布预览版前同步更新根 `package.json` 的版本及 HAR 文件名、Kit 的 `oh-package.json5` 和更新记录，核对离线包与 HAR 版本一致。Swift 编译器和上游依赖按各自的锁定版本管理。

HCompass Kits 的使用指南在独立的 HCompass/docs 仓库维护。更新接入方式时，同步检查该仓库的 `kits/oh-swift-ui.md`，无需变更 HCompass 主工程。当前预览包仅供本地验证，对外分发前需核查第三方许可。
