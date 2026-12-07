# mirabox-plugin-dev

StreamDock / MiraBox Craft 插件开发的**单一仓库**：SDK 源码、可运行模板、协议文档和示例都在这里。

> 以前 SDK、模板、AI 技能分在三个仓库，文档和模板各存一份，经常对不上版本。
> 现在模板与文档直接跟着 SDK 代码走；AI 读一个仓库就能拿到全部上下文。

## 仓库结构

```
.
├─ src/                   SDK 源码（仓库根就是 SDK 包，发布到 GitHub Releases）
├─ test/                  SDK 测试
├─ template/              唯一模板：纯文件，复制后 npm install 即可
├─ skills/                git submodule，指向 mirabox-plugin-builder
├─ examples/              聚焦示例片段（复制到你的插件里用）
├─ docs/                  协议与开发文档（唯一知识源）
├─ AGENTS.md              AI / 自动化代理的入口说明
└─ CHANGELOG.md
```

## 快速开始

需要 **Node.js ≥ 22.18**（tsdown 的要求；宿主运行时仍然是自带的 `node20.exe`）。

```sh
git clone --recursive https://github.com/DongGuaBao/mirabox-plugin-sdk
cd mirabox-plugin-sdk
npm install              # 安装 SDK 依赖，并自动构建 dist/
npm run build            # 只构建 SDK
npm run check            # 构建 + 类型检查 + 全部测试
```

跑模板（模板是独立目录，需要单独装依赖）：

```sh
npm run install:template   # 首次
npm run dev                # 模板 dev（StreamDock）
npm run dev:craft          # 模板 dev（Craft）
npm run build:template     # 产出模板插件
```

把模板复制成新插件：

```sh
cp -r template ../com.example.myplugin.sdPlugin
cd ../com.example.myplugin.sdPlugin
npm install
```

模板的 `package.json` 直接依赖 SDK 的 Release tgz（固定版本），所以复制出去就能用；
发新版 SDK 时同步改一下 `template/package.json` 里的版本号即可。

## 安装 SDK

已发布的版本（不需要构建）：

```sh
npm install https://github.com/DongGuaBao/mirabox-plugin-sdk/releases/download/v2.3.0/mirabox-plugin-sdk-2.3.0.tgz
```

也可以直接从仓库装（会执行 `prepare` 构建，要求 Node ≥ 22.18）：

```sh
npm install https://github.com/DongGuaBao/mirabox-plugin-sdk
```

导入入口：

| 入口 | 用途 |
| --- | --- |
| `mirabox-plugin-sdk/node` | Node 后端 `Plugin` / `Action` |
| `mirabox-plugin-sdk/web` | Web 后端 |
| `mirabox-plugin-sdk/property` | PI `Property` |
| `mirabox-plugin-sdk/ui` | PI 的 `Mi*` Vue 组件 |
| `mirabox-plugin-sdk/types` | 宿主协议类型 |

## 文档

从 [docs/README.md](docs/README.md) 开始。新手按顺序读：

1. [开发流程](docs/development-process.md)
2. [SDK API](docs/sdk-api.md)
3. [PI 表单与 settings](docs/property-inspector.md)
4. [宿主协议差异](docs/host-protocol.md)

## 发布

```sh
# 1. 改根目录 package.json 的版本
# 2. 更新 CHANGELOG.md
# 3. 把 template/package.json 里的 SDK Release 版本号改成新版本
npm run check
npm run package:sdk                      # 生成仓库根下的 mirabox-plugin-sdk-<ver>.tgz
gh release create v<ver> <tgz> --title "..."
```

## 相关仓库

- [mirabox-plugin-builder](https://github.com/DongGuaBao/mirabox-plugin-builder)：AI 技能仓库，
  以 submodule 形式挂在 `skills/mirabox-plugin-builder`；其模板与 `docs/` 在发布时从本仓库同步
- [mirabox-plugin-templates](https://github.com/DongGuaBao/mirabox-plugin-templates)：已删除，
  内容已并入本仓库的 `template/`
