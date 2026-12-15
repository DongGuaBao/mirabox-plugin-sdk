# 构建与安装

适用于 SDK 内置模板。已有项目先核对实际 `package.json` 与 `script/target.cjs`。模板需要 Node `^20.19.0 || >=22.12.0`，从 GitHub 安装 SDK 时还要满足 SDK 自身构建版本要求。

## 后端选择

构建时优先读取当前系统的 `CodePathWin` 或 `CodePathMac`，未配置时使用 `CodePath`。使用 `npm run build` 构建 StreamDock，使用 `npm run build:craft` 构建 Craft。后缀不区分大小写。

| manifest 入口示例 | 后端 | 构建内容 |
| --- | --- | --- |
| `plugin/index.js` | Node.js | PI、TypeScript 和 ncc |
| `index.html` | Web | Vite 将 PI 和 Web Action 合并到单个 HTML |
| `plugin/plugin.exe` | C++ | PI、CMake Release 可执行文件和许可文件 |
| `plugin/plugin` | C++ | macOS 无扩展名入口，Windows 模板自动补 `.exe` |

`npm run typecheck` 检查 PI 和所选的 TypeScript 后端。`npm run dev` 在 Node 模式下安装开发启动器，在 Web 和 C++ 模式下重新构建安装。C++ 修改后需要重新启动插件。

Web 模式自动加载 `src/web/backend.ts`，同步注册 `src/web/backend/` 下的 Action，保留 `src/web/main.ts` 的 PI 启动逻辑。切换后端无需删除其他源码。输出 manifest 在 Web 和 C++ 模式下移除 `Nodejs`，源文件保持不变。

临时覆盖可运行 `npm run build -- -node`、`npm run build -- -web` 或 `npm run build -- -cpp`。不支持的入口会报错。入口必须是插件内的相对路径。

## 产物与安装

- `npm run build` 生成 `.sdPlugin`，`npm run build:craft` 生成 `.mPanelPlugin`。`dev` 和 `dev:craft` 同样区分宿主。两种后缀的源码目录可以交叉构建，构建时先用目录名，缺少宿主后缀时从首个 Action UUID 前缀推导。
- 完整插件包在 `build/packages/<插件目录>`。每次构建会执行类型检查和入口验证。安装时会清理与上次保留包一致的过期文件，额外运行数据不属于包内容。
- Windows 默认安装在 `%APPDATA%/HotSpot/<宿主名>/plugins/`，macOS 在 `~/Library/Application Support/HotSpot/<宿主名>/plugins/`。宿主名为 `StreamDock` 或 `MiraBox Craft`。
- 仅验证构建或运行 CI 时，为命令指定空的 `MIRABOX_PLUGIN_OUTPUT_DIR` 目录路径，避免写入真实宿主插件目录。例如 PowerShell 中使用 `$env:MIRABOX_PLUGIN_OUTPUT_DIR = "$PWD/build/sandbox"`，然后在同一进程运行构建。
- 构建 C++ 时分别使用 Windows 和 macOS 本机工具链，详见[原生后端](../backends/cpp.md)。开发机的 Node 版本与宿主运行时应分别确认。

## 扩展构建

模板项目优先保留 `script/build.cjs`、`script/target.cjs` 与 npm 入口。资源、原生依赖分发和归档扩展可由原脚本调用。保留 Vite 前端和 [Node 的 ncc 流程](../backends/node.md)。如需替换入口，对照实际项目逐项验证：

- `Version` 中 `auto` 的日期展开与时区。
- 清单默认选择、显式后端覆盖、Node 原生扩展及可用组合，含不存在的源码目录和不支持的组合。
- 宿主参数别名、互斥处理、入口和后缀转换、类型检查、语言与静态资源处理。
- 包目录、安装目录、环境变量覆盖、切换后端的旧文件清理和构建失败的退出状态。

交付前核对[检查清单](checklist.md)。
