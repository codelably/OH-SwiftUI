# OH-SwiftUI

用 Swift 写鸿蒙界面。把 `SwiftNode()` 放进现有 ArkUI 布局，编辑 `Index.swift`，然后在 DevEco Studio 点击「运行」。页面路由、签名和系统能力继续由鸿蒙工程管理。

**[0.2.0-preview.3 开发者预览](https://github.com/codelably/OH-SwiftUI/releases/tag/v0.2.0-preview.3) · Windows x64 → ARM64 · API 23**　支持已有 Stage 工程和新建应用。

OH-SwiftUI 是 HCompass Kits 收录的独立项目。这个仓库统一维护 `@codelably/oh-swift-ui` HAR、`@codelably/oh-swift-ui-cli`、Swift 运行时和工具链，版本独立于 HCompass Framework。

## 1. 首次安装

在 Windows x64 上准备 Node.js 24、DevEco Studio 和 API 23 SDK。确认 PowerShell 可以运行 `ohpm`、`hvigorw`、`java` 和 `tar`，并已安装 [Visual C++ x64 运行库](https://learn.microsoft.com/zh-cn/cpp/windows/latest-supported-vc-redist)。目标设备使用 ARM64。

### 在线安装

```powershell
$releases = Invoke-RestMethod 'https://api.github.com/repos/codelably/OH-SwiftUI/releases'
$cli = $releases.assets | Where-Object { $_.name -like 'codelably-oh-swift-ui-cli-*.tgz' } | Select-Object -First 1
if (!$cli) { throw '未找到安装包，请使用离线安装' }
npm.cmd install -g --ignore-scripts $cli.browser_download_url
oh-swift-ui setup
```

### 离线安装

从 [GitHub 预览版](https://github.com/codelably/OH-SwiftUI/releases/tag/v0.2.0-preview.3) 下载[完整 CLI 安装包](https://github.com/codelably/OH-SwiftUI/releases/download/v0.2.0-preview.3/codelably-oh-swift-ui-cli-0.2.0-preview.3.tgz) 和 [SHA256SUMS.txt](https://github.com/codelably/OH-SwiftUI/releases/download/v0.2.0-preview.3/SHA256SUMS.txt)。将两个文件放到同一目录，在该目录执行以下命令，校验通过后再安装。

```powershell
$entry = Get-Content .\SHA256SUMS.txt | Where-Object { $_ -match '  codelably-oh-swift-ui-cli-.*\.tgz$' }
if (@($entry).Count -ne 1) { throw '请检查校验清单' }
$expected, $file = $entry -split '  ', 2
if ((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ine $expected) {
    throw '安装包校验失败，请重新下载'
}
npm.cmd install -g --offline --ignore-scripts ".\$file"
oh-swift-ui setup
```

完整安装包包含 Windows Swift 编译器、ARM64 运行库、页面 SDK 和配套 HAR。首次安装和更新 CLI 后都请运行 `setup`。单独下载 HAR 无法编译 Swift 源码。此版本通过 GitHub Releases 分发，尚未发布到 npm 或 OHPM。

## 2. 接入应用

### 已有工程

在应用根目录运行以下命令。

```powershell
oh-swift-ui add entry
```

把 `entry` 换成你的 HAP 模块目录即可。命令会直接写入构建配置、复制配套 HAR 并创建 `src/main/swift/Index.swift`，保留已有页面和应用签名。想先查看改动时使用 `oh-swift-ui add entry --dry-run`。

在 DevEco Studio 同步工程。打开要放置 Swift 视图的 ArkTS 页面，添加下面的导入，在已有容器中加入 `SwiftNode()`。以下是完整页面示例。

```typescript
import { SwiftNode } from '@codelably/oh-swift-ui'

@Entry
@ComponentV2
struct Index {
  build() {
    Stack() {
      SwiftNode()
    }
    .width('100%')
    .height('100%')
  }
}
```

### 新建工程

没有现成应用时，改用下面的命令，包名换成自己的应用 ID。生成的工程已经放好了 `SwiftNode()`，无需再运行 `add`。

```powershell
oh-swift-ui init HelloSwift --bundle com.example.helloswift
```

用 DevEco Studio 打开 `HelloSwift`，同步依赖，在根工程的 `build-profile.json5` 中配置本机签名。

## 3. 编辑 Swift 并运行

打开 `entry/src/main/swift/Index.swift`。默认视图使用 `@State` 保存文字。

```swift
import OpenSwiftUICore

struct Index: View {
    @State private var message = "Hello World"

    var body: some View {
        Text(message)
            .onTapGesture {
                message = "Welcome"
            }
            .frame(width: 220, height: 60)
    }
}
```

连接 ARM64 真机，点击「运行」。看到 **Hello World** 后点击文字，它会变成 **Welcome**。把初始文字改为自己的内容，再点击「运行」即可验证修改。Hvigor 会自动编译并打包 Swift。

## 运行仓库里的 QuickStart

[QuickStart](examples/QuickStart) 由 CLI 生成。它在一个 ArkUI 页面上放置了默认 Swift 视图和两个独立计数器。查看 [ArkTS 页面](examples/QuickStart/entry/src/main/ets/pages/Index.ets)、[默认视图](examples/QuickStart/entry/src/main/swift/Index.swift) 和 [计数器](examples/QuickStart/entry/src/main/swift/Views/CounterView.swift) 即可了解接入方式。

已安装完整离线包并运行过 `oh-swift-ui setup` 时，在仓库根目录使用 PowerShell 7 执行以下命令。首次构建会准备配套 HAR 和 CLI 管理的文件。

```powershell
.\scripts\build.ps1 -Unsigned
```

随后用 DevEco Studio 打开 `examples/QuickStart`，同步工程，配置本机签名后点击「运行」。从源码构建工具链时参见[构建说明](scripts/README.md)。

## 同一页放多个 Swift 视图

新建 `entry/src/main/swift/Views/CountView.swift`。文件名与类型名相同，使用大写英文字母开头的英文标识符，视图需支持无参数初始化。

```swift
import OpenSwiftUICore

struct CountView: View {
    @State private var count = 0

    var body: some View {
        Button("Count: \(count)") { count += 1 }
            .frame(width: 200, height: 48)
    }
}
```

把前面 ArkTS 示例的 `Stack` 换成下面的布局。两个计数器使用同一个 Swift 类型，点击其中一个不会改变另一个。

```typescript
Column({ space: 12 }) {
  SwiftNode().width('100%').height(100)
  SwiftNode({ name: 'CountView' }).width('100%').height(100)
  SwiftNode({ name: 'CountView' }).width('100%').height(100)
}
.width('100%')
.height('100%')
.justifyContent(FlexAlign.Center)
```

`SwiftNode()` 默认加载根目录的 `Index.swift`。构建时会自动注册 `Views/` 直属目录下的 Swift 文件。模型和辅助代码可放在 `Models/` 等其他目录中。

## 在 ArkTS 和 Swift 之间传递数据

用 `SwiftNode` 的 `input` 传入字段，在 Swift 里通过 `@Environment(\.swiftNode)` 读取输入，调用 `send` 发送事件。ArkTS 通过 `onEvent` 接收事件，通过 `onError` 处理错误。字段支持字符串、有限数值、布尔值和 `null`，暂不支持嵌套对象和数组。

[两张资料卡示例](https://hcompass.codelably.com/oh-swift-ui/interop/)展示了如何更新一张卡片、保留用户编辑的内容，并将提交事件送回对应的宿主。

## 常见问题

| 遇到的情况 | 处理方式 |
| --- | --- |
| 找不到鸿蒙 NDK | 运行 `oh-swift-ui setup --native "C:\SDK\openharmony\native"`，然后用 `oh-swift-ui doctor --module entry` 检查 |
| 导入 HAR 时报错 | 在应用根目录运行 `ohpm install --all` 并重新同步工程。团队协作时提交模块的 `oh-swift-ui/` 及其中的 HAR，保留自动生成的本机配置忽略规则 |
| 找不到自定义视图 | 检查 `name`、文件名和 Swift 类型名的大小写。查看构建日志中首条带 `.swift` 行列号的错误 |
| 工程已有 CMake | 当前自动接入支持标准 `hapTasks`、单个 `default` 生产目标和静态配置。检测到已有原生构建时会停止，请先在独立模块试用 |
| 从旧版升级 | 安装新版 CLI，执行 `oh-swift-ui setup`。用 `oh-swift-ui upgrade entry` 预览，再加 `--apply` 写入。同步工程并重新编译 Swift 源码，避免旧的 `libanswer.so` 与新 HAR 混用 |

## 支持范围

`Text`、`Button`、`@State`、`VStack`、`HStack`、`ZStack`、`Spacer`、`padding`、`frame`、文字点击与换行已有真机示例。改变同一个 `SwiftNode` 的尺寸会保留状态并更新点击区域。主队列异步修改状态也会触发刷新。[试用嵌套布局示例](https://hcompass.codelably.com/oh-swift-ui/compatibility/#窗口宽度与点击区域)。

[用 Swift 写商品卡片](https://hcompass.codelably.com/oh-swift-ui/guide/product-card.html)展示了如何加载本地图片、设置文字样式、添加 `Divider`、圆角和叠层。系统图标支持有限的字符映射，详见[图文与裁剪](https://hcompass.codelably.com/oh-swift-ui/compatibility/#图文与裁剪)。文本输入、滚动列表与导航建议继续使用 ArkUI。更多示例见 [QuickStart](examples/QuickStart)。

## 演进路线

<!-- 每次发布时同步更新当前版本与链接、所在阶段、已交付能力、下一目标及表中进度，并核对页首、安装命令和支持范围。 -->
**当前版本 [v0.2.0-preview.3](https://github.com/codelably/OH-SwiftUI/releases/tag/v0.2.0-preview.3) · 第一阶段进行中**

本版新增 [SwiftNode 双向通信与生命周期](docs/VERSION-PLAN.md#interop-results)。ArkTS 可以更新输入、深色模式和字号，Swift 可以向对应的宿主发送事件。同一视图保留编辑状态，切换视图或退出时解绑。下一版计划支持滚动、动态集合与长列表。

| 阶段 | 目标版本 | 开发者将能做什么 | 进度 |
| --- | --- | --- | --- |
| 一 · 基础 UI 与运行时 | v0.2.x | 用 Swift 编写列表、表单和多页面流程，与 ArkTS 双向传递数据和事件 | 进行中 |
| 二 · SwiftUI 兼容性 | v0.3.x | 迁移使用共享状态、异步数据、网格和多标签导航的页面 | 计划中 |
| 三 · 动画、手势与图形 | v0.4.x | 实现交互动画、组合手势、自定义布局与绘图 | 计划中 |
| 四 · 鸿蒙集成与性能 | v0.5.x ～ v0.9.x | 适配多窗口、无障碍和系统服务，优化长列表、构建与调试体验 | 计划中 |
| 五 · 应用迁移与正式发布 | v1.0.0 | 迁移多模块应用，按稳定的公开接口和升级指南发布应用 | 计划中 |

表中列出各阶段目标。各版本已支持的能力和限制见 [GitHub Releases](https://github.com/codelably/OH-SwiftUI/releases)。

## 仓库目录

```text
OH-SwiftUI/
├── cli/                    命令行入口、工程生成与 Swift 编译
│   └── templates/          Stage 工程、Hvigor 插件和 CMake 模板
├── docs/                   版本计划、开发要求与验收标准
├── kits/oh-swift-ui/       HAR 模块，导出 SwiftNode，处理绘制和触摸事件
├── runtime/                Swift 控件、视图生命周期与原生桥接
├── toolchain/              Swift 版本、校验值和 OpenSwiftUI 页面 SDK 构建
├── examples/QuickStart/    使用公开 HAR 的示例应用
├── scripts/                构建 HAR、组装离线包、准备示例和配置签名
├── tests/                  工程接入、编译兼容性和设备回归
│   └── NativeHost/         底层互调、混合页面和性能对照工程
├── licenses/               第三方许可证原文
├── .github/workflows/      Windows 自托管构建与验证
└── package.json            CLI 包名、版本、命令入口和打包清单
```

**应用开发者**通常只需修改模块的 `src/main/ets/` 和 `src/main/swift/`。模块下的 `oh-swift-ui/` 和 `src/main/cpp/oh-swift-ui/` 由 CLI 管理。运行示例可从 [QuickStart](examples/QuickStart/README.md) 开始。

**维护者**可查看[版本计划与验收清单](docs/VERSION-PLAN.md)、[源码构建说明](scripts/README.md)和[原生测试说明](tests/NativeHost/README.md)。构建后生成的 `dist/` 存放 HAR 与 CLI 安装包，`.ohswiftui-local/` 存放本机工具链、缓存和日志。这两个目录均不提交到 Git。

## 许可

OH-SwiftUI 自有代码采用 [MIT 许可](LICENSE)。离线包中的 Swift、OpenSwiftUI 等组件沿用各自的许可，详见[第三方声明](THIRD_PARTY_NOTICES.md)。
