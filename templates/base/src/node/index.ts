import { Action, Plugin } from "mirabox-plugin-sdk/node";
import type { Action1Settings } from "../share/action1.js";
import { ColorPreview, previewColor } from "../share/color-preview.js";

const plugin = Plugin.getInstance();

class ColorAction extends Action {
    declare settings: Action1Settings;
    private preview = new ColorPreview();

    willAppear(data: StreamDockEvents.WillAppear) {
        this.setImage(this.preview.draw(this.settings, data, plugin.isCraft));
    }

    didReceiveSettings(data: StreamDockEvents.DidReceiveSettings) {
        this.setImage(this.preview.draw(this.settings, data, plugin.isCraft));
    }

    sendToPlugin({ payload }: StreamDockEvents.SendToPlugin) {
        if (!plugin.isCraft || !payload.size) return;
        const image = this.preview.resize(this.settings.color, payload.size);
        if (image) this.setImage(image);
    }

    getColor() {
        return previewColor(this.settings.color);
    }
}

plugin.regActionClass("action1", ColorAction);
Plugin.startPlugin();
