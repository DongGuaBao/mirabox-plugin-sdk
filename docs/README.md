# 文档索引

本目录是 SDK 与插件开发的**唯一知识源**。`mirabox-plugin-builder` 技能里的
`references/` 由这里生成，不再单独维护。

## 先看哪里

| 场景 | 文档 |
| --- | --- |
| 第一次写插件、命名、构建、安装 | [development-process.md](development-process.md) |
| 后端 API、Action 类型、控件尺寸 | [sdk-api.md](sdk-api.md) |
| manifest 与 Controller 配置 | [manifest.md](manifest.md) |
| 生命周期与输入事件 | [events.md](events.md) |
| PI 表单、响应式 settings、保存模式 | [property-inspector.md](property-inspector.md) |
| 多语言 | [localization.md](localization.md) |
| 后端 ↔ PI RPC、PI 子窗口 | [rpc-and-subwindows.md](rpc-and-subwindows.md) |
| Craft 能力差异、尺寸、Node 兼容 | [craft-support.md](craft-support.md) |
| Craft 坐标与原生文件选择 | [qt-webchannel.md](qt-webchannel.md) |
| SVG 引用磁盘文件 | [host-file-access.md](host-file-access.md) |
| 用虚拟宿主验证 | [virtual-host.md](virtual-host.md) |
| 交付前检查 | [checklist.md](checklist.md) |

## 协议对照

| 文档 | 内容 |
| --- | --- |
| [host-protocol.md](host-protocol.md) | StreamDock / Craft 宿主协议差异 |
| [send-buffer.md](send-buffer.md) | 有界发送队列与背压 |
| [log-safety.md](log-safety.md) | 日志安全与磁盘保护 |

## 可运行示例

完整、可构建、可装进宿主的示例只有一个：**[`templates/base`](../templates/base)**。
文档里提到的“模板”都指它。仓库根目录的 `examples/` 放的是聚焦片段，不能单独运行。

## 维护约定

- 改 SDK 行为时同步改这里对应的文档；
- 文档里的路径以仓库根目录为基准（如 `templates/base/src/node/index.ts`）；
- `mirabox-plugin-builder` 里的 `references/` 以本目录为准，发布时同步。
