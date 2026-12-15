<a id="cpp-backend"></a>

# C++ 后端

在已安装 SDK 的 `src/cpp/mirabox.hpp` 核对当前版本的接口与回调签名，帧类型见 `src/cpp/frame_buffer.hpp`。从 `template/src/cpp/` 查看最小完整工程。宿主事件回调使用 `const mirabox::Json&` 和 `override`。不要将事件中的引用传给延迟任务。使用 `isCraft()` 和 `actionType` 分别判断宿主和控件。

## 构建与注册

适合需要接入原生 API、音频采集、已有渲染器或编码器的插件。使用 CMake 3.20+ 和本机工具链，将 `CodePath` 设为 `plugin/plugin.exe` 后使用普通构建命令即可。保留 `npm run build:cpp` 和 `npm run build:cpp:craft` 作为强制 C++ 的快捷命令。`-native` 仅用于 Node 的 `.node` 扩展。

| 构建系统 | 工具链 | 输出入口 | WebSocket |
| --- | --- | --- | --- |
| Windows 10+ x64 | Visual Studio 的“使用 C++ 的桌面开发”工作负载、Windows SDK | `plugin/plugin.exe` | WinHTTP |
| macOS 11+ | Xcode 命令行工具，arm64 和 x86_64 | `plugin/plugin` | Foundation NSURLSession |

两个平台分别安装和打包。源 manifest 保持不变，构建脚本根据当前系统更新输出的 `CodePath` 和 `OS` 并移除 `Nodejs`。`MIRABOX_PLUGIN_OUTPUT_DIR` 可指定输出目录。macOS 模板保留执行权限，发布时确认依赖库也支持两个架构，按分发方式自行处理签名与公证。SDK 使用 C++17 并附带 nlohmann/json，接口以 `node_modules/mirabox-plugin-sdk/src/cpp/mirabox.hpp` 为准。

```cpp
class Counter final : public mirabox::Action {
    int count = 0;
    void keyDown(const mirabox::Json&) override {
        setTitle(std::to_string(++count));
    }
};

// 在模板已有的程序入口中替换 ColorAction 的注册行。
plugin.regActionClass<Counter>("action1");
```

- 每个 `context` 对应一个实例。`willAppear` 和 `didReceiveSettings` 执行前，SDK 会更新 `settings`。StreamDock 的 `willDisappear` 保留实例，`deleteAction` 释放实例。Craft 在 `willDisappear` 释放实例。
- 按键、旋钮、触摸和 PI 等事件有同名回调。`Action::onEvent` 接收其余事件和无 context 的广播。`Plugin::onEvent` 可观察全部原始消息。用 `setSettings` 保存实例设置，用 `plugin().globalSettings` 和 `plugin().setGlobalSettings(...)` 读写全局设置。
- `setTitle`、`setImage`、`setSvg`、`setState`、`showAlert` 和 `showOk` 自动带上当前 context。Craft 还支持 `setImageBlob` 和 `setImageRGBA`，后者需要紧密排列的 RGBA8 像素。单帧含头部上限为 16 MiB。
- PI 可继续使用 `sendToPlugin` 和 `getPluginProxy`。后端在 `onRpc` 中显式处理允许调用的方法，示例提供 `getColor`。其他协议命令可用 `Action::send(event, payload)` 或 `Plugin::send(message)`。
- `Action::getSettings` 请求设置，`saveSettings` 保存当前 `settings`。设备连接和断开事件会先更新 `plugin().devices`。应用启停、系统唤醒、锁屏、屏保等事件使用 `mirabox.hpp` 中的同名钩子。
- StreamDock 的日志、场景和背景命令可用 `Plugin::logMessage`、`switchToProfile`、`setBackground` 和 `sendStopBackground`。Craft 的 `Plugin::lightControl` 需要布尔字段 `active`。设备型号探查和文字测量尚未移植。

