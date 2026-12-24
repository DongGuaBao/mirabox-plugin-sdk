# Craft 副屏

使用 `SecondaryScreen` 绘制完整画面。通过 `willAppear` 初始化，通过 `didReceiveSettings` 响应配置与缩放。无需依赖实体按键、旋钮或 `touchTap`。隐藏时按[生命周期](../core/lifecycle.md)释放资源。屏幕灯光告警使用 Craft 的 `lightControl`，核对当前版本的 `active` 布尔参数。

## 型号、整屏与组件

在后端 Action 的 `willAppear` 读取原始事件。下面是 Craft Wiki 的 D92 示例中与布局有关的字段。

| 路径 | 示例值 | 用途 |
| --- | --- | --- |
| `device` | 设备标识字符串 | 区分同型号的不同设备 |
| `context` | 组件实例标识字符串 | 隔离同一块屏幕上的多个组件 |
| `payload.deviceType` | `"D92"` | 型号字符串，可用于选择布局预设。保留原值，未知型号走通用布局 |
| `payload.deviceWidth`、`payload.deviceHeight` | `1920`、`462` | 整块屏幕的像素宽高，用于适配屏幕比例或全屏布局 |
| `payload.settings.ActionGeometry.width`、`height` | `680`、`460` | 当前组件的像素宽高，用于恢复画布和分配帧缓冲 |

上述组件首帧按 **680 × 460** 绘制。直接输出 1920 × 462 会改变组件大小。Wiki 只给出了型号示例，没有定义完整枚举，不能根据分辨率反推型号。

- Node.js / Web 的 `StreamDockEvents.WillAppear` 已提供三个可选字段。直接读 `data.payload.deviceType`、`data.payload.deviceWidth` 和 `data.payload.deviceHeight`。StreamDock 的 `this.deviceModel` 探查仅用于 StreamDock。
- C++ 的 `willAppear(const mirabox::Json& message)` 收到完整事件。从 `message.at("payload")` 取对象，检查字段类型后复制需要的值，避免在回调结束后持有 JSON 引用。
- 每次 `willAppear` 按 context 和当前 device 刷新设备信息。字段缺失时允许型号未知，整屏尺寸仅在宽高均为正数时使用。`didReceiveSettings` 可能只带 settings，更新组件时保留本次显示的设备信息。
- PI 的本地 `willAppear` 来自首次设置通知，不保证有设备字段。PI 需要型号时通过[实例消息或 RPC](../core/rpc.md)向后端查询。不要把设备信息写入持久设置，避免换屏后沿用旧值。

注册、事件方向、图像帧与灯光参数见[宿主协议速查](protocol.md)。

## ActionGeometry

每个 Action 的源 manifest 都要有首次添加到画布时的默认尺寸，例如：

```json
{
  "Settings": {
    "ActionGeometry": { "width": 680, "height": 460 }
  }
}
```

`ActionGeometry` 由宿主维护并持久化。显示时读取上次宽高，缺失时用当前 Action 的默认值。用户在画布缩放后，以 `didReceiveSettings` 中的新值重绘。每个 context 独立保存尺寸和缓存。

## PI 发起改尺寸

1. PI 把请求值放在本地草稿里，校验宽高。不要将表单直接绑定到 `ActionGeometry`，也不要通过 `setSettings` 修改它。
2. 用 `sendToPlugin` 把目标宽高发给原 Action。消息字段与当前项目的处理函数匹配。
3. 后端按目标尺寸生成并输出完整图像。只改样式或声明宽高不会改变实际像素。
4. Craft 根据输出的实际尺寸回填，PI 和后端等待 `didReceiveSettings` 确认。避免收到相同尺寸后再次发送调整请求。

PI 中坐标和原生文件选择可用 `MiCoordinate` 或 `MiPathPicker`。手写桥接逻辑时按[QtWebChannel](../features/qt-webchannel.md)惰性初始化。更多配置放在同一 PI 内。
