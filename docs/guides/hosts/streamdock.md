# StreamDock 控件与输入

使用 SDK 在 `willAppear` 前归一化的 Action 类型。不要读取或缓存 `payload.controller` 重新分类，也不要根据尺寸推断控件或宿主。

| SDK 类型 | 处理方式 |
| --- | --- |
| `Keypad` | 按业务选择按下或抬起事件，避免同一次按键触发两次业务操作 |
| `Knob` | 旋转、按下和抬起事件不带宽高，使用显示时缓存的尺寸 |
| `touchBar` | Control Bar 显示或设置变化时按实际宽高重绘整图 |
| `Card` | manifest 声明 `Card`。Mira75 处理 `touchTap`，其他触摸卡片处理 `touchEvent` 的 down、move、up、cancel，不依赖实体按键事件 |

## 识别设备

用事件顶层的 `device` 关联注册信息 `info.devices[].id`。启动时先读取设备列表，再用 `deviceDidConnect` 和 `deviceDidDisconnect` 更新。连接事件的 `deviceInfo` 在顶层，含 `name`、`type`、`size.columns` 和 `size.rows`。行列数表示键位布局，绘图仍以实例像素为准。

Node.js / Web 需要具体型号时，在启动前调用 `Plugin.enableDeviceModelDiscovery()`，在 Action 的 `willAppear` 读取 `this.deviceModel` 或 `data.deviceModel`。无法探查时允许 `undefined`。Craft 直接读 [`payload.deviceType`](craft.md)。场景清单的整数 `Profiles[].DeviceType` 另见[宿主协议速查](protocol.md)。

## 尺寸与重绘

- SDKVersion 3 优先使用事件中的 `payload.width`、`payload.height`，按实例缓存，在 `willAppear` 和 `didReceiveSettings` 处理变化。不同设备上的同一个 Action 可有不同尺寸。
- 仅在旧宿主未提供尺寸时使用回退值。普通 Keypad 和 Knob 为 144×144，确认 N4 系列后 Knob 为 176×112。Control Bar 为 `settings.touchbarWidth × 66`。Card 取 `settings.touchbarWidth × settings.touchbarHeight`，缺少有效值时等待通知。
- 卡片事件的 `tapPos`、`hold`、`resources` 按可选值处理。跟踪多触点时按 `touchId` 分离，收到 up 或 cancel 后清理。字段详见 SDK 的 `docs/events.md`。
