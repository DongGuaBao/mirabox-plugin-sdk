# 宿主协议速查

本页按消息方向列出 StreamDock 和 MiraBox Craft 的公开协议。字段路径从事件根对象开始，表中用 `payload` 标明嵌套层次。使用 SDK 时让它完成注册、封包和事件分发。按语言查方法签名与别名时读当前 SDK 的 `docs/protocol-matrix.md`。

## 注册与路由

| 环节 | StreamDock | Craft |
| --- | --- | --- |
| Web 后端和 PI 的宿主入口 | `connectElgatoStreamDeckSocket` | `connectMiraBoxSDSocket` |
| Web 后端参数顺序 | 端口、注册 UUID、注册事件名、info | 同左 |
| PI 参数 | 第五个参数为 actionInfo | 同左 |
| Node.js 和原生进程 | `-port`、`-pluginUUID`、`-registerEvent`、`-info` | 同左 |

连接本地 WebSocket 后，以宿主传入的注册事件名和本连接 UUID 发送 `{event, uuid}`。后端和 PI 分别注册。解析 `info` 后可查 `application`、`plugin` 和 `devices`。PI 的 `actionInfo` 描述被编辑的动作，含 `action`、`context` 和 `payload.settings`。

- `event` 是消息名，大小写敏感。`action` 是清单中完整的 `Actions[].UUID`，SDK 注册类时才取末段。
- 实例事件的 `context` 标识一次放置。同一动作可放置多次，回复、任务、图像都按实例路由。注册 UUID、实例 context、顶层 `device` 各有用途，不可互换。
- `device` 是宿主提供的设备标识，原样保留。设备名、型号、清单整数和键位坐标都无法替代它。全局事件和 PI 消息可能没有 `device`、`action` 或 `payload`。

## 两端共用的事件

| 消息与方向 | 字段与时机 |
| --- | --- |
| `willAppear` 宿主 → 后端 | `action`、`context`、`device`、`payload.settings`。另读下文各宿主的显示字段 |
| `willDisappear` 宿主 → 后端 | 按 context 结束本轮显示，停止提交帧。StreamDock 翻页也会触发，Craft 在此释放实例资源 |
| `didReceiveSettings` 宿主 → 后端或 PI | `payload.settings` 是当前配置。PI 初次打开也会收到，SDK 据此触发 PI 本地 `willAppear` |
| `didReceiveGlobalSettings` 宿主 → 后端或 PI | 从 `payload.settings` 取插件级数据。主动读取时回复请求方，Craft 写入时通知另一端 |
| `sendToPlugin` PI → 后端 | 按 context 分发自定义 `payload`。Craft 示例可省略 `action` |
| `sendToPropertyInspector` 后端 → PI | 用原实例的 `action`、`context` 回复，自定义数据在 `payload`。异步调用见[双向 RPC](../core/rpc.md) |

## 两端共用的发送命令

| 命令 | 参数与约束 |
| --- | --- |
| `setSettings` | 实例设置对象直接放进 `payload`，接收时才从 `payload.settings` 读。保留未知字段，避免收到通知后无条件写回 |
| `setGlobalSettings`、`getGlobalSettings` | 写入时 `payload` 直接放全局对象，读取时无需传设置。StreamDock 用调用方的注册 UUID 作 `context`，Craft 两条命令均省略 `context` |
| `setImage` | 实例 `context` 加 `payload.image`，常用 PNG、JPEG 或 SVG data URL。Craft 的 `payload.target` 固定为 0。二进制格式见下文 |
| `openUrl` | `payload.url` 为要打开的地址 |

## Craft 设备与画面

后端收到的 `willAppear` 可以同时包含三种身份和两套尺寸。以下示意基于 Craft 文档中的 D92，型号按字符串处理。

```json
{
  "event": "willAppear",
  "action": "com.example.monitor.chart",
  "context": "widget-1",
  "device": "screen-1",
  "payload": {
    "deviceType": "D92",
    "deviceWidth": 1920,
    "deviceHeight": 462,
    "settings": { "ActionGeometry": { "width": 680, "height": 460 } }
  }
}
```

`deviceType` 属于这次显示的设备信息。`didReceiveSettings` 可能只有 `payload.settings`，表示 PI 改了配置或用户缩放了组件。按[Craft 尺寸规则](craft.md)恢复组件，保留有效的屏幕信息。不要等待按键、旋钮、卡片触摸、标题、PI 显隐、设备热插拔、应用启停、唤醒或独立删除事件。实例设置依赖推送，文字和状态由组件自己绘制。

### 二进制图像

每帧是一条 WebSocket 二进制消息。开头 4 字节是无符号大端整数 N，后接 N 字节 UTF-8 JSON 头，剩余为图像数据。N 只计算头的字节数。两种头都必须带原实例 `context`。

| SDK 调用 | 头部 event 和 payload | 数据区 |
| --- | --- | --- |
| `setImageBlob` | `event: "setImage"`，`payload.type` 与实际 MIME 一致 | 完整 PNG、WebP 等已编码图片字节 |
| `setImageRGBA` | `event: "setImageRGBA"`，`payload` 含 `target: 0`、正整数 `width`、`height` | 逐行紧密排列的 RGBA8，恰好 `width × height × 4` 字节，不带行填充或预留尾部 |

### 屏幕灯光告警

