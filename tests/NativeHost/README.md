# NativeHost 原生集成测试

这里保留了早期 QuickStart 的多产品配置、`libquickstart.so`、列表与设置会话桥接，以及依赖这些接口的页面。开发者接入示例见 [QuickStart](../../examples/QuickStart)。

在仓库根目录按[源码构建说明](../../scripts/README.md)准备 SDK，随后按需执行以下命令。

```powershell
.\scripts\build.ps1 -NativeHost -Product baseline -Unsigned
node tests/verify-hap.cjs baseline

.\scripts\build.ps1 -NativeHost -Product default -Unsigned
node tests/verify-hap.cjs default --native-host

node cli/oh-swift-ui.cjs stage-prebuilt
.\scripts\build.ps1 -NativeHost -Product prebuilt -Unsigned
node tests/verify-hap.cjs prebuilt

.\scripts\build.ps1 -NativeHost -Product openswiftui -Unsigned
node tests/verify-hap.cjs openswiftui
```

`baseline` 用作纯 ArkTS 对照，`default` 和 `prebuilt` 分别检查 Swift 源码构建与预编译库，`openswiftui` 检查渲染、状态、列表和设置表单。

设备测试使用 [counter-device.cjs](../counter-device.cjs)、[trails-device.cjs](../trails-device.cjs) 和 [settings-device.cjs](../settings-device.cjs)。在本目录的 `build-profile.json5` 中配置本机签名，确认仅连接目标测试设备后，使用 `-Run` 替换 `-Unsigned`。NativeHost 沿用原测试包名，安装会覆盖设备上的 QuickStart，请在专用测试设备上运行。
