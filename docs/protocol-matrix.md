# 宿主协议与 SDK 接口矩阵

由 `protocol/*.json` 生成。在 SDK 仓库运行 `npm run check:api` 核对实现，运行 `node scripts/protocol.mjs --write` 更新文档。

接收和发送以各 SDK 入口为视角。适用宿主列列出已有开发文档和实现覆盖的用法，不保证所有宿主版本都提供同样的能力。横线表示该入口没有列出对应的专用接口。

同名事件可以出现在两个方向。`setImageBlob` 使用 `setImage` 作为二进制头部的事件名。两种二进制图片的布局均为 4 字节大端 JSON 长度、UTF-8 JSON 和图像数据。

## 接收事件（28）

| 接收事件 | 适用宿主 | Node.js | Web | C++ | PI | 说明 |
| --- | --- | --- | --- | --- | --- | --- |
| `willAppear` | StreamDock、Craft | `Action.willAppear` | `Action.willAppear` | `Action::willAppear` | — | 初始化或恢复实例，读取 settings |
| `willDisappear` | StreamDock、Craft | `Action.willDisappear` | `Action.willDisappear` | `Action::willDisappear` | — | 隐藏实例，停止高开销渲染。Craft 在此兜底清理 |
| `deleteAction` | StreamDock | `Action.deleteAction` | `Action.deleteAction` | `Action::deleteAction` | — | 永久删除实例，Craft 不发送 |
| `didReceiveSettings` | StreamDock、Craft | `Action.didReceiveSettings` | `Action.didReceiveSettings` | `Action::didReceiveSettings` | `Property.didReceiveSettings` | 动作设置更新，PI 首次收到时触发本地 willAppear |
| `didReceiveGlobalSettings` | StreamDock、Craft | `Plugin.didReceiveGlobalSettings` | `Plugin.didReceiveGlobalSettings` | `Plugin::didReceiveGlobalSettings` | `Property.didReceiveGlobalSettings` | 全局设置更新 |
| `sendToPlugin` | StreamDock、Craft | `Action.sendToPlugin` | `Action.sendToPlugin` | `Action::sendToPlugin` | — | PI 消息，RPC 消息先交给 SDK 处理 |
| `sendToPropertyInspector` | StreamDock、Craft | — | — | — | `Property.sendToPropertyInspector` | 后端发给 PI 的消息 |
| `propertyInspectorDidAppear` | StreamDock | `Action.propertyInspectorDidAppear` | `Action.propertyInspectorDidAppear` | `Action::propertyInspectorDidAppear` | — | 配置页打开 |
| `propertyInspectorDidDisappear`<br>兼容 `propertyInspectorDisappear` | StreamDock | `Action.propertyInspectorDidDisappear` | `Action.propertyInspectorDidDisappear` | `Action::propertyInspectorDidDisappear` | — | 配置页关闭 |
| `titleParametersDidChange` | StreamDock | `Action.titleParametersDidChange` | `Action.titleParametersDidChange` | `Action::titleParametersDidChange` | — | 标题或样式变化 |
| `keyDown` | StreamDock | `Action.keyDown` | `Action.keyDown` | `Action::keyDown` | — | 按键按下 |
| `keyUp` | StreamDock | `Action.keyUp` | `Action.keyUp` | `Action::keyUp` | — | 按键松开 |
| `dialDown` | StreamDock | `Action.dialDown` | `Action.dialDown` | `Action::dialDown` | — | 旋钮按下 |
| `dialUp` | StreamDock | `Action.dialUp` | `Action.dialUp` | `Action::dialUp` | — | 旋钮松开 |
| `dialRotate` | StreamDock | `Action.dialRotate` | `Action.dialRotate` | `Action::dialRotate` | — | 旋钮旋转，读取 ticks 和 pressed |
| `touchTap` | StreamDock | `Action.touchTap` | `Action.touchTap` | `Action::touchTap` | — | 旋钮上方屏幕或 Mira75 Card 的点击和长按 |
| `touchEvent` | StreamDock | `Action.touchEvent` | `Action.touchEvent` | `Action::touchEvent` | — | 其他触摸 Card 上的触点变化 |
| `deviceDidConnect` | StreamDock | `Plugin.deviceDidConnect` | `Plugin.deviceDidConnect` | `Plugin::deviceDidConnect` | — | 设备连接 |
| `deviceDidDisconnect` | StreamDock | `Plugin.deviceDidDisconnect` | `Plugin.deviceDidDisconnect` | `Plugin::deviceDidDisconnect` | — | 设备断开 |
| `applicationDidLaunch` | StreamDock | `Plugin.applicationDidLaunch` | `Plugin.applicationDidLaunch` | `Plugin::applicationDidLaunch` | — | 监听的应用启动 |
| `applicationDidTerminate` | StreamDock | `Plugin.applicationDidTerminate` | `Plugin.applicationDidTerminate` | `Plugin::applicationDidTerminate` | — | 监听的应用退出 |
| `systemDidWakeUp` | StreamDock | `Plugin.systemDidWakeUp` | `Plugin.systemDidWakeUp` | `Plugin::systemDidWakeUp` | — | 系统唤醒 |
| `unRegistrationScreenSaver`<br>兼容 `unRegistrationScreenSaverEvent` | StreamDock | `Action.unRegistrationScreenSaverEvent` | `Action.unRegistrationScreenSaverEvent` | `Action::unRegistrationScreenSaverEvent` | — | 取消屏保事件注册 |
| `stopBackground` | StreamDock | `Plugin.stopBackground` | `Plugin.stopBackground` | `Plugin::stopBackground` | — | 宿主要求停止背景动画 |
| `keyDownCord` | StreamDock | `Plugin.keyDownCord` | `Plugin.keyDownCord` | `Plugin::keyDownCord` | — | 按键区域坐标按下 |
| `keyUpCord` | StreamDock | `Plugin.keyUpCord` | `Plugin.keyUpCord` | `Plugin::keyUpCord` | — | 按键区域坐标松开 |
| `lockScreen` | StreamDock | `Plugin.lockScreen` | `Plugin.lockScreen` | `Plugin::lockScreen` | — | 锁屏 |
| `unLockScreen` | StreamDock | `Plugin.unLockScreen` | `Plugin.unLockScreen` | `Plugin::unLockScreen` | — | 解锁 |

