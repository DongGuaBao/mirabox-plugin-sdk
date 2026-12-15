# Web 后端

Web 后端在宿主浏览器进程环境中运行。优先用 Canvas、浏览器 API 和宿主明确支持的能力，避免引用 Node 的文件、进程或原生模块。通过[宿主文件接口](../features/file-access.md)读取允许访问的本地资源。

1. 共享模板的 `CodePath` 通常为 `index.html`。Vite 打包 PI，同时注入 `src/web/backend.ts`。后者同步导入 `src/web/backend/` 直属的 TS 和 JS 文件，并在注册完成后调用 `Plugin.startPlugin()`。不要在 PI 的 `main.ts` 中再次启动后端。旧项目先看实际入口和 Vite 配置，避免直接删除原有导入。
2. 按[TypeScript 共用约定](typescript.md)实现 Action。PI 与后端可以共用同一个 HTML，运行实例的生命周期和状态仍独立。需要 StreamDock 型号探查时，依赖宿主定制 CEF 相对读取 `../../config/StreamDockConfig.ini` 的能力，读取失败时继续运行。
3. `Plugin.startPlugin()` 装配启动逻辑，宿主随后调用连接函数，例如 `connectElgatoStreamDeckSocket` 或 `connectMiraBoxSDSocket`。仅在浏览器打开 HTML 不能验证后端注册。用[虚拟宿主](../workflows/virtual-host.md)单独检查注册、首帧和 PI。

构建时无需删除 `src/node` 或 `src/cpp`。完整 Web 包应包含入口 HTML、PI 与资源，输出 manifest 不应包含 `Nodejs`。
