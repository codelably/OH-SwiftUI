# QuickStart

这个 Stage 工程使用 `@codelably/oh-swift-ui` 提供的 `SwiftNode`。页面中的三个节点共享一个 HAR，每个节点独立管理视图状态。

## 运行

1. 按[安装指南](../../README.md#1-首次安装)配置开发工具，或使用[源码构建环境](../../scripts/README.md)。
2. 在仓库根目录运行 `.\scripts\build.ps1 -Unsigned`。首次构建会创建本机配置、准备 HAR、安装依赖并生成无签名 HAP。
3. 用 DevEco Studio 打开本目录，在根工程的 `build-profile.json5` 中配置签名，选择 `default` 后运行。
4. 点击 **Hello World**，文字变为 **Welcome**。点击下方任一计数器，另一个计数器的数值保持不变。

## 修改界面

| 文件 | 可以修改的内容 |
| --- | --- |
| [Index.ets](entry/src/main/ets/pages/Index.ets) | ArkUI 标题、布局、节点大小和视图名称 |
| [Index.swift](entry/src/main/swift/Index.swift) | `SwiftNode()` 默认显示的视图 |
| [CounterView.swift](entry/src/main/swift/Views/CounterView.swift) | 两个 `SwiftNode({ name: 'CounterView' })` 共用的视图类型 |

`entry/oh-swift-ui/` 和 `entry/src/main/cpp/oh-swift-ui/` 由 CLI 管理。后者只有用于复制 Swift 运行库的 CMake 文件。渲染和原生交互由 HAR 处理。

要在自己的项目中实现相同效果，可运行 `oh-swift-ui init HelloSwift --bundle com.example.helloswift`，再将上表的三个文件放到生成工程的相同位置。
