# 从源码构建 OH-SwiftUI

应用开发者可直接按[使用指南](../README.md)安装离线包。以下步骤供维护者在 Windows x64 上从仓库根目录运行。

## 源码位置

| 目录 | 职责 |
| --- | --- |
| [kits/oh-swift-ui](../kits/oh-swift-ui) | HAR、ArkUI 组件、Node-API、渲染和事件处理 |
| [cli](../cli) | CLI、Stage 工程模板、Hvigor 插件和 Swift 编译驱动 |
| [runtime](../runtime) | Swift 控件、视图生命周期与原生桥接 |
| [toolchain](../toolchain) | 工具链版本、校验信息和 OpenSwiftUI 页面 SDK 构建 |
| [examples/QuickStart](../examples/QuickStart) | 通过公开 HAR 和 `SwiftNode` 接入的示例应用 |
| [tests/NativeHost](../tests/NativeHost) | C++ 桥接、Swift 互调、设置表单与列表回归工程 |
| [tests](../tests) | 工程生成、升级、编译兼容性和设备回归 |

改动跨语言接口时，同步核对 [Swift 入口](../runtime/openswiftui/PageHost.swift)、[C 接口](../kits/oh-swift-ui/src/main/cpp/counter_frame.h) 和 [HAR 加载逻辑](../kits/oh-swift-ui/src/main/cpp/page_runtime.cpp)。

## 准备环境

需要 PowerShell 7、Node.js 24、Git、DevEco Studio 和 API 23 SDK。确保命令行可找到 `ohpm`、`hvigorw`、`java` 和 `tar`。

### 获取 Swift 的 OHOS ARM64 工具链

从源码构建页面 SDK 时，需要上游为 OHOS ARM64 预编译的 Swift 6.0.3 工具链。Windows 上的 `swift-frontend.exe` 负责编译 Swift 源码，这份归档提供目标设备使用的 Swift 标准库模块、运行库、头文件和链接所需的目标文件。直接使用完整离线 CLI 开发应用时，所需文件已随安装包提供，可以跳过这一步。

