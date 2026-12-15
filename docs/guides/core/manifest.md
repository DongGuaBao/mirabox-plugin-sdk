# 插件清单

对照当前 SDK 的 `docs/manifest.md` 查字段类型、枚举、OS 和版本限制。修改源 `manifest.json`，验证时另读安装目录中展开后的 manifest。

- 目录以小写反向域名为主体。StreamDock 用 `.sdPlugin`，Craft 用 `.mPanelPlugin`，后缀大小写保持准确。
- 每项 `Actions[].UUID` 以插件 ID 为前缀，最后一段在本插件内唯一。注册名、PI 页面文件名按最后一段组织，语言文件用完整 UUID。
- 按真实硬件声明 `Controllers`。每项至少有一个 `States`，核对图标和状态图在安装目录的实际路径。需要 PI 时设置 `PropertyInspectorPath`，模板通常共用 `index.html`。不需要时移除对应字段和未使用的表单。
- 共享清单填写 StreamDock 控制器。构建 Craft 时模板将 `SDKVersion` 设为 1，控制器改为 `SecondaryScreen`。**每个** Action 都要提供正数 `Settings.ActionGeometry.width` 和 `height`，作为首次添加到画布的尺寸。见 [Craft](../hosts/craft.md)。
- 当前系统的 `CodePathWin` 或 `CodePathMac` 优先于 `CodePath`。入口必须是插件内的相对路径。宿主内置 Node 时声明 `Nodejs.Version`，Web 和 C++ 产物移除此字段。自定义旧启动器先核实项目自己的入口规则。
- 检查 `Software.MinimumVersion`、`OS` 和版本号。模板展开 `Version` 的 `auto`，源文件保留占位符。平台输出细节见[构建](../workflows/build.md)。