`lightControl` 作用于整屏，省略 `context`。只在状态变化时发。多个实例共用时先汇总告警，最后一个持有者退出时发送 `payload.active: false`。

| payload 字段 | 含义 |
| --- | --- |
| `active` | 必填布尔值，开启或关闭 |
| `effectStyle`、`alarmColor` | `glow`、`corners`、`scan`、`ripple`、`stripes` 之一，颜色用 `#RRGGBB` 或 `#AARRGGBB` |
| `effectRect` | `null` 为全屏，局部区域传 `{x,y,width,height}` |
| `effectOpacity`、`tintOpacity`、`diffusion`、`minimumIntensity` | 整体透明度、填充透明度、扩散、最低强度，范围均为 0 到 1 |
| `glowWidth`、`borderWidth`、`cornerRadius` | 非负宽度或半径 |
| `pulseEnabled`、`pulseDuration` | 是否呼吸，单程渐变毫秒数至少为 1，完整周期约为两倍 |

## StreamDock 输入与系统事件

SDKVersion 3 的 `payload.width` 和 `payload.height` 描述当前实例可绘制的像素区域。显示、隐藏、设置、按键和标题事件均可能携带，触摸按实际区域换算。缺失时见[StreamDock 尺寸回退](streamdock.md)。

| 事件 | 字段与处理 |
| --- | --- |
| `willAppear`、`didReceiveSettings` | 读取 `payload.settings` 和可用的 `coordinates.{column,row}`、`state`、`isInMultiAction`。SDK 根据显示时的控制器和坐标归一化 `actionType` |
| `keyDown`、`keyUp` | 按下和松开，坐标为键位。多状态动作按实际 `payload.state` 处理。`Information` 只显示 |
| `dialDown`、`dialUp`、`dialRotate` | 旋钮按下、松开、旋转。旋转时 `payload.ticks` 正为顺时针、负为逆时针，`pressed` 表示是否按住。旋钮事件不带绘制尺寸 |
| `touchTap` | Mira75 Card 读取 `payload.tapPos: [x,y]`、`hold`。坐标相对该区域左上角，`resources` 等附加字段按可选处理 |
| `touchEvent` | 其他触摸 Card 按 `payload.touchId` 跟踪 `phase` 的 down、move、up、cancel。`position` 和 `startPosition` 相对区域左上角，`delta` 相对上一事件 |
| `deleteAction` | 用户主动删除，按实例清理，不能假定附带完整设置。隐藏和删除区别见[生命周期](../core/lifecycle.md) |
| `titleParametersDidChange` | `payload.title` 和 `payload.titleParameters`，包括 `showTitle`、`titleAlignment`、`titleColor` 与字体参数 |
| `deviceDidConnect`、`deviceDidDisconnect` | 连接时顶层 `device` 和 `deviceInfo.{name,type,size}`，断开时用顶层 `device` 清理。设备行列数与图像像素分开处理 |
| `applicationDidLaunch`、`applicationDidTerminate`、`systemDidWakeUp` | 前两者按清单 `ApplicationsToMonitor` 监听，读取 `payload.application`。唤醒后恢复必要资源 |
| `propertyInspectorDidAppear`、`propertyInspectorDidDisappear` | 后端收到 PI 显隐通知。窗口切换时避免将迟到的回复发给新实例 |

## StreamDock 发送命令与场景

- `getSettings` 请求当前设置，等 `didReceiveSettings`。`logMessage` 将 `payload.message` 发到宿主调试窗口。
- `setImage` 和 `setTitle` 的 `payload.target` 为 0 同步硬件和软件、1 仅硬件、2 仅软件。`payload.state` 从 0 开始，省略表示所有状态。`setState` 切换状态，`showAlert` 和 `showOk` 给出短时反馈。
- `triggerKey` 要求设备支持超级热键。`payload.keyList` 按顺序给出 `{key,downUp}`，key 用 Windows 虚拟键值，1 按下、0 抬起。
- `switchToProfile` 要求 Stream Dock 3.10.206 及以上。后端以注册 UUID 为 `context`，顶层 `device` 原样回传。用清单 `Profiles[].Name` 完整相对名称作为 `payload.profile`，省略或传空字符串恢复原场景。`payload.page` 从 1 开始，省略、非正值或超出页数时取目标场景默认页。

`Profiles[].DeviceType` 是场景导入所用的整数，和 Craft 的字符串 `payload.deviceType` 分属不同协议。以下按 StreamDock 清单的 `DeviceOriginType` 列出，新增型号以目标宿主的清单文档为准。

| 值 | 类型 | 值 | 类型 |
| --- | --- | --- | --- |
| 0 | Unknown，跳过导入 | 8 | SDN4PRO |
| 1 | SD293 | 9 | SDK1 |
| 2 | SD293S | 10 | SDXL |
| 3 | SD0108D | 11 | SDL3 |
| 4 | SDN3 | 12 | SDMini |
| 5 | SDN1 | 13 | SDX106 |
| 6 | SDN4 | 14 | SDMira75 |
| 7 | SDM18 | 15 | SDT1 |

## 参考范围

依据 StreamDock 插件文档 `zh-cn/guide/` 与 Craft 插件文档 `zh/guide/` 下的注册、接收事件、发送事件和清单章节。SDK 还登记了背景、屏保、锁屏等扩展，按当前版本的 `docs/protocol-matrix.md` 核对宿主和后端支持范围。
