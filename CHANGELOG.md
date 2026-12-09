# 更新记录

## 4.0.0 — 2026-12-08

### 破坏性变更

- 移除根入口：`import "mirabox-plugin-sdk"` 不再导出内容，也不再提供 `main` / `module` / `types`。请使用 `/node`、`/web`、`/property`、`/ui`、`/text-metrics`、`/types` 子路径。

### 新增

- Action 支持 `deleteAction` 生命周期（**仅 StreamDock**）：用户永久删除时触发，并在回调后移除实例；`willDisappear` 只表示不再渲染，实例与计时状态继续（倒计时/计时器可在重新出现后继续）。Craft 不会发送 `deleteAction`，删除 action 也没有事件，需用 `willDisappear` 兜底清理。
- `setSettings()` / `saveSettings()` 会同步更新本地 `this.settings`，连续事件可直接读回最新值。
- 模板新增 `npm run typecheck`（`vue-tsc` 检查 PI/Web，`tsc` 检查 Node），构建前自动执行。
- 模板补充 `src/web/env.d.ts`，纯 `tsc` 不再报 `Cannot find module './front.vue'`。
- 模板 `package.json` 增加 `engines`：Node `^20.19.0 || >=22.12.0`。
- 纯 Web 后端支持：删除 `src/node/index.ts` 后 typecheck 自动跳过 Node；构建不生成空的 `plugin/`。

### 修复

- PI 组件文件名与 Action UUID 最后一段不一致时，不再白屏：显示错误面板，并在控制台打印期望文件、action 名和可用组件。
- `copy-template --help` / `--version` 正常退出 0；帮助文本说明“只有 `package.json` / `node_modules` 时不需要 `--force`”。
- `copy-template --force` 只覆盖同名文件，不再删除目标目录内的其它内容。
- 文档补充 `MIRABOX_PLUGIN_OUTPUT_DIR`（沙箱构建输出）与 PI 文件名规则。
- Web 后端文件未在 `src/web/main.ts` 导入时构建警告；纯 Web 构建会清理目标目录残留的 `plugin/`。

## 3.0.0 — 2026-12-07

### 破坏性变更

- `mirabox-plugin-sdk/text-metrics`：字体宽度表改为压缩数据，使用前必须初始化：

  ```ts
  import { initFontWidths, measureSvgText } from "mirabox-plugin-sdk/text-metrics";
  await initFontWidths();
  measureSvgText("text", { fontSize: 16 });
  ```

  `measureSvgText` 与 `supportedSvgFonts` 在初始化前调用会抛错。`initFontWidths()` 可并发调用，重复调用无副作用。

### 新增

- 安装包内提供插件模板 `template/` 与开发文档 `docs/`。
- 新增命令行工具 `mirabox-plugin-sdk copy-template <目录>`：将模板复制或合并到插件项目。
- 支持通过 `mirabox-plugin-sdk/package.json` 读取包信息。
- `text-metrics` 新增 `initFontWidths()`；字体数据压缩后包体积减小。

### 变更

- 模板与文档随 SDK 版本一同发布，避免模板与 SDK 版本不一致。

### 说明

- 构建 SDK 源码需要 Node.js 22.18+；使用已发布的 SDK 构建插件只需 Node.js 20.19+ 或 22.12+。

## 2.3.0 — 2026-12-05

### 新增

- 属性检查器（PI）新增手动保存模式：
  - `pi.setSettingsSaveMode("manual")` 后，`pi.settings` 的变更不再自动发送 `setSettings`；
  - 提交时调用 `pi.saveSettings(settings?)`，不传参数则保存当前 `pi.settings`。
  - 默认仍是 `"auto"`，现有插件行为不变。
- `mirabox-plugin-sdk/property` 导出 `SettingsSaveMode = "auto" | "manual"`。

### 修复

- PI 在 `registerPropertyInspector` 发出之前产生的 settings 变更不再丢失：
  同一 context 只保留最后一份快照，连接建立后自动补发。
- 同一 PI 重新 `connect()` 时：
  - 旧连接上未完成的 `callPlugin()` / `getPluginProxy()` Promise 立即以
    `PI connection replaced` 拒绝，不再悬挂；
  - 旧 socket 主动关闭，迟到消息不会串到新连接。
- 切换 context 时重置注册状态和 `didReceiveSettings` 标记，避免把上一个实例的
  设置写到新实例。

### 测试

- `host-protocol` 新增用例：自动/手动模式下注册前快照只保留最后一份、重连时
  旧 RPC 被拒绝、手动模式的保存时机。
- `public-api.mts` 覆盖 `setSettingsSaveMode` / `saveSettings` 的类型。