## 发送命令（21）

| 发送命令 | 适用宿主 | Node.js | Web | C++ | PI | 说明 |
| --- | --- | --- | --- | --- | --- | --- |
| `setSettings` | StreamDock、Craft | `Action.setSettings` | `Action.setSettings` | `Action::setSettings` | `Property.saveSettings` | 保存当前实例设置 |
| `getSettings` | StreamDock | `Plugin.getSettings` | `Plugin.getSettings` | `Action::getSettings` | `Property.getSettings` | 请求实例设置，响应为 didReceiveSettings |
| `setGlobalSettings` | StreamDock、Craft | `Plugin.setGlobalSettings` | `Plugin.setGlobalSettings` | `Plugin::setGlobalSettings` | `Property.setGlobalSettings` | 保存全局设置，Craft 省略 context |
| `getGlobalSettings` | StreamDock、Craft | `Plugin.getGlobalSettings` | `Plugin.getGlobalSettings` | `Plugin::getGlobalSettings` | `Property.getGlobalSettings` | 请求全局设置，Craft 省略 context |
| `sendToPropertyInspector` | StreamDock、Craft | `Action.sendToPropertyInspector` | `Action.sendToPropertyInspector` | `Action::sendToPropertyInspector` | — | 回复当前实例的 PI，包含 action 和 context |
| `sendToPlugin` | StreamDock、Craft | — | — | — | `Property.sendToPlugin` | PI 向后端发消息 |
| `openUrl` | StreamDock、Craft | `Plugin.openUrl` | `Plugin.openUrl` | `Plugin::openUrl` | `Property.openUrl` | 打开网址 |
| `logMessage` | StreamDock | `Plugin.logMessage` | `Plugin.logMessage` | `Plugin::logMessage` | `Property.logMessage` | 写入调试日志 |
| `setImage` | StreamDock、Craft | `Action.setImage` | `Action.setImage` | `Action::setImage` | — | 发送完整图片的 data URL |
| `setImageBlob`<br>二进制 `setImage` | Craft | `Action.setImageBlob` | `Action.setImageBlob` | `Action::setImageBlob` | — | 编码图片，JSON 头包含 MIME 类型 |
| `setImageRGBA`<br>二进制 `setImageRGBA` | Craft | `Action.setImageRGBA` | `Action.setImageRGBA` | `Action::setImageRGBA` | — | 紧密排列的 RGBA8，长度为宽 × 高 × 4 |
| `lightControl` | Craft | `Plugin.lightControl` | `Plugin.lightControl` | `Plugin::lightControl` | — | 全屏告警，active 为 false 时关闭 |
| `setTitle` | StreamDock | `Action.setTitle` | `Action.setTitle` | `Action::setTitle` | — | 更新标题 |
| `setState` | StreamDock | `Action.setState` | `Action.setState` | `Action::setState` | — | 切换多状态按键 |
| `showAlert` | StreamDock | `Action.showAlert` | `Action.showAlert` | `Action::showAlert` | — | 显示警告图标 |
| `showOk` | StreamDock | `Action.showOk` | `Action.showOk` | `Action::showOk` | — | 显示确认图标 |
| `switchToProfile` | StreamDock | `Plugin.switchToProfile` | `Plugin.switchToProfile` | `Plugin::switchToProfile` | — | 切换配置，页码从 1 开始 |
| `triggerKey` | StreamDock | `Action.triggerKey` | `Action.triggerKey` | `Action::triggerKey` | — | 发送超级热键 |
| `setBackground` | StreamDock | `Plugin.setBackground` | `Plugin.setBackground` | `Plugin::setBackground` | — | 设置设备背景 |
| `stopBackground` | StreamDock | `Plugin.sendStopBackground` | `Plugin.sendStopBackground` | `Plugin::sendStopBackground` | — | 停止设备背景 |
| `registrationScreenSaverEvent` | StreamDock | `Action.registrationScreenSaverEvent` | `Action.registrationScreenSaverEvent` | `Action::registrationScreenSaverEvent` | — | 注册屏保事件 |

