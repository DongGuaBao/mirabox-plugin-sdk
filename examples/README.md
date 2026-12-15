# 插件专项示例

这些文件演示可移入现有插件的 Action 和 PI 方法。创建可安装的插件请使用 [统一模板](../template/)，保持 manifest 中 Action UUID 的最后一段与注册名一致。下面沿用模板的 `action1`。

在 **SDK 源码仓库根目录** 安装依赖并验证示例：

```sh
npm ci
npm run check:examples
```

验证会编译 TypeScript，读取本机用户目录所在卷的可用空间，模拟 Canvas 画布并检查双向 RPC。Windows 和 macOS 上还会用 CMake 编译 [C++ 示例程序](cpp/main.cpp)，连接本地 WebSocket 回环宿主，检查连续 RGBA 帧、异步 RPC、隐藏与断线清理。其他系统跳过 C++。运行检查不会安装插件，真实画面与硬件行为需在目标宿主验证。

## Node 与 PI 双向 RPC

将 [disk.ts](node/disk.ts) 复制到 `src/node/disk.ts`。`CodePath` 使用 `plugin/index.js`，将 `src/node/index.ts` 示例注册逻辑替换为：

```ts
import { Plugin } from "mirabox-plugin-sdk/node";
import { DiskAction } from "./disk.js";

Plugin.getInstance().regActionClass("action1", DiskAction);
Plugin.startPlugin();
```

Node 端使用 `statfs` 读取用户目录所在卷。运行时需要支持 `node:fs/promises` 的 `statfs`，例如 Node 20。PI 可选择显示单位，不能指定文件路径。

将 [PI 辅助函数](property-inspector/disk.ts) 放入 `src/web/disk.ts`，在 `src/web/front/action1.vue` 中使用：

```vue
<script setup lang="ts">
import { onUnmounted, ref } from "vue";
import { Property } from "mirabox-plugin-sdk/property";
import { connectDiskInspector } from "../disk.js";

const reading = ref("");
const disk = connectDiskInspector(() => "GiB");
onUnmounted(disk.dispose);
Property.getReactiveInstance().willAppear = async () => {
    try {
        reading.value = await disk.refresh();
    } catch (error) {
        reading.value = String(error);
    }
};
</script>

<template><p>{{ reading }}</p></template>
```

PI 调用 `freeSpace`，Node 同时读取卷信息并反向调用 `readUnit`。更换单位后再次调用 `disk.refresh()` 即可。卸载时撤销 PI 注册，避免旧页面继续响应。

## Web 与 Craft 画布

用 [canvas.ts](web/canvas.ts) 替换 `src/web/backend/action1.ts`，并在该文件末尾添加：

```ts
Plugin.getInstance().regActionClass("action1", CanvasAction);
```

将 `CodePath` 设为 `index.html`，给该 Action 的 `Settings` 设置 `percent: 25` 和 `ActionGeometry: { width: 128, height: 64 }`。运行 `npm run build:craft`。Web 入口自动加载此文件，进度条随设置变化重绘。示例使用 Canvas 读取像素，适用于低频更新。

## C++ 直接写帧与线程管理

将需要的头文件复制到 `src/cpp/` 并在 `main.cpp` 引入。保留模板平台入口，把原来的注册语句替换成 `plugin.regActionClass<RgbaStream>("action1");` 或表中其他类。使用 `CodePath: "plugin/plugin.exe"` 在对应系统构建。

| 文件与类 | 适用场景 | 要点 |
| --- | --- | --- |
| [rgba-stream.hpp](cpp/rgba-stream.hpp) · `RgbaStream` | Craft 30 FPS 扫描线 | `startRendering` 管理循环，直接写满 `acquireRGBA` 返回的像素区。拒帧时等待下一次回调。 |
| [external-buffer.hpp](cpp/external-buffer.hpp) · `ExternalCapture` | Craft 已有采集线程 | 将 `capture` 换成自己的采集器。三块内存分别保留 512 字节可写头部，按紧密 RGBA8 填写。`wrapRGBA` 只写包头，最后一个引用释放后才能复用。实际头部随 context 变化。 |
| [async-rpc.hpp](cpp/async-rpc.hpp) · `InspectorRelay` | StreamDock / Craft | PI 用 `exposeRpc("readColor", ...)` 注册读取颜色后调用 `callPlugin("readInspectorColor")`，后端将回复回调传给反向请求。 |

自建采集线程在重复出现、隐藏、删除和析构时停止。若接入的采集 API 会阻塞，需要在 `join()` 前通知它取消当前采集。即便工作线程已停止，发送线程仍可能持有最后一帧。示例让回收函数持有内存池，避免访问已销毁的 Action。
