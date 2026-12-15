# MiraBox Plugin SDK

用于开发 StreamDock 与 MiraBox Craft 插件的 SDK。同一份模板可选 Node.js、Web 或 C++ 后端，共用 Vue 属性检查器（PI）和双向 RPC。

## 环境要求

| 用途 | Node.js |
| --- | --- |
| 使用 SDK 构建插件 | 20.19+ 或 22.12+ |
| 从源码安装、构建 SDK | 22.18+ |

宿主运行时（StreamDock / MiraBox Craft）由宿主应用自带，无需单独安装。

Windows PowerShell 下如果构建输出中文乱码，先执行 `chcp 65001` 切到 UTF-8。

## 安装

通过 GitHub 安装。团队项目可以在仓库名后追加 `#<tag>` 或 `#<commit>` 固定版本，并提交锁文件。直接从 Git 安装会执行 SDK 的 `prepare`，请使用支持源码构建的 Node.js 版本。

```sh
npm install github:DongGuaBao/mirabox-plugin-sdk
```

## 创建插件

```sh
mkdir my-plugin.sdPlugin
cd my-plugin.sdPlugin
npm init -y
npm install github:DongGuaBao/mirabox-plugin-sdk
npx --no-install mirabox-plugin-sdk copy-template .
npm install
npm run build
```

- 插件目录名：StreamDock 使用 `.sdPlugin`，MiraBox Craft 使用 `.mPanelPlugin`。
- `copy-template .` 将模板合并到当前目录，保留 `package.json` 中的包名和已安装的 SDK 版本，不会覆盖 `node_modules`。
- `npm run build` 构建 StreamDock 版本；`npm run build:craft` 构建 Craft 版本。

`npm run build` 默认会把插件复制到宿主插件目录。只想输出到指定目录（CI、沙箱）时：

```powershell
$env:MIRABOX_PLUGIN_OUTPUT_DIR = 'D:\tmp\plugin-out'
npm run build
```

构建脚本优先读取当前平台的 `CodePathWin` 或 `CodePathMac`，否则读取 `CodePath`。更换入口后继续使用相同的构建命令即可。

| 入口示例 | 自动选择 |
| --- | --- |
| `plugin/index.js` | Node.js，编译 TypeScript 后用 ncc 打包 |
| `index.html` | Web，自动注册 `src/web/backend/` 下的 Action |
| `plugin/plugin.exe` | C++，在 macOS 上输出无扩展名的 `plugin/plugin` |

完整插件包保存在 `build/packages/`，同时安装到目标目录。构建不会改写源码中的 manifest。

### 检查已有项目

```sh
npx --no-install mirabox-plugin-sdk inspect .
npm run inspect -- --craft --platform darwin
```

