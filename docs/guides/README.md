# 开发指南

本目录从 mirabox-plugin-builder 的 references 生成。接口和协议见[文档索引](../README.md)。

## 通用规则

- [插件、Action 和属性检查器](core/architecture.md)
- [Action 生命周期](core/lifecycle.md)
- [插件清单](core/manifest.md)
- [后端与 PI 的通信](core/rpc.md)
- [设置的归属与保存](core/settings.md)

## 宿主差异

- [StreamDock 与 Craft 能力对照](hosts/compatibility.md)
- [Craft 副屏](hosts/craft.md)
- [宿主协议速查](hosts/protocol.md)
- [StreamDock 控件与输入](hosts/streamdock.md)

## 后端

- [C++ 后端](backends/cpp.md)
- [Node.js 后端](backends/node.md)
- [Node.js 与 Web 共享的 TypeScript 约定](backends/typescript.md)
- [Web 后端](backends/web.md)

## 功能

- [宿主增强的本地文件能力](features/file-access.md)
- [本地化（语言文件与 i18n）](features/localization.md)
- [Property Inspector（PI）开发](features/property-inspector.md)
- [Craft QtWebChannel 适配（仅 Craft 宿主可用）](features/qt-webchannel.md)
- [图像输出与刷新](features/rendering.md)
- [子窗口（仅 StreamDock）](features/subwindows.md)

## 开发流程

- [构建与安装](workflows/build.md)
- [交付前自查](workflows/checklist.md)
- [创建插件与添加 Action](workflows/create.md)
- [按现象定位问题](workflows/debugging.md)
- [虚拟宿主机](workflows/virtual-host.md)
