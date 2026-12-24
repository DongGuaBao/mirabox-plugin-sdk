# mirabox-plugin-sdk 宿主协议对照

StreamDock 插件文档（wiki-e7gidk72）的中文原文位于 `zh-cn/guide/`，Craft 插件文档（wiki-0mpkl15e）位于 `zh/guide/`。两库均对照了 `registration.md`、`events-received.md`、`events-sent.md` 和 `manifest.md`。跨语言的消息结构、字段取值和二进制帧见[宿主协议速查](guides/hosts/protocol.md)。下表使用 Node 和 Web 接口说明。

| 能力 | StreamDock | Craft |
| --- | --- | --- |
| Web 注册入口 | `connectElgatoStreamDeckSocket` | `connectMiraBoxSDSocket`。后端 4 个参数，PI 另有 actionInfo |
| 设备型号 | 可选开启 SDK 型号探查，在 `willAppear` 读取 `data.deviceModel` | 后端 `willAppear` 的 `data.payload.deviceType` 为型号字符串，`deviceWidth`、`deviceHeight` 为整屏尺寸 |
| 实例尺寸 | manifest 使用 SDKVersion 3 时，读取当次事件的 `payload.width/height`。老宿主可能省略；Card 收到有效尺寸时按它重绘 | 使用 `payload.settings.ActionGeometry`，在 `didReceiveSettings` 处理尺寸变化 |
| 触摸与旋钮 | Mira75 Card 使用 `touchTap`，其他触摸 Card 使用 `touchEvent` 的 down、move、up、cancel；旋钮上报的 Encoder 和 Knob 均映射成 `actionType === "Knob"` | 组件使用 SecondaryScreen，交互由宿主处理 |
| 图像 | `action.setImage(image, { target, state })` 和 `setTitle` 支持按显示目标、状态输出 | `action.setImage(image)` 或 `await action.setImageBlob(encodedImage, mime)`。后者接收 Blob 或已经编码的 Uint8Array/Node Buffer，字节可以是 WebP、PNG 等；连续异步编码时按帧顺序 await |
| 宿主命令 | `plugin.getSettings()`、`pi.getSettings()` 的结果通过 didReceiveSettings 返回。后端和 PI 均可调用 logMessage。切换场景用 `plugin.switchToProfile(device, profile?, page?)`，第 1 页传 1；超级热键用 `action.triggerKey(keyList)` | 全屏提示使用 `plugin.lightControl({ active: true, ... })`，告警结束时传 `{ active: false }`。全局设置命令按 Craft 协议省略 context |
| PI 回复 | Action 使用自己的 action UUID 和 context，插件级单参数方法发送给当前选中的 PI | 从 Action 回复。Craft 没有 PI 显隐事件，实例路由可直接工作 |

## Craft 发送原始像素

`action.setImageRGBA(imageData, width, height)` 接收逐行排列的 RGBA8 像素。Canvas 可直接传 `getImageData(...).data`；Node 后端可传 `Uint8Array` 或 `Buffer`。`plugin.setImageRGBA(context, imageData, width, height)` 显式指定实例。宽高为正整数，视图长度必须等于 `width × height × 4`。每次调用会复制当前视图，调用后可以立即复用输入数组。图片沿用 SDK 的有界发送队列。

## PI 调用示例

```ts
interface Backend {
    readValue(id: number): string;
}
const pi = Property.getReactiveInstance();
const backend = pi.getPluginProxy<Backend>(3000);
const value = await backend.readValue(1);
```

`callPlugin()` 的默认超时为 10 秒。`getPluginProxy()` 兼容已有的无限等待行为，交互按钮可传毫秒数限定等待时间。方法不存在或连接关闭时 Promise 会拒绝，调用方可在 `catch` 中提示用户重试。

## PI 设置保存模式

默认自动保存：`pi.settings` 的深层变更会立即以 `setSettings` 发给宿主。使用外部 store（Pinia/Vuex 等）或需要先校验再提交时，切换到手动模式：

```ts
const pi = Property.getReactiveInstance();
pi.setSettingsSaveMode("manual");

// 提交时
pi.saveSettings();          // 保存当前 pi.settings
pi.saveSettings({ color }); // 或显式传入一份快照
```

注册完成前产生的保存请求不会丢失：同一 context 只保留最后一份快照，`registerPropertyInspector` 发出后自动补发。重新 `connect()` 会拒绝旧连接上未完成的 `callPlugin()` Promise（`PI connection replaced`），迟到的消息也不会串到新连接。