命令会输出 JSON，包含实际安装的 SDK 版本、目标后端、入口路径、Action 注册名和警告。它只读取项目数据，保留原有源码。宿主未显式指定时，目录后缀只作为提示，无法推断时返回 `null`。未安装依赖也可以使用[独立 Skill](https://github.com/DongGuaBao/mirabox-plugin-builder)的检测脚本。

更多内容见[开发指南](docs/guides/README.md)、[协议与接口矩阵](docs/protocol-matrix.md)和[专项示例](examples/README.md)。

### C++ 后端（Windows x64 和 macOS Universal）

在本机安装 CMake 3.20+ 和对应平台的工具链，确保终端能运行 `cmake`。Windows 10+ 使用 Visual Studio 的“使用 C++ 的桌面开发”工作负载及 Windows SDK。macOS 11+ 使用 Xcode 命令行工具，构建 arm64 和 x86_64 双架构程序。各平台在本机分别构建。

| 目标宿主 | 插件项目中运行 | SDK 仓库根目录运行 |
| --- | --- | --- |
| StreamDock | `npm run build:cpp` | `npm run build:template:cpp` |
| MiraBox Craft | `npm run build:cpp:craft` | `npm run build:template:cpp:craft` |

在 `src/cpp/main.cpp` 中编写 Action。构建会同时打包 PI，并在输出的 manifest 中将 `CodePath` 设为 Windows 的 `plugin/plugin.exe` 或 macOS 的 `plugin/plugin`。构建工具需要 Node.js，宿主直接启动原生程序。上表命令可以临时强制选择 C++。

自有渲染器可以通过 [FrameSink 直接写帧](docs/guides/backends/cpp.md#cpp-frames)，也可以用 `wrapRGBA` 或 `wrapBlob` [接入已有内存池](docs/guides/backends/cpp.md#接入已有内存池)，省去一次像素或编码数据复制。后端可通过 [双向 RPC](docs/guides/core/rpc.md#reverse-rpc) 调用 PI 显式注册的方法。

模板默认显示纯色。在 PI 打开「启用功能」即可看到 30 FPS 动画，关闭后恢复静态画面。后台渲染使用 `startRendering` 或复制 `frameSink()` 得到的句柄，避免在工作线程访问 Action。

在 SDK 仓库根目录运行 `npm run test:cpp` 可编译示例并测试两种宿主的消息交互、并发队列、帧率和关闭行为，无需安装到宿主目录。PowerShell 中先设 `$env:MIRABOX_TEST_STALL = '1'` 可额外验证长时间停读时的发送超时。

不使用 `copy-template`、手动复制 `node_modules/mirabox-plugin-sdk/template` 时：

1. 把 `gitignore` 改名为 `.gitignore`；
2. 把 `package.json` 的 `name` 改成插件目录名；
3. 按 [开发流程](docs/development-process.md) 同步 manifest UUID、注册名、PI 文件名和语言 key。

## 导入入口

包只提供子路径入口。`import "mirabox-plugin-sdk"` 会抛出 `ERR_PACKAGE_PATH_NOT_EXPORTED`（4.0.0 起根入口已移除），请按用途选择：

| 入口 | 用途 |
| --- | --- |
| `mirabox-plugin-sdk/node` | Node.js 后端 `Plugin` / `Action` |
| `mirabox-plugin-sdk/web` | Web 后端 |
| `mirabox-plugin-sdk/property` | 属性检查器 `Property` |
| `mirabox-plugin-sdk/ui` | 属性检查器的 `Mi*` Vue 组件 |
| `mirabox-plugin-sdk/text-metrics` | 文字宽度测量（使用前需 `await initFontWidths()`） |
| `mirabox-plugin-sdk/types` | 宿主协议类型 |

```ts
import { Action, Plugin } from "mirabox-plugin-sdk/node";
import { Property } from "mirabox-plugin-sdk/property";
```

## 包内容

| 目录 | 内容 |
| --- | --- |
| `dist/` | 编译后的 SDK |
| `src/cpp/` | C++17 运行时源码、CMake 库目标和 nlohmann/json |
| `template/` | 插件模板（Node、Web、C++ 后端、属性检查器、构建脚本） |
| `docs/` | 开发文档 |
| `protocol/` | 事件、命令与能力清单 |
| `examples/` | 专项示例和使用说明 |
| `bin/` | `mirabox-plugin-sdk` 命令行工具 |

## 文档

- [开发流程](docs/development-process.md)
- [SDK API](docs/sdk-api.md)
- [属性检查器与 settings](docs/guides/features/property-inspector.md)
- [宿主协议对照](docs/host-protocol.md)
- [完整文档索引](docs/README.md)

## 维护与验证

源码仓库使用 `git submodule update --init --recursive` 获取 Skill，然后运行 `npm ci`。

| 命令 | 用途 |
| --- | --- |
| `npm run sync-docs` | 同步 Skill 指南和项目检测脚本 |
| `npm run check:skills` | 检查文档一致性、引用和独立检测脚本 |
| `npm run generate:protocol` | 从清单生成协议矩阵 |
| `npm run check:protocol` / `npm run check:api` | 检查协议清单、文档和实现绑定 |
| `npm run check:examples` | 编译并验证专项示例 |
| `npm run check:release` | 运行上述检查、SDK、CLI、C++ 和打包安装测试，原生部分需要 Windows 或 macOS |
| `npm run install:template` | 将当前源码构建的 SDK 安装到仓库内模板，保留对外 GitHub 依赖配置 |
| `npm run check:host` | Windows 本机用 CEF 与 Qt 检查三种后端，需先运行 `install:template`，默认宿主目录为 `../host`，可以设置 `MIRABOX_HOST_DIR` |

## 许可证

[MIT](LICENSE)

## 链接

- [源代码](https://github.com/DongGuaBao/mirabox-plugin-sdk)
- [问题反馈](https://github.com/DongGuaBao/mirabox-plugin-sdk/issues)
- [版本发布](https://github.com/DongGuaBao/mirabox-plugin-sdk/releases)
