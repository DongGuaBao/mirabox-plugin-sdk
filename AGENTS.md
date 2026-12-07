# AGENTS.md

给 AI / 自动化代理的仓库入口。先读完本文件，再按任务去读对应文档。

## 这是什么

StreamDock / MiraBox Craft 插件开发仓库，一个仓库同时包含：

- `packages/sdk/`：SDK 源码，TypeScript，用 `tsdown` 构建到 `dist/`
- `templates/base/`：**唯一可运行模板**（Node 后端 + Web 后端 + PI + 构建脚本）
- `docs/`：开发文档（唯一知识源）
- `examples/`：聚焦片段，不能单独运行

不要新建“第二套模板”或复制 SDK；改 SDK 就改 `packages/sdk/src`。

## 常用命令

```sh
npm install          # 根目录执行；workspace 方式安装，并触发 SDK 构建
npm run build        # 构建 SDK
npm run check        # 类型检查 + 构建 + 全部测试（提交前跑这个）
npm run dev          # 用模板跑 StreamDock 开发
npm run dev:craft    # 用模板跑 Craft 开发
npm run build:template
npm run package:sdk      # 打 SDK tgz
npm run package:template # 生成带 vendor SDK 的独立模板（dist/template/base）
```

要求 Node **≥ 22.18**（tsdown 的要求）。宿主插件运行时用的是宿主自带的
`node20.exe`，与这里的构建 Node 不是一回事。

## 读文档的顺序

| 任务 | 先读 |
| --- | --- |
| 新建插件 | `docs/development-process.md` |
| 写 Action / Plugin | `docs/sdk-api.md`、`docs/events.md` |
| 写 PI | `docs/property-inspector.md`、`docs/rpc-and-subwindows.md` |
| Craft 相关 | `docs/craft-support.md`、`docs/qt-webchannel.md` |
| 交付前 | `docs/checklist.md` |

需要可运行参考时看 `templates/base/src/`，不要凭空猜 API。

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

## 测试与宿主

- `npm run check` 覆盖 SDK 单元/协议测试。
- `docs/virtual-host.md` 说明如何用虚拟宿主做端到端验证。
- 真实插件测试优先用虚拟宿主，不要求连硬件。

## 发布

1. 改 `packages/sdk/package.json` 的 `version`；
2. 更新 `CHANGELOG.md`；
3. `npm run check`；
4. `npm run package:sdk` → `gh release create v<ver> ...`；
5. 发布后 `npm run package:template`，用于同步模板/技能。

## 常见坑

- **Node 版本被劫持**：如果 `npm run build` 报 tsdown 加载配置失败或
  `Promise.withResolvers is not a function`，先确认 `node -v`（应 ≥ 22.18），
  再检查 PATH 里有没有旧 node（例如 `%USERPROFILE%\node_modules\.bin\node`）。
- **从 git 安装 SDK** 会触发 `prepare` 构建；只是用 SDK 的话优先装 Release 的 tgz。
- 模板里的 `mirabox-plugin-sdk` 在仓库内指向 `packages/sdk`；**不要**手工改回 vendor tgz，
  发布时由 `npm run package:template` 生成。