- StreamDock 超级热键使用 `Action::triggerKey(keyList)`。每项包含整数 `key` 和取值为 0 或 1 的 `downUp`。宿主支持范围以当前 SDK 的 `docs/protocol-matrix.md` 为准。

## 双向 RPC

C++ 使用回调等待结果。以下代码把 PI 的 `readInspectorColor` 请求转发到 PI 上的 `readColor`，完整例子见模板 `src/cpp/main.cpp`。普通方法继续使用 `onRpc`。

```cpp
void onRpcAsync(const std::string& method, const mirabox::Json& args,
                mirabox::RpcCallback reply) override {
    if (method == "readInspectorColor") {
        callPropertyInspector("readColor", mirabox::Json::array(),
                              std::move(reply), std::chrono::seconds(2));
        return;
    }
    Action::onRpcAsync(method, args, std::move(reply));
}
```

- `callPropertyInspector` 在宿主线程发起，默认等待 10 秒。C++ 的 `RpcResult` 通过 `value` 或 `error` 返回。发送参数无效、队列已满等同步错误会抛异常。每个 Action 最多有 1024 个在途请求。
- 异步处理来自 PI 的请求时，可以按值保存 `reply`，稍后在工作线程调用 `reply(mirabox::RpcResult::success(value))` 或 `reply(mirabox::RpcResult::failure(message))`。先复制业务参数，避免捕获临时引用或 Action 指针。只接受一次回复，不要在事件线程同步等待。

