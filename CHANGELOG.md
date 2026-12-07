# 更新记录

## 未发布 — 仓库合并

### 变更

- SDK、插件模板、开发文档合并为**单一仓库**：
  - 仓库根目录仍是 SDK 包（`src/`、`dist/`、`package.json` 不变），
    `https://github.com/DongGuaBao/mirabox-plugin-sdk` 这个安装地址继续可用；
  - `template/`：唯一模板，纯文件，直接依赖 SDK 的 Release tgz，复制后 `npm install` 即可；
  - `skills/mirabox-plugin-builder/`：AI 技能，以 git submodule 引用 builder 仓库；
  - `docs/`：协议与开发文档，成为唯一知识源；
  - `examples/`：聚焦片段；`AGENTS.md`：AI/自动化代理入口。
- `mirabox-plugin-templates` 仓库删除，内容并入 `template/`。
- `mirabox-plugin-builder` 的模板与 `references/` 在发布时从本仓库同步。

### 注意

- 构建 SDK / 模板需要 Node **≥ 22.18**（宿主插件运行时仍是自带的 `node20.exe`）。
- 本仓库根目录执行 `npm install`、`npm run check`；模板是独立目录，首次需
  `npm run install:template`。
- 从 git 安装 SDK 时会照常执行 `prepare` 构建，行为与 2.3.0 之前一致。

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
