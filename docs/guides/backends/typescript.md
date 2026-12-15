# Node.js 与 Web 共享的 TypeScript 约定

从 SDK 包的 `package.json` 查当前入口的类型声明，完整参考见 `docs/sdk-api.md`、`docs/events.md`。分别使用 `mirabox-plugin-sdk/node` 或 `mirabox-plugin-sdk/web`，PI 使用 `mirabox-plugin-sdk/property`。

## 声明与注册

- 每类 Action 用 `plugin.regActionClass("action1", ColorAction)` 注册，名称对应 UUID 最后一段。启动前完成注册。实例行为用公开钩子 `willAppear`、`didReceiveSettings`、`keyUp` 等，参数用 `StreamDockEvents.*`。不要覆盖 `_` 前缀的内部方法。
- 自定义设置类型放在 `src/share/<action>.ts`。Action 类声明 `declare settings: XxxSettings`，PI 用 `Property.getReactiveInstance<XxxSettings>()`。宿主字段复用 `ActionSettings`。避免在共享模块引入仅 Node 可用的依赖。
- 实例方法自动使用当前 context，如 `this.setImage(image)`。用 Plugin 的方法时核对签名，如 `plugin.setImage(context, image)`。多实例下使用原 Action 的方法回复 PI。业务设置通过 `this.saveSettings()` 或 `plugin.setSettings(context, this.settings)` 保存。
- 用 `plugin.isCraft` / `plugin.isStreamDock` 判断宿主，用 `this.actionType` 判断控件。确需 StreamDock 硬件型号时，在启动前调用 `Plugin.enableDeviceModelDiscovery()`，在 `willAppear` 读取 `this.deviceModel` 或 `data.deviceModel`，处理值为 `undefined` 的情况。

## 双向 RPC

可对照当前 SDK 的 `examples/node/disk.ts` 和 `examples/property-inspector/disk.ts` 验证双向调用和注销，浏览器画布示例见 `examples/web/canvas.ts`。

将供 PI 查询的方法定义为当前 Action 的公开方法，返回 JSON 值或 Promise。异常会让 PI 的调用失败。反向调用先等 PI 注册并就绪，再通过 `await this.callPropertyInspector("readColor")` 或 `this.getPropertyInspectorProxy<{ readColor(): string }>(2000).readColor()` 获取结果。超时单位为毫秒。见[消息约定](../core/rpc.md)与[PI 示例](../features/property-inspector.md)。

调用外部服务或定时刷新时捕获异步错误，适当向用户反馈失败。生命周期见[实例清理](../core/lifecycle.md)。
