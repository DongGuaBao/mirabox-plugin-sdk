# 插件开发流程

开发流程已按任务拆分。项目入口、宿主和 SDK 版本可用 `npx --no-install mirabox-plugin-sdk inspect .` 查看。

1. [创建项目与添加 Action](guides/workflows/create.md)
2. [选择宿主和后端](guides/core/architecture.md)
3. [配置 manifest](manifest.md) · [处理生命周期](guides/core/lifecycle.md)
4. [构建与安装](guides/workflows/build.md)
5. [虚拟宿主验证](guides/workflows/virtual-host.md) · [交付检查](guides/workflows/checklist.md)

<a id="cpp-backend"></a>

## C++ 后端

[工具链、Action 和异步调用](guides/backends/cpp.md#cpp-backend)

<a id="cpp-frames"></a>

## Craft 直接写帧

[直接填充和提交帧](guides/backends/cpp.md#cpp-frames)

## 接入已有内存池

[外部内存约束和回收](guides/backends/cpp.md#接入已有内存池) · [可编译示例](../examples/cpp/external-buffer.hpp)
