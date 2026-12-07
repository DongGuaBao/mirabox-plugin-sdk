# 更新记录

## 未发布 — 仓库合并

### 变更

- SDK、插件模板、开发文档合并为**单一仓库**（npm workspaces）：
  - `packages/sdk/`：SDK 源码，发布产物不变；
  - `templates/base/`：唯一模板，仓库内通过 `file:../../packages/sdk` 直接使用 SDK 源码；
  - `docs/`：协议与开发文档，成为唯一知识源；
  - `examples/`：聚焦片段；`AGENTS.md`：AI/自动化代理入口。
- `mirabox-plugin-templates` 仓库归档，内容并入 `templates/base`。
- 新增 `npm run package:template`：从 `packages/sdk` 打 tgz、写入模板 `vendor/` 并改写依赖，
  输出到 `dist/template/base`；模板不再手工维护 SDK 发行包。
- `mirabox-plugin-builder` 的 `references/` 改为由本仓库 `docs/` 同步生成。

### 注意

- 构建 SDK / 模板需要 Node **≥ 22.18**（宿主插件运行时仍是自带的 `node20.exe`）。
- 本仓库根目录执行 `npm install`、`npm run check`；SDK 自己仍有独立的 `package.json`。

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
