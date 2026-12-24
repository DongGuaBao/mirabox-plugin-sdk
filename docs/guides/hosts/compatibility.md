# StreamDock 与 Craft 能力对照

运行时按 SDK 给出的宿主标识选择行为。Qt 桥就绪状态仅说明相关 API 是否可用。按当前项目安装的 SDK 查阅 `docs/protocol-matrix.md` 中各端绑定、`docs/host-protocol.md` 中的版本差异，以及 `docs/events.md` 中的字段说明。

| 能力 | [StreamDock](streamdock.md) | [Craft](craft.md) |
| --- | --- | --- |
| 目录后缀 | `.sdPlugin` | `.mPanelPlugin` |
| 设备信息 | 注册列表、顶层 `deviceInfo`、SDK 可选 `deviceModel` | 后端 `willAppear.payload` 的 `deviceType`、`deviceWidth`、`deviceHeight` |
| [事件与命令](protocol.md) | 可主动 `getSettings`，支持 PI 显隐与设备热插拔事件 | 监听设置推送，PI 需要设备信息时询问后端 |
| 输入与显示 | 根据控件支持按键、旋钮、Control Bar 和 Card | `SecondaryScreen` 副屏画布 |
| 图像尺寸 | 按宿主事件和机型 | 按实际输出和宿主回填 |
| `setImage` | 支持 | 支持 |
| Craft 二进制图像接口 | 不使用 | `setImageBlob`、`setImageRGBA` |
| 反向 RPC、实例和全局设置 | 支持 | 支持 |
| PI 子窗口 | [支持](../features/subwindows.md) | 使用同一 PI 内的分区和折叠 |
| 坐标与原生文件选择 | 需要提供可用的替代输入 | [QtWebChannel](../features/qt-webchannel.md) 就绪后可用 |
| Web 读取本地文件 | 宿主定制 fetch | 宿主定制 XMLHttpRequest |
| 虚拟宿主 | CEF | Qt |

双宿主插件尽量共用业务状态和输入输出模型，在实际能力不同的位置分支。构建产物分开验证，见[构建与安装](../workflows/build.md)。
