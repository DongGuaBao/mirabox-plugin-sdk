# 图像输出与刷新

- 显示时先取得当前实例的正确尺寸，分别遵循 [StreamDock](../hosts/streamdock.md) 与 [Craft](../hosts/craft.md) 规则。重绘时提交完整图像。
- StreamDock 多状态动作先 `setState` 再 `setImage`。切换状态可能清空自绘图。Craft 的文字、状态和反馈都绘入组件画面，输出格式见[宿主协议速查](../hosts/protocol.md)。
- SVG 遵循宿主支持的 Tiny 1.2 子集。颜色优先用 `rgb()` 或颜色名，编码 data URL 时处理特殊字符。嵌入磁盘图片见[文件访问](file-access.md)。
- Craft 已编码图像可走 `setImageBlob`，紧密排列的 RGBA8 像素可走 `setImageRGBA`。检查缓冲区有效范围、宽高、行跨度和 MIME，避免传入整块底层分配中的无效部分。C++ 可直接写帧或接入[外部内存池](../backends/cpp.md#cpp-frames)。
- 静态画面在显示或有效设置改变时重绘。连续画面限制生产速率和在途帧，队列繁忙时丢弃旧画面，避免忙循环。发送成功通常只说明已入队。检查 SDK 的 `docs/send-buffer.md`，并用真实宿主测量显示延迟。
- [隐藏、移除和重连](../core/lifecycle.md)时清理生产任务，防止旧实例向新实例提交图像。
