# 创建插件与添加 Action

## 新建项目

先确认目标宿主、输入硬件、画面刷新方式、配置项和目标平台，再选[后端](../core/architecture.md)。修改已有项目时直接检查其实际入口，无需再次生成模板。

在空项目中默认从 npm 安装 SDK，使用该版本提供的模板。

```sh
mkdir com.example.myplugin.sdPlugin
cd com.example.myplugin.sdPlugin
npm init -y
npm install mirabox-plugin-sdk
npx --no-install mirabox-plugin-sdk copy-template .
npm install
```

npm 无法获取所需版本时，可将 SDK 安装命令替换为 `npm install github:DongGuaBao/mirabox-plugin-sdk#v4.1.1`。按需替换标签，GitHub 安装需要 Git 和支持 SDK 源码构建的 Node.js 版本。保留锁文件以便复现构建。Craft 项目目录使用 `.mPanelPlugin` 后缀。

`copy-template .` 保留已安装的 SDK 依赖、已有包名与 `node_modules`，把模板的 `gitignore` 还原为 `.gitignore`。遇到已有源码时先检查差异，避免覆盖项目文件。模板唯一源为 SDK 的 `template/`。

## 命名与扩展

1. 按[清单规则](../core/manifest.md)填写插件名称、分类、作者、描述、URL、Action 名称、UUID、默认配置与图标。选择 `CodePath`，检查当前平台是否还有优先级更高的入口。
2. 每个 Action 在所选后端注册一次，名称与 UUID 最后一段对应。[Node](../backends/node.md) 改 `src/node/index.ts`，[Web](../backends/web.md) 改 `src/web/backend/<name>.ts`，[C++](../backends/cpp.md) 改 `src/cpp/main.cpp`。
3. 有表单时添加 `src/web/front/<name>.vue`，使用[PI](../features/property-inspector.md)的现有路由。业务共享类型放在 `src/share/`，改名后同步更新相关导入。
4. 更新 `language/*.json` 中的完整 Action UUID 和文案，按[本地化流程](../features/localization.md)检查缺项。清理已确认无引用的演示组件和资源。
5. 重复以上步骤增加多个 Action，确保注册名不冲突。运行[构建](build.md)，检查注册和语言警告，按[清单](checklist.md)验收。
