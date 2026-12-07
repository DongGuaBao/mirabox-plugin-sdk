# 显示与交互测试

在 Windows 上验证模板的渲染和交互。需要 MiraBox 虚拟宿主（含 CEF 与 Qt 可执行文件），并已安装模板依赖。

```powershell
$env:MIRABOX_VIRTUAL_HOST_DIR = '<虚拟宿主目录>'
npm ci
npm run test:display
```

`MIRABOX_VIRTUAL_HOST_DIR` 指向虚拟宿主的安装目录或源码目录；宿主与模板在同一父目录时，也可以直接运行 `npm run test:display`。

测试会分别构建 StreamDock 和 Craft 插件到临时目录。默认使用 manifest 的第一个动作及其默认颜色，检查宿主收到的首帧可解码且尺寸正确，再请求另一尺寸并核对新帧。

指定其他动作：

```sh
npm run test:display -- com.example.plugin.action1
```

自定义 Craft 动作需要实现示例中的 `sendToPlugin({ size: { width, height } })` 请求，或调整验证场景以匹配实际业务消息。
