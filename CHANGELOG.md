# OH-SwiftUI 更新记录

## 0.1.0-dev.5

- 由 OH-SwiftUI 独立仓库统一维护 CLI、HAR、Swift 运行时与工具链。HCompass Kits 提供接入文档。
- CLI 包名调整为 `@codelably/oh-swift-ui-cli`，命令保持 `oh-swift-ui`。本地离线安装包文件名增加 `codelably-` 前缀。
- 分离工程模板和示例应用。HAR、CLI 打包无需读取 QuickStart 的页面、构建配置或签名。

## 0.1.0-dev.4

- HAR 导出 `SwiftNode`，支持默认视图、命名视图及同页多实例。
- 离线安装包提供配套的编译器和页面 SDK，支持 `setup`、`init` 及 `add`。
