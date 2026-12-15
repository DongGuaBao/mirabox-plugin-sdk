# Node.js 后端

模板入口在 `src/node/index.ts`。先按[TypeScript 共用约定](typescript.md)注册 Action，再调用 `Plugin.startPlugin()`。本地文件、进程和原生依赖留在 Node 端，PI 通过消息或 RPC 调用。宿主内置 Node 不会自动提供项目依赖。

## 打包与原生依赖

- 使用 SDK 模板时固定沿用 TypeScript → ncc。保留现有 Vite 前端流程，不新增其他 Node 后端打包器。特殊依赖和安装资源通过原 `script/build.cjs` 扩展。
- 先用 ncc 构建并从实际安装目录验证运行。只有确认 ncc 无法正确处理的特定依赖才设为 external，记录复现原因，随包复制其运行入口、动态加载的库和所需资源。
- `-native` 用于 Node 的 `.node` 扩展。检查 `src/native` 下各模块的 `build/Release`、目标平台与宿主 Node ABI。不要因存在 DLL 或动态加载直接外置所有依赖。`-cpp` 选择独立的 C++ 后端。

## 旧版 Craft 兼容

当前内置 Node 模板声明 `"Nodejs": { "Version": "20" }`。只在目标版本确实缺少内置运行时时设计外置启动器。

1. 确定目标旧 Craft 版本接受的 `CodePath` 和启动器形式。
2. 随包提供经许可分发的 Node runtime，或使用明确且可验证的安装路径；不能假定用户
   机器 PATH 中存在 Node。
3. 启动器将 Craft 原始 argv 不丢失地转发给 `plugin/index.js`，并设置正确 cwd。
4. 构建产物、安装目录和卸载范围包含外置 runtime，并在干净机器真实验证。

旧项目的 `.exe` 可能是 Node 启动器。检查原脚本和实际运行方式，避免直接迁移为 C++。模板开发启动器使用本机 Node，无法据此证明用户机器具备所需运行时。