匹配规则与异常场景见[双向 RPC](../core/rpc.md#reverse-rpc)。当前 SDK 的 `examples/cpp/` 提供 `async-rpc.hpp`、`rgba-stream.hpp` 与 `external-buffer.hpp`，可对照实际线程退出和帧回收路径。

## C++ 连续渲染

模板默认绘制静态颜色。打开 PI 的「启用功能」开关后，`src/cpp/main.cpp` 使用 `startRendering(30, ...)` 绘制移动标记。关闭开关会停止工作线程，恢复静态画面。动态显示使用下面两种方式之一。

1. **SDK 定时绘制。** 在 `willAppear` 或 `didReceiveSettings` 中调用 `startRendering(fps, callback)`，帧率范围为 1–240。每个启动渲染的 Action 拥有一个工作线程。帧序号从 0 开始，回调耗时超过周期时跳过错过的时刻。再次调用会先停止前一个循环。`stopRendering()` 会等待当前回调返回，回调不得阻塞等待宿主或直接操作 Action。
2. **插件已有采集线程。** 在宿主事件线程取 `auto output = frameSink();`，按值传给工作线程。使用 `output.setSvg`、`setImage` 或 Craft 的 `setImageRGBA`、`setImageBlob` 提交画面。使用复制接口时，方法返回即可复用源数组。插件负责停止和回收自建线程。

<a id="cpp-frames"></a>

## Craft 直接写帧

`acquireRGBA` 返回可移动的独占缓冲区。像素区起始地址按 64 字节对齐，RGBA8 行跨度为 `width * 4`。这块内存未经初始化，必须写满。下面的例子可以直接替换为自己的渲染器。若使用 GPU 异步写入，完成同步后再提交。

```cpp
void willAppear(const mirabox::Json&) override {
    if (!isCraft()) return;
    startRendering(30, [] (const mirabox::FrameSink& output, std::uint64_t index) {
        auto frame = output.acquireRGBA(64, 64);
        if (!frame) return;
        auto* pixels = frame.data();
        for (std::size_t i = 0; i < frame.size(); i += 4) {
            pixels[i] = static_cast<unsigned char>(index % 256);
            pixels[i + 1] = 100;
            pixels[i + 2] = 200;
            pixels[i + 3] = 255;
        }
        if (!output.submit(std::move(frame))) return;
    });
}
```

编码器可用 `auto frame = output.acquireBlob(maxBytes, "image/webp");` 申请上限。检查 `frame` 后写入 `frame.data()`，最大长度为 `frame.capacity()`，调用 `frame.resize(actualBytes)` 指定实际写入数量，成功后提交。未设长度、长度为零、超过容量或跨实例提交都会失败。`submit(std::move(frame))` 不论成功或失败都会接管缓冲区，此后不得访问原地址。

直接写帧时，SDK 在有效数据之前预留协议头，直接移动所有权到队列和发送线程。已持有 `Bytes` 的代码仍可用 `setImageRGBA` 或 `setImageBlob`，调用时复制一次有效数据，返回后源数组即可复用。系统 WebSocket、网络栈和 GPU 回读可能另有复制。每个有效句柄的池最多保留两块空闲内存，合计最多 16 MiB。队列按申请容量和协议头计费，正在填写和正在传输的帧另计。应用应限制同时持有的帧数。

## 接入已有内存池

采集器或编码器能在帧前留出可写空间时，可以让 `wrapRGBA` 或 `wrapBlob` 直接使用原始内存。`FrameStorage` 的三个字段依次是拥有这段内存的 `shared_ptr<unsigned char[]>`、整块内存字节数和有效数据起点相对块首的字节偏移。

```cpp
// 采集器已从 block + offset 开始写入紧密排列的 512 × 512 RGBA8。
bool sendCaptured(const mirabox::FrameSink& output, mirabox::FrameStorage block) {
    auto frame = output.wrapRGBA(512, 512, block);
    return frame && output.submit(std::move(frame));
}

bool sendEncoded(const mirabox::FrameSink& output, mirabox::FrameStorage block, std::size_t written) {
    auto frame = output.wrapBlob("image/png", block);
    return frame.resize(written) && output.submit(std::move(frame));
}
```

- 例如为 512 × 512 RGBA8 分配 `512 + 512 * 512 * 4` 字节，设置 `offset = 512`。头部实际需要 4 字节加 UTF-8 JSON 字节数，随 context、尺寸和 MIME 变化。偏移不足、数据区不足、整块超过 16 MiB 或句柄失效时返回空帧。失败不会改写像素。调用方负责对齐，行尾不能有填充。
- SDK 只写紧邻数据的协议头。队列按整块容量计费，发送时只发协议头和有效数据。Blob 必须先 `resize(written)`。外部块不进入 SDK 内存池。
- 每个在途帧独占一块内存。建议用 `std::shared_ptr<unsigned char[]>(base, returnToPool)` 管理所有权，提交后释放采集端的引用。直到最后一个引用释放才可复用，`submit` 返回成功仅表示入队。自定义回收函数可能在生产、发送或清理线程执行，必须线程安全、不可抛异常，内存池需存活至回收完成。

## 线程与生命周期

宿主事件、设置和 RPC 在同一线程分发。渲染回调只接收 `FrameSink` 与帧序号。按值捕获配置，避免捕获 `this` 或共享未同步的可变对象。`willDisappear`、`deleteAction`、重复 `willAppear` 和断线都会撤销旧句柄并停止 SDK 创建的循环。即便后续复用同一 context，旧句柄也无法继续提交。单独调用 `stopRendering` 只停止定时绘制。

`FrameSink` 返回 `true` 表示画面进入发送队列，宿主实际显示可能更晚。句柄已失效或队列无法接收时返回 `false`，不应立即循环重试。错误的 RGBA 长度或非 Craft 二进制图像会抛出 `std::invalid_argument`。未捕获的绘制异常会结束该循环并输出调试信息。

插件共用一个发送线程。队列最多容纳 16 MiB 或 1024 条待发消息，另有一条可能正在传输。同一 context 只在上一条普通命令之后合并图片。队列满时优先为命令腾出旧图片占用的空间，仍放不下的命令抛出异常。通过 `plugin().sendStats()` 读取 `queuedBytes`、`queuedMessages`、`replaced`（合并）、`evicted`（为命令腾出空间）和 `rejected`（队列拒收）。单次异步写入等待 10 秒未完成时插件断开并返回错误，空闲等待宿主事件没有此限制。
