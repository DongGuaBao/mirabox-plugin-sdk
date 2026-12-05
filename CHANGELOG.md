# 更新记录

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