1. 打开 [OpenHarmonyPCDeveloper/ohos-swift 的下载说明](https://gitcode.com/OpenHarmonyPCDeveloper/ohos-swift/blob/98a60064a615640bfe0d73045ff862e6c604829a/ohos/downloads.md)。该版本的二进制附件仍由原仓库 [swift-toolchain-ohos 的 payload-6.0.3-ohos.1 Release](https://atomgit.com/gcw_hL6s3dcK/swift-toolchain-ohos/releases/tag/payload-6.0.3-ohos.1) 托管。
2. 下载运行包 [swift-toolchain-ohos-6.0.3-ohos.1-aarch64.tar.gz](https://gitcode.com/gcw_hL6s3dcK/swift-toolchain-ohos/releases/download/payload-6.0.3-ohos.1/swift-toolchain-ohos-6.0.3-ohos.1-aarch64.tar.gz)，大小为 182,568,890 字节。保留原始压缩包，无需手动解压。发布页自动生成的源码包和文档附件不能用于此步骤。
3. 在仓库根目录运行下列命令，将路径改成实际下载位置。校验值来自[项目版本清单](../toolchain/swift-ohos.json)，也可对照[上游 SHA256SUMS.txt](https://gitcode.com/gcw_hL6s3dcK/swift-toolchain-ohos/releases/download/payload-6.0.3-ohos.1/SHA256SUMS.txt)。

```powershell
$env:OHSWIFT_ARCHIVE = 'C:\SDK\swift-toolchain-ohos-6.0.3-ohos.1-aarch64.tar.gz'
$lock = Get-Content .\toolchain\swift-ohos.json -Raw | ConvertFrom-Json
if ((Get-FileHash -LiteralPath $env:OHSWIFT_ARCHIVE -Algorithm SHA256).Hash -ine $lock.sha256) {
    throw 'OHOS 工具链校验失败，请检查下载的版本和附件。'
}
```

### 配置 Windows 编译器并生成页面 SDK

在同一个 PowerShell 窗口中继续执行。将 `--frontend` 指向 Windows x64 版 Swift 6.0.3 的编译器，将 `--native` 指向鸿蒙 SDK 的 native 目录。`setup` 和页面 SDK 构建脚本都会读取 `OHSWIFT_ARCHIVE`。如果只向 `setup` 传入 `--archive`，后续脚本仍会使用默认路径。

```powershell
node cli/oh-swift-ui.cjs setup --frontend C:\Swift\bin\swift-frontend.exe --native C:\SDK\openharmony\native
node cli/oh-swift-ui.cjs doctor
node toolchain/openswiftui/build.cjs --page
```

最后一步会按锁定的提交获取上游源码并生成页面 SDK。已有对应版本构建缓存时可复用。归档、编译器、构建缓存、签名和生成包均留在本机。

## 构建与验证

```powershell
npm.cmd test
.\scripts\build-kit.ps1
.\scripts\pack.ps1
.\scripts\build.ps1 -Unsigned
node tests/verify-hap.cjs
```

- `npm.cmd test` 检查项目生成和升级逻辑，无需预先构建 HAR。
- `build-kit.ps1` 在临时 Stage 工程中构建 Release HAR。`pack.ps1` 将配套的 HAR、Swift 编译器和页面 SDK 打入离线安装包。产物位于 `dist/`。单独执行 `npm pack` 仅生成精简包。
- `build.ps1` 默认构建 QuickStart。首次运行通过 `cli/oh-swift-ui.cjs init` 准备 CLI 托管文件，后续通过 `upgrade` 校验和同步。开发机签名保存在被 Git 忽略的 `examples/QuickStart/build-profile.json5` 中。改动 HAR 源码后先执行 `build-kit.ps1` 刷新本地归档。
- 旧的多产品和原生桥接回归使用 [NativeHost](../tests/NativeHost/README.md)，例如 `.\scripts\build.ps1 -NativeHost -Product openswiftui -Unsigned`。
- 完整无签名集成测试运行 `.\tests\tooling.ps1`。将 [上一预览版的完整 CLI](https://github.com/codelably/OH-SwiftUI/releases/tag/v0.2.0-preview.1) 保存到 `dist/`，或通过 `OHSWIFT_PREVIOUS_CLI` 指定归档。历史 dev.1 测试仍可通过该变量选择。其他参数见 [CI 配置](../.github/workflows/swift-stage.yml)。此测试会重建 HAR，生成最终离线包时请在测试后执行 `.\scripts\pack.ps1`。

## 在 OpenHarmony ARM64 测试设备上验证布局

完成页面 SDK 和 HAR 的构建后运行 `hdc list targets`，将目标设备标识传给 `.\tests\layout-device.ps1 -Device <设备标识> -Runs 10`。脚本使用本机 CLI 创建独立工程，交叉编译 [Swift 样例](../tests/fixtures/layout) 和 [C++ 测试程序](../tests/openswiftui/LayoutProbe.cpp)，生成横竖两张色带图，在设备临时目录中验证商品卡片、图文像素、缓存、布局、触摸、异步刷新、卸载及 ABI 拒载，结束时清理设备文件。日志留在脚本输出的本机工程目录。默认执行一轮，设备需要允许在 `/data/local/tmp` 下运行测试程序。

离屏测试共用 HAR 加载层和 Native Drawing 绘制代码，不安装应用。验证上屏时可用 DevEco Studio 打开生成的工程，配置测试签名并运行。点击 Shop 切换到商品卡片，点击购物车后应只增加一次计数。点击 Layout 返回后，按[布局验收记录](../docs/VERSION-PLAN.md#layout-results)切换宽度、操作按钮，用 `hdc shell hilog -x -T OHSwiftUI,OHViewGraph` 检查对应进程的提交记录。每次重建 HAR 或更新页面 SDK 后，先同步 CLI 和工程依赖再比较结果。

### 对比布局和内存

在同一台设备上交替运行两个构建。每个构建记录 10 次冷启动，在同一个新进程预热 5 次，再点击 Add 100 次。分别在预热前、预热后、每 20 次点击和结束 2 秒后执行 `hdc shell hidumper --mem <应用进程号>`，按时间顺序将完整输出追加到 `memory.log`。对照时保持应用前台、窗口宽度和采样时点一致。

```powershell
node tests/openswiftui/layout-metrics.cjs cold.log taps.log memory.log
```

可省略内存日志，或按采样顺序传入多个文件。脚本分别报告进程总 PSS、图形、原生堆和动态库的起始值、采样峰值及结束值。各项峰值可能出现在不同时间，不能直接相加。仅有 Total 行的历史记录只能比较总量。

## 版本管理

一次变更可同时修改 CLI、HAR、运行时和 SDK。发布预览版前同步更新根 `package.json` 的版本及 HAR 文件名、Kit 的 `oh-package.json5` 和更新记录，核对离线包与 HAR 版本一致。Swift 编译器和上游依赖按各自的锁定版本管理。

指南在独立的 HCompass/docs 仓库维护。更新接入方式时，同步检查该仓库的 `kits/oh-swift-ui.md`，无需变更 HCompass 主工程。GitHub 预览版使用 `v<版本号>` 标签，附完整 CLI、HAR 和 `SHA256SUMS.txt`。发布前核对 [第三方声明](../THIRD_PARTY_NOTICES.md) 和实际打包内容。
