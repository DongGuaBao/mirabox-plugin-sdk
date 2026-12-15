# Craft 副屏

使用 `SecondaryScreen` 绘制完整画面。通过 `willAppear` 初始化，通过 `didReceiveSettings` 响应配置与缩放。无需依赖实体按键、旋钮或 `touchTap`。隐藏时按[生命周期](../core/lifecycle.md)释放资源。屏幕灯光告警使用 Craft 的 `lightControl`，核对当前版本的 `active` 布尔参数。

## ActionGeometry

每个 Action 的源 manifest 都要有首次添加到画布时的默认尺寸，例如：

```json
{
  "Settings": {
    "ActionGeometry": { "width": 680, "height": 460 }
  }
}
```

`ActionGeometry` 由宿主维护并持久化。显示时读取上次宽高，缺失时用当前 Action 的默认值。用户在画布缩放后，以 `didReceiveSettings` 中的新值重绘。每个 context 独立保存尺寸和缓存。

## PI 发起改尺寸

1. PI 把请求值放在本地草稿里，校验宽高。不要将表单直接绑定到 `ActionGeometry`，也不要通过 `setSettings` 修改它。
2. 用 `sendToPlugin` 把目标宽高发给原 Action。消息字段与当前项目的处理函数匹配。
3. 后端按目标尺寸生成并输出完整图像。只改样式或声明宽高不会改变实际像素。
4. Craft 根据输出的实际尺寸回填，PI 和后端等待 `didReceiveSettings` 确认。避免收到相同尺寸后再次发送调整请求。

PI 中坐标和原生文件选择可用 `MiCoordinate` 或 `MiPathPicker`。手写桥接逻辑时按[QtWebChannel](../features/qt-webchannel.md)惰性初始化。更多配置放在同一 PI 内。
