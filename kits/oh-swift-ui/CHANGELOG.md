# 更新记录

## 0.2.0-preview.2
- 支持本地图片、有限的系统图标映射、文字测量和截断、横向分隔线、圆角、裁剪、透明度与叠层。未设置固定尺寸的文字按实际排版占位。
- 优化预编译核心，按帧回收不再使用的文字排版对象。
- 页面 ABI 更新至 3。请同步更新 CLI、页面 SDK 和 HAR，重新构建模块的 Swift 库。

## 0.2.0-preview.1
- 页面 ABI 更新至 2，支持按实例合并状态刷新、异步更新及尺寸变化后的重新布局。请使用同版本 CLI、页面 SDK 和 HAR。

## 0.1.0-preview.1
- 首个 GitHub 开发者预览版，提供配套 CLI、ARM64 HAR 和 SHA-256 校验文件。
- QuickStart 使用公开的 SwiftNode 接口。OH-SwiftUI 自有代码采用 MIT 许可。

## 0.1.0-dev.5
- HAR、CLI 和 Swift 运行时由 OH-SwiftUI 独立仓库统一构建，公开组件仍为 SwiftNode。

## 0.1.0-dev.4
- 将公开组件更名为 SwiftNode。支持按名称挂载 Swift 视图和同页多个独立实例。

## 0.1.0-dev.3
- 增加独立的 SwiftPage 宿主、ARM64 绘制和触摸处理。
