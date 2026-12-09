# MiraBox Plugin SDK

用于开发 StreamDock 与 MiraBox Craft 插件的 SDK。提供 Node.js 后端、Web 后端、属性检查器（Property Inspector）运行时、宿主协议类型，以及可直接使用的插件模板。

## 环境要求

| 用途 | Node.js |
| --- | --- |
| 使用 SDK 构建插件 | 20.19+ 或 22.12+ |
| 从源码安装、构建 SDK | 22.18+ |

宿主运行时（StreamDock / MiraBox Craft）由宿主应用自带，无需单独安装。

Windows PowerShell 下如果构建输出中文乱码，先执行 `chcp 65001` 切到 UTF-8。

## 安装

```sh
npm install mirabox-plugin-sdk
```

也可以直接从 GitHub 安装：

```sh
npm install github:DongGuaBao/mirabox-plugin-sdk
```

## 创建插件

```sh
mkdir my-plugin.sdPlugin
cd my-plugin.sdPlugin
npm init -y
npm install mirabox-plugin-sdk
npx mirabox-plugin-sdk copy-template .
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

完整开发流程见 [开发流程](docs/development-process.md)。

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
| `template/` | 插件模板（Node 后端、Web 后端、属性检查器、构建脚本） |
| `docs/` | 开发文档 |
| `bin/` | `mirabox-plugin-sdk` 命令行工具 |

## 文档

- [开发流程](docs/development-process.md)
- [SDK API](docs/sdk-api.md)
- [属性检查器与 settings](docs/property-inspector.md)
- [宿主协议对照](docs/host-protocol.md)
- [完整文档索引](docs/README.md)

## 许可证

[MIT](LICENSE)

## 链接

- [源代码](https://github.com/DongGuaBao/mirabox-plugin-sdk)
- [问题反馈](https://github.com/DongGuaBao/mirabox-plugin-sdk/issues)
- [版本发布](https://github.com/DongGuaBao/mirabox-plugin-sdk/releases)
