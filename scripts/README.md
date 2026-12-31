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
- 完整无签名集成测试运行 `.\tests\tooling.ps1`。将 [上一预览版的完整 CLI](https://github.com/codelably/OH-SwiftUI/releases/tag/v0.2.0-preview.2) 保存到 `dist/`，或通过 `OHSWIFT_PREVIOUS_CLI` 指定归档。历史 dev.1 测试仍可通过该变量选择。其他参数见 [CI 配置](../.github/workflows/swift-stage.yml)。此测试会重建 HAR，生成最终离线包时请在测试后执行 `.\scripts\pack.ps1`。

## 在 OpenHarmony ARM64 测试设备上验证布局

完成页面 SDK 和 HAR 的构建后运行 `hdc list targets`，将目标设备标识传给 `.\tests\layout-device.ps1 -Device <设备标识> -Runs 10`。脚本使用本机 CLI 创建独立工程，交叉编译 [Swift 样例](../tests/fixtures/layout) 和 [C++ 测试程序](../tests/openswiftui/LayoutProbe.cpp)，生成横竖两张色带图，在设备临时目录中验证同名视图、输入合并、事件回传、绑定与生命周期、商品卡片、图文像素、缓存、布局、触摸、异步刷新、卸载及 ABI 拒载，结束时清理设备文件。日志留在脚本输出的本机工程目录。默认执行一轮，设备需要允许在 `/data/local/tmp` 下运行测试程序。

用 `node tests/openswiftui/layout-metrics.cjs --interop <run-1.log> <run-2.log>` 汇总各轮 100 次输入的 P50/P95。PowerShell 可先将 `$runs = (Get-ChildItem <测试工程>/run-*.log).FullName`，再将参数列表写成 `--interop @runs`。输入耗时从 C++ 传入 JSON 开始，到 Swift 返回为止。往返包含更新、布局、Swift 事件送达 C++ 和排空测试循环，不包含 ArkTS 调用和屏幕呈现。

验证真实窗口时进入 LayoutLab 的 Interop 页面。左卡 Edit 一次，Update 两次，Theme 一次，右卡 Submit 一次。检查左卡 Ann2 的计数为 1，右侧提交 Ben 的计数为 0。左侧提交后检查锁定，点击 Error 检查 `input.score`，再点 Update 和 Edit 检查恢复。Switch 往返应更换左卡标识，右卡保持。

离屏测试共用 HAR 加载层和 Native Drawing 绘制代码，不安装应用。验证上屏时可用 DevEco Studio 打开生成的工程，配置测试签名并运行。点击 Shop 切换到商品卡片，点击购物车后应只增加一次计数。点击 Layout 返回后，按[布局验收记录](../docs/VERSION-PLAN.md#layout-results)切换宽度、操作按钮，用 `hdc shell hilog -x -T OHSwiftUI,OHViewGraph` 检查对应进程的提交记录。每次重建 HAR 或更新页面 SDK 后，先同步 CLI 和工程依赖再比较结果。

### 对比布局和内存

在同一台设备上交替运行两个构建。每个构建记录 10 次冷启动，在同一个新进程预热 5 次，再点击 Add 100 次。分别在预热前、预热后、每 20 次点击和结束 2 秒后执行 `hdc shell hidumper --mem <应用进程号>`，按时间顺序将完整输出追加到 `memory.log`。对照时保持应用前台、窗口宽度和采样时点一致。

```powershell
node tests/openswiftui/layout-metrics.cjs cold.log taps.log memory.log
```

启动日志每行保留一次冷启动的 `TotalTime` 与首帧日志。交互日志只保留该进程的 `OHSwiftUI` 和 `OHViewGraph` 记录。脚本按每次刷新计算原生文字与图片测量 `measureNs`，以及扣除测量后的 Swift 更新与布局 `graphNs`。两者合计为 `layoutNs`。从请求帧到进入绘制为 `waitUs`，`drawUs` 包含绘制及提交，`submitUs` 是其中 SurfaceFlush 的耗时。等待帧期间可能合并新状态，各分项的 P95 不可相加。旧日志仍可按原有字段汇总。

可省略内存日志，或按采样顺序传入多个文件。脚本分别报告进程总 PSS、图形、原生堆和动态库的起始值、采样峰值及结束值。各项峰值可能出现在不同时间，不能直接相加。仅有 Total 行的历史记录只能比较总量。

### 对照两版的帧调度与生命周期

[性能测试工程](../tests/openswiftui/performance)只在测试副本中加计时和引用计数。先在 `dist/` 准备两个版本各自的完整离线 CLI，确认本地存在基线 Git 标签。以下命令从仓库根目录执行。每版单独准备，记录输出的工程路径和核心文件摘要。基线从标签提取 HAR 源码，只添加测试计时。候选版使用工作区的 HAR 和 `PageHost.swift`，其余 Swift 代码和核心二进制来自对应的离线 CLI。变更其余模块后需确保归档同步。测试不会替换发行 HAR。

```powershell
.\tests\openswiftui\performance\prepare.ps1 -Version 0.2.0-preview.2
.\tests\openswiftui\performance\prepare.ps1 -Version 0.2.0-preview.3
```

在同一台 1920 × 1200、1 px/vp 的 ARM64 测试设备上使用独立调试签名运行生成的 LayoutLab。先确认包名 `com.codelably.layoutlab` 未占用。下方脚本会反复重启该应用、模拟触摸，仅读取对应进程的测试日志和内存，并采集 RenderService 帧记录。为 `$lab` 和 `$device` 赋值后，对每版各跑三轮。换版本前卸载自己的测试包，测完清理。

```powershell
$tools = 'tests/openswiftui/performance'
foreach ($trial in 1..3) {
    & "$tools/record.ps1" -Device $device -Project $lab -Trial $trial
}
& "$tools/record.ps1" -Device $device -Project $lab -Trial 4 -Lifecycle -Batches 4
& "$tools/record.ps1" -Device $device -Project $lab -Trial 5 -ColdOnly -ColdSamples 30
node "$tools/report.cjs" $lab 1 2 3
node "$tools/report.cjs" $lab --cold 5
& "$tools/read.ps1" -Device $device -Project $lab
```

- `-Lifecycle` 每批 50 次装卸，对照时从相同页面开始。另跑 `-Ark` 和新版专用的 `-Events` 可验证纯 ArkUI 计数和事件往返。专项日志按场景命名，多次测试同一场景时请分别保留工程。
- `-ColdOnly` 只记录冷启动，排除热启动样本。在挂载、布局和绘制的起止点采集 CPU 编号与线程执行时间。按 `report.cjs <工程> --cold <轮次...>` 核对不同 CPU 采样组合。多轮的 `combined` 从全部原始样本计算分位数。`gpuCpuUs` 是创建上下文和屏幕 Surface 的线程耗时，`fontsCpuUs` 只覆盖首次获取字体集合，`submitCpuUs` 覆盖提交调用，三者都不能当作 GPU 执行时间。采样点之间仍可能有迁核，不能由此直接断定慢帧原因。
- `toReadyUs` 从状态失效到绘制数据就绪，`readyToDrawUs` 从就绪到绘制开始。按下反馈可能提前请求帧，`overlapUs` 标出已经和更新重叠的部分。只对同一事件做差。RenderService 的 surface 与 composer 记录按时间戳匹配，无法单凭提交日志判定屏幕实际呈现。
- 单独使用 `-LongRun` 先按标准序列记录 105 次点击，再继续 200 次。每 20 次采样，最后静置 2 秒。保留 `resultsPair*.json` 作为常规对照，`long-Pair*.json` 汇总全部 305 次中的后 300 次。
- 单独使用 `-Lifecycle -Batches 6` 检查 300 次装卸。首次清空及此后每 50 次，`LabHeap` 分别检查异步通知和主队列轮询的关闭回调，`LabRefs` 核对每个监听引用。系统分配器 `mallinfo2` 三项均为零时报告 `bytes: null`。进程 PSS 与分配器统计的采样时刻和含义不同。`LabReads` 统计清空前的全量读取和触摸快捷读取，标准序列应有 106 次全量读取和至少 210 次快捷读取。
- `read.ps1` 使用独立设备临时目录，分别连续读取、间隔约 16.67 ms 读取同一帧，检查五条命令和帧序号，结束后清理。新版还单独测量按压状态查询。用 `-LegacyPage` 搭配优化前的 ABI 4 工程，验证新宿主在旧页面缺少可选符号时仍可读取完整快照。该结果排除了视图更新、触摸和提交。详见[专项复查记录](../docs/VERSION-PLAN.md#interop-performance)。

### 排查原生堆分配与释放

先运行[布局设备测试](../tests/layout-device.ps1)，保留脚本打印的本地工程路径。使用包含 LayoutLab 的 ARM64 Release 工程，避免只包含默认页面的工程。以下命令在设备独立临时目录中运行，每个场景单独启动进程，退出时清理。分配记录只编入测试程序。

```powershell
$tools = './tests/openswiftui/performance'
$project = '.ohswiftui-local/layout-<布局测试工程编号>'
& "$tools/heap.ps1" -Device $device -Project $project -Batch 500
& "$tools/heap.ps1" -Device $device -Project $project -Batch 500 -Control
# 将两个输出路径分别填入下面的命令
node "$tools/heap-report.cjs" "$project/ledger-<编号>" "$project/control-<编号>"
```

- `-Cases` 可指定部分场景。每项先预热一批，从第二批开始记录六批。`click` 对同一页面点击并绘制，`clickOnly` 仅点击与更新快照，`replay` 重绘同一份静态内容。`layout` 重建并卸载页面，包含布局与原生测量，`mount` 还进行离屏绘制。`churn` 每批重新挂载一个页面，连续点击与绘制后卸载。
- `heap.ps1` 校验已知大小的分配和释放。探针转发测试进程经由 `malloc`、`calloc`、`realloc`、`posix_memalign` 和 `free` 的请求，记录请求字节数。直接映射、自定义内存池内部对象、未经过这些入口的分配及系统进程不在覆盖范围内。匹配前的释放可能来自预热期，记为 `unmatched`。重复使用未观察到释放的地址会使本轮无效。
- 正数采样点是预热后的累计操作数。`live`、`bytes` 分别为对应时点记录到的未释放分配数、请求字节数。`carriedBytes` 仅统计从前一批或更早留存下来的字节。对保持挂载的场景，-2 表示清空段落后，-3 表示释放字体集合和图片后，-1 表示销毁页面并处理关闭回调后。查看末尾的 `live step` 记录可追溯最多 64 笔残留的起始批次及调用位置。
- 只在最后一次点击采集仍存活的分配栈。用 NDK 的 `llvm-addr2line -C -f -e <本次目录>/heap-check <模块内偏移>` 核对测试程序的调用位置，ARM64 可用返回地址偏移减 4 定位调用指令。保留与该日志配套的可执行文件。`-Control` 不链接分配记录代码，独立核对 RSS 趋势。两组绝对内存值不可直接相减。
- `strictlyIncreasing` 仅辅助检查连续增长。结合静态对照、跨批留存、卸载后的分配记录、真实窗口的 PSS 与句柄计数判断。参见[本版专项结果](../docs/VERSION-PLAN.md#interop-heap)。

### 对照真实窗口的原生堆

常规测试可用 `record.ps1 -Lifecycle -Batches 10` 加长到 500 次装卸。多批日志在设备上可能发生滚动覆盖，`report.cjs` 会验证相邻快照的精确重叠并去重。缺少重叠或出现序号缺口时重新采集。

单独构建[宿主对照页](../tests/openswiftui/performance/HeapWindow.ets)，在相同尺寸、相同间隔下分别反复显示 SwiftNode、纯 ArkUI 和空白 XComponent。测试页占用独立的 LayoutLab 包名。先按上面的测试工程方式签名，只在包名空闲的测试设备上安装。测试结束后卸载。脚本需要 1920 × 1200、1 px/vp 的前台测试窗口。

```powershell
& "$tools/prepare.ps1" -Version 0.2.0-preview.3 -HeapWindow
# 完成调试签名并安装后，将此处替换为新测试工程路径
& "$tools/heap-window.ps1" -Device $device -Project '.ohswiftui-local/layout-<窗口测试工程编号>'
node "$tools/heap-window.cjs" '<上一步打印的 window 目录>'
```

每组使用新进程。每 100 次装卸暂停采集，500 次结束后再静置 6 秒。核对页面显示和移除计数、Swift 宿主释放次数和监听引用。报告将首次加载后的增长和第 200 至 500 次的变化分开，不能用不同进程的 PSS 差值归因具体对象。

## 版本管理

一次变更可同时修改 CLI、HAR、运行时和 SDK。发布预览版前同步更新根 `package.json` 的版本及 HAR 文件名、Kit 的 `oh-package.json5` 和更新记录，核对离线包与 HAR 版本一致。Swift 编译器和上游依赖按各自的锁定版本管理。

指南在独立的 HCompass/docs 仓库维护。更新接入方式时，同步检查该仓库的 `kits/oh-swift-ui.md`，无需变更 HCompass 主工程。GitHub 预览版使用 `v<版本号>` 标签，附完整 CLI、HAR 和 `SHA256SUMS.txt`。发布前核对 [第三方声明](../THIRD_PARTY_NOTICES.md) 和实际打包内容。
