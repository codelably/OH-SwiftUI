# OH-SwiftUI

`@codelably/oh-swift-ui` 提供可嵌入 ArkUI 布局的 `SwiftNode`。开发者预览支持 Windows x64 开发机和 API 23 的 ARM64 设备。

从 [GitHub Releases](https://github.com/codelably/OH-SwiftUI/releases) 安装配套的离线 CLI 后，首次运行 `oh-swift-ui setup`，再在 Stage 工程根目录运行 `oh-swift-ui add entry`。同步 DevEco Studio 工程，打开原有页面。

```typescript
import { SwiftNode } from '@codelably/oh-swift-ui'

@Entry
@ComponentV2
struct Index {
  build() {
    Stack() {
      SwiftNode()
    }.width('100%').height('100%')
  }
}
```

编辑 `entry/src/main/swift/Index.swift`，点击运行。还可以在 `src/main/swift/Views/ProfileCard.swift` 中声明有无参初始化器的 `ProfileCard: View`，用 `SwiftNode({ name: 'ProfileCard' })` 挂载。每个节点独立持有状态。调整同一节点的宽高会保留状态并重新布局，主队列中的异步状态变化也会触发刷新。

使用 `SwiftNode({ name: 'Profile', input: { user: 'Ann' }, onEvent: (event: SwiftNodeEvent) => console.info(event.name) })` 向指定实例传入资料并接收事件。请从本包导入 `SwiftNodeEvent`。在 Swift 视图中声明 `@Environment(\.swiftNode) private var node`，读取 `node.input["user"]`，点击时用 `node.send("submit", node.input)` 回传。传入新对象会替换整份输入，保留当前视图的编辑状态。更换名称或移除节点会解绑旧回调。

将本地 PNG 或 JPEG 放在模块的 `src/main/swift/Images` 目录，使用 `Image("tea")` 按文件名加载。参见[商品卡片示例](https://hcompass.codelably.com/oh-swift-ui/guide/product-card.html)。

升级已有工程时，请先更新 CLI 并运行 `oh-swift-ui setup`，再执行 `oh-swift-ui upgrade entry` 查看变更。确认后加上 `--apply`，同步并重新构建工程，确保页面 SDK、HAR 与 Swift 页面库的接口一致。

OH-SwiftUI 由独立仓库统一维护 HAR、Swift 运行时、工具链和 CLI。HCompass Kits 收录接入文档。自有代码采用 MIT 许可。请使用同版本的离线 CLI，单独引入 HAR 无法编译 Swift 源码。