## 注册与进阶能力（16）

| 注册与进阶能力 | 适用宿主 | Node.js | Web | C++ | PI | 说明 |
| --- | --- | --- | --- | --- | --- | --- |
| `registerPlugin` | StreamDock、Craft | `Plugin.startPlugin` | `Plugin.startPlugin` | `Plugin::run` | — | 注册后端，实际注册事件名由宿主启动参数决定 |
| `registerPropertyInspector` | StreamDock、Craft | — | — | — | `Property.startProperty` | 注册配置页，事件名由宿主传入 |
| `piReady` | StreamDock、Craft | — | — | — | `Property.willAppear` | 首次 didReceiveSettings 触发的本地钩子 |
| `callPlugin` | StreamDock、Craft | — | — | `Action::onRpc` | `Property.callPlugin` | PI 调用后端，Node 和 Web 在 Action 上实现同名业务方法 |
| `asyncReply` | StreamDock、Craft | — | — | `Action::onRpcAsync` | — | C++ 通过一次性回调异步回复，Node 和 Web 可返回 Promise |
| `callPropertyInspector` | StreamDock、Craft | `Action.callPropertyInspector` | `Action.callPropertyInspector` | `Action::callPropertyInspector` | `Property.exposeRpc` | 后端调用 PI 显式公开的方法，两个方向复用 sendToPlugin 和 sendToPropertyInspector |
| `subwindows` | StreamDock | — | — | — | `Property.openSubWindows` | 打开 PI 子窗口 |
| `qtChannel` | Craft | — | — | — | `getCraftQtChannel` | 获取 Qt 通道，未就绪时可能返回空值 |
| `deviceModelDiscovery` | StreamDock | `Plugin.enableDeviceModelDiscovery` | `Plugin.enableDeviceModelDiscovery` | — | — | 可选的设备型号探查，在启动前开启 |
| `renderLoop` | StreamDock、Craft | — | — | `Action::startRendering` | — | 定时渲染，回调使用 FrameSink |
| `frameSink` | StreamDock、Craft | — | — | `Action::frameSink` | — | 跨线程提交画面，实例隐藏或重新激活时旧句柄失效 |
| `acquireRGBA` | Craft | — | — | `FrameSink::acquireRGBA` | — | 直接填充 SDK 分配的 RGBA8 缓冲区 |
| `wrapRGBA` | Craft | — | — | `FrameSink::wrapRGBA` | — | 关联预留协议头的外部 RGBA8 图像 |
| `acquireBlob` | Craft | — | — | `FrameSink::acquireBlob` | — | 直接写入编码数据并设置实际长度 |
| `wrapBlob` | Craft | — | — | `FrameSink::wrapBlob` | — | 关联外部编码数据并设置实际长度 |
| `submit` | Craft | — | — | `FrameSink::submit` | — | 移动帧所有权，返回成功表示已入队 |
