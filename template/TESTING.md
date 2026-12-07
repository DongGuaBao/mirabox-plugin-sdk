# 显示动作回归测试

在 Windows 上准备带 CEF、Qt 可执行文件的 MiraBox 虚拟宿主，并安装模板依赖。若宿主位于模板同级的 `host` 目录，可直接运行 `npm run test:display`。其他位置通过 PowerShell 设置：

```powershell
$env:MIRABOX_VIRTUAL_HOST_DIR = 'D:/Work/Templates2/host'
npm ci
npm run test:display
```

测试分别构建 StreamDock 和 Craft 插件，打包到临时目录。默认使用 manifest 的第一个动作及其默认颜色，检查宿主收到的首帧能解码且尺寸正确，再请求另一尺寸并核对新帧。指定其他显示动作可运行 `npm run test:display -- com.example.plugin.action1`。自定义 Craft 动作需实现示例的 `sendToPlugin({size: {width, height}})` 请求，或调整验证场景以匹配实际业务消息。
