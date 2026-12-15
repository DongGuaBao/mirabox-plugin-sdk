# MiraBox 插件开发文档

从[创建项目](guides/workflows/create.md)开始。已有项目可执行 `npx --no-install mirabox-plugin-sdk inspect .`，确认本机 SDK 版本、宿主和后端，再查对应的实现。

## SDK 参考

| 需要确认的内容 | 参考 |
| --- | --- |
| 宿主事件、命令、能力与各后端的对应关系 | [协议与 API 矩阵](protocol-matrix.md) |
| manifest 字段与控件 | [manifest](manifest.md) |
| 事件 payload 和二进制格式 | [事件](events.md) · [宿主协议](host-protocol.md) |
| TypeScript 接口 | [API 参考](sdk-api.md) |
| C++ 接口与帧所有权 | [公开头文件](../src/cpp/mirabox.hpp) · [FrameBuffer](../src/cpp/frame_buffer.hpp) · [使用指南](guides/backends/cpp.md) |
| PI 通信、兼容性和运行时 | [RPC 用法](rpc-and-subwindows.md) · [Craft 兼容细节](craft-support.md) |
| 可靠性 | [发送队列与背压](send-buffer.md) · [日志与磁盘保护](log-safety.md) |

## 任务指南

- [全部指南](guides/README.md)按通用规则、宿主、后端、功能和工作流程分类。
- [创建插件](guides/workflows/create.md) · [构建安装](guides/workflows/build.md) · [排障](guides/workflows/debugging.md) · [虚拟宿主](guides/workflows/virtual-host.md) · [交付检查](guides/workflows/checklist.md)
- [Node.js](guides/backends/node.md) · [Web](guides/backends/web.md) · [C++](guides/backends/cpp.md) · [PI](guides/features/property-inspector.md)
- [统一模板](../template/)提供完整插件工程。[专项示例](../examples/README.md)演示双向 RPC、Canvas、外部内存和连续出图。

## 维护约定

SDK 维护接口、协议、模板和示例。`protocol/*.json` 是矩阵的清单来源，`npm run generate:protocol` 生成矩阵。`npm run check:api` 检查清单与实现中的绑定，实际行为由回环测试和宿主联调确认。

`guides/` 的内容来自独立 Skill 仓库的 `references/`。在含子模块的 SDK 仓库中运行 `npm run sync-docs`，同时把项目检测脚本从模板同步到 Skill。修改协议文件或 API 参考时直接编辑 SDK 源文件。
