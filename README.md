# OH-SwiftUI

用 Swift 写鸿蒙界面。把 `SwiftNode()` 放进现有 ArkUI 布局，编辑 `Index.swift`，然后在 DevEco Studio 点击「运行」。页面路由、签名和系统能力继续由鸿蒙工程管理。

**开发者预览 · Windows x64 → ARM64 · API 23**　支持已有 Stage 工程和新建应用。

OH-SwiftUI 是 HCompass Kits 收录的独立项目。这个仓库统一维护 `@codelably/oh-swift-ui` HAR、`@codelably/oh-swift-ui-cli`、Swift 运行时和工具链，版本独立于 HCompass Framework。

## 1. 首次安装

准备 Node.js 24、DevEco Studio 和鸿蒙命令行工具。请确认 PowerShell 中可以运行 `ohpm`、`hvigorw`、`java` 和 `tar`。在离线安装包所在目录运行以下命令。使用本仓库的本机构建时，安装包在 `dist` 下。维护者可参考[构建说明](scripts/README.md)。

```powershell
npm.cmd install -g --offline --ignore-scripts .\codelably-oh-swift-ui-cli-0.1.0-dev.5.tgz
oh-swift-ui setup
```

完整离线包包含 Swift 编译器、页面 SDK 和 HAR。`setup` 在本机安装工具链并查找鸿蒙 NDK。每台开发机配置一次，设备上无需安装 Swift。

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

## 常见问题

| 遇到的情况 | 处理方式 |
| --- | --- |
| 找不到鸿蒙 NDK | 运行 `oh-swift-ui setup --native "C:\SDK\openharmony\native"`，然后用 `oh-swift-ui doctor --module entry` 检查 |
| 导入 HAR 时报错 | 在应用根目录运行 `ohpm install --all` 并重新同步工程。团队协作时提交模块的 `oh-swift-ui/` 及其中的 HAR，保留自动生成的本机配置忽略规则 |
| 找不到自定义视图 | 检查 `name`、文件名和 Swift 类型名的大小写。查看构建日志中首条带 `.swift` 行列号的错误 |
| 工程已有 CMake | 当前自动接入支持标准 `hapTasks`、单个 `default` 生产目标和静态配置。检测到已有原生构建时会停止，请先在独立模块试用 |
| 从旧版升级 | 安装新版 CLI，执行 `oh-swift-ui setup`。用 `oh-swift-ui upgrade entry` 预览，再加 `--apply` 写入。使用旧 HAR 的页面请把导入和调用中的 `SwiftPage` 改为 `SwiftNode` |

## 支持范围

`Text`、`Button`、`@State`、`VStack`、`HStack`、`frame`、文字点击与换行已有真机验证。当前 `Text` 和 `Button` 使用鸿蒙绘制实现。输入、滚动列表与导航建议继续使用 ArkUI。更多示例见 [QuickStart](examples/QuickStart)。

| 阶段 | 进展 |
| --- | --- |
| 运行与绘制 | 已验证 Swift 交叉编译、原生互调、OpenSwiftUI 布局和状态刷新 |
| 混合应用 | 已验证 ArkUI 列表、导航与设置表单的混合接入 |
| 开发工具 | 已完成本机构建、增量编译和升级测试 |
| 开发者预览 | 已提供本地 HAR 和 CLI，支持命名视图及多实例 |
