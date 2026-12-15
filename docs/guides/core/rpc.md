# 后端与 PI 的通信

<a id="reverse-rpc"></a>

## 双向 RPC

| 用途 | 方式 |
| --- | --- |
| 发送单向通知，例如请求重绘 | `sendToPlugin` 或 `sendToPropertyInspector` |
| 获取结果，例如查询当前颜色 | PI 调用当前 Action 的 RPC 方法 |
| 后端主动查询 PI | PI 先显式注册允许调用的方法，在卸载时注销。后端只在 PI 就绪后调用 |
| 保存配置 | 使用[设置](settings.md)接口 |

## 调用约定

- 参数和返回值使用 JSON 可序列化数据，约定方法名、参数顺序、单位和错误含义。二进制图像走专用发送路径。
- 按原 `context` 和调用 ID 回复。让 SDK 消费协议消息，普通消息处理器只处理业务通知。
- 为交互设置有限超时，处理未知方法、异常、PI 关闭、Action 失效和连接中断。超时结束等待，已执行的操作可能仍然生效。重试前判断操作是否可以重复。
- 避免同步阻塞事件分发线程。异步处理只回复一次，忽略过期和重复回复。

## 对照实现

在 SDK 的 `template/` 下对照 `src/web/front/action1.vue` 中的 `getColor` 调用和 `readColor` 注册。后端实现见 [Node/Web](../backends/typescript.md) 和 [C++](../backends/cpp.md)。表单端调用见 [PI](../features/property-inspector.md)。

验收至少覆盖正向成功、反向成功、超时、未知方法、关闭后重开 PI，以及同类 Action 的并发调用。
