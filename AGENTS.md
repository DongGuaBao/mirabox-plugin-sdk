# AGENTS.md

给 AI / 自动化代理的仓库入口。先读完本文件，再按任务去读对应文档。

> 本文件只服务于**开发这个 SDK 仓库**的代理，不会随 npm 包发布。
> 使用这个 SDK 写插件的人 / agent 请看 `README.md` 和 `docs/`。

## 这是什么

StreamDock / MiraBox Craft 插件开发仓库，一个仓库同时包含：

- 仓库根目录：SDK 源码（`src/`、`test/`），TypeScript，用 `tsdown` 构建到 `dist/`
- `template/`：**唯一可运行模板**（Node 后端 + Web 后端 + PI + 构建脚本），纯文件，不单独建仓库
- `skills/mirabox-plugin-builder/`：AI 技能，git submodule
- `docs/`：随 SDK 发布的开发文档（由 `skills/.../references` 同步）

不要新建“第二套模板”或复制 SDK；改 SDK 就改 `src/`。

## 常用命令

```sh
npm install              # 根目录；安装 SDK 依赖并触发构建
npm run build            # 构建 SDK
npm run check            # 类型检查 + 构建 + 全部测试（提交前跑这个）
npm run install:template # 模板是独立目录，首次要单独装依赖
npm run dev              # 用模板跑 StreamDock 开发
npm run dev:craft        # 用模板跑 Craft 开发
npm run build:template
npm run package:sdk      # 打 SDK tgz
npx mirabox-plugin-sdk copy-template .   # 在当前目录（npm init 之后）合并模板
```

要求 Node **≥ 22.18**（tsdown 的要求）。宿主插件运行时用的是宿主自带的
`node20.exe`，与这里的构建 Node 不是一回事。

## skills 子模块

`skills/mirabox-plugin-builder/` 是独立仓库，在这里直接开发技能：

```sh
cd skills/mirabox-plugin-builder
git switch main            # submodule 默认可能是 detached HEAD
# 编辑 SKILL.md / references / scripts
git add -A && git commit -m "..." && git push
cd ../..
git add skills/mirabox-plugin-builder   # 记录新的 submodule 指针
```

`references/` 是开发文档的**正式来源**：改文档在
`skills/mirabox-plugin-builder/references/` 里改，然后在仓库根执行
`npm run sync-docs`，把同名文件覆盖到 `docs/`（`-- --check` 只校验）。
不要反向修改 `docs/` 再同步回去。

模板的唯一源是 SDK 的 `template/`（`npx mirabox-plugin-sdk copy-template .`）。

## 读文档的顺序

| 任务 | 先读 |
| --- | --- |
| 新建插件 | `docs/development-process.md` |
| 写 Action / Plugin | `docs/sdk-api.md`、`docs/events.md` |
| 写 PI | `docs/property-inspector.md`、`docs/rpc-and-subwindows.md` |
| Craft 相关 | `docs/craft-support.md`、`docs/qt-webchannel.md` |
| 交付前 | `docs/checklist.md` |

需要可运行参考时看 `template/src/`，不要凭空猜 API。

从 npm / git 安装后，`node_modules/mirabox-plugin-sdk` 里会带上 `template/` 和 `docs/`，
在依赖目录里就能直接读到模板和文档。

## 硬性约定

1. 目录名：StreamDock `.sdPlugin`、Craft `.mPanelPlugin`；Action 注册名 = manifest UUID 最后一段。
2. `context` 标识实例；Action 方法自动用当前 context，Plugin 方法显式传。
3. 类型判断用 `this.actionType`（`Keypad` / `touchBar` / `Card` / `Knob`），不读 `payload.controller`。
4. 事件参数用 `StreamDockEvents.*`；只实现公开钩子，不覆盖 `_` 前缀方法。
5. 业务 settings 类型放 `src/share/`；PI 用 `Property.getReactiveInstance<T>()`。
6. PI 的初始化逻辑放 `property.willAppear`，不要放 `onMounted`（那时 settings 可能还没到）。
7. Craft 输出尺寸由插件输出的图片决定；读 `ActionGeometry` 恢复，不要直接改它。
8. 图片优先 SVG；引用磁盘文件用 `xlink:href` 绝对路径，不要转 base64。
9. **不要修改 `dist/`**：它是构建产物；改 `src/` 后跑构建。

## PI settings 保存

默认自动保存。用外部 store 或需要校验时：

```ts
pi.setSettingsSaveMode("manual");
pi.saveSettings();          // 提交时
```

注册前的保存请求会排队（同一 context 只留最后一份），注册后自动补发。

## 测试

- `npm run check` 覆盖 SDK 单元/协议测试、text-metrics 与 CLI。
- 模板 `npm run typecheck` 覆盖 PI/Web 与 Node 类型检查。
- 真实插件验证需要连接宿主设备。

## 发布

1. 改仓库根 `package.json` 的 `version`；
2. 更新 `CHANGELOG.md`；
3. 把 `template/package.json` 里的 SDK Release 版本号改成新版本；
4. `npm run check`；
5. `npm run package:sdk` → `gh release create v<ver> ...`；
6. 需要同步技能时，把 `template/` 同步到 `skills/mirabox-plugin-builder`（`scripts/sync-template.mjs`）。

## 常见坑

- **Node 版本被劫持**：如果 `npm run build` 报 tsdown 加载配置失败或
  `Promise.withResolvers is not a function`，先确认 `node -v`（应 ≥ 22.18），
  再检查 PATH 里有没有旧 node（例如 `%USERPROFILE%\node_modules\.bin\node`）。
- **从 git 安装 SDK** 会触发 `prepare` 构建；只是用 SDK 的话优先装 Release 的 tgz。
- 模板的 `mirabox-plugin-sdk` 固定指向某个 Release tgz（`template/package.json`），
  **不要**改成本地路径；发新版时只改版本号，复制出去的模板就不需要额外处理。
- `skills/` 是 git submodule：首次 clone 用 `git clone --recursive`，或
  `git submodule update --init --recursive`。
