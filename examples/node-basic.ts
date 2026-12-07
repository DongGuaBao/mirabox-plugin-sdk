// 最小 Node 后端 Action。完整可运行版本见 templates/base/src/node/index.ts。
import { Action, Plugin } from "mirabox-plugin-sdk/node";
import type { MySettings } from "./share/my-action.js";

const plugin = Plugin.getInstance();

class MyAction extends Action {
    // 类型来自 src/share/，宿主协议字段用 SDK 的 ActionSettings
    declare settings: MySettings;

    private render() {
        this.setTitle(this.settings.label || "未命名");
        this.setImage(this.settings.icon || "images/icon.png");
    }

    // 实例出现 / 设置变化时重绘
    willAppear() {
        this.render();
    }

    didReceiveSettings() {
        this.render();
    }

    // 按键按下：Action 方法自动使用当前 context
    async onKeyDown() {
        await this.setTitle("clicked");
        // 需要跨实例操作时用 Plugin 方法并显式传 context
        // plugin.setTitle(this.context, "clicked");
    }

    // PI 通过 getPluginProxy() 调用这个函数
    getColor() {
        return this.settings.color || "#4384ff";
    }
}

// 注册名 = manifest 里 action UUID 的最后一段
plugin.regActionClass("action1", MyAction);
Plugin.startPlugin();
