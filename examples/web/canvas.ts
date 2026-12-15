import { Action, Plugin } from "mirabox-plugin-sdk/web";

// Craft fixes the final geometry from each submitted image.
export class CanvasAction extends Action {
    private readonly canvas = document.createElement("canvas");

    willAppear() {
        if (!Plugin.getInstance().isCraft) return;
        this.canvas.width = 128;
        this.canvas.height = 64;
        this.draw();
    }

    didReceiveSettings() {
        if (Plugin.getInstance().isCraft) this.draw();
    }

    private draw() {
        const { width, height } = this.canvas;
        const ctx = this.canvas.getContext("2d");
        if (!ctx) return;
        const percent = Number(this.settings.percent);
        const fraction = Number.isFinite(percent) ? Math.max(0, Math.min(100, percent)) / 100 : 0;
        ctx.fillStyle = "#152238";
        ctx.fillRect(0, 0, width, height);
        ctx.fillStyle = "#45cf99";
        ctx.fillRect(0, 0, Math.round(width * fraction), height);
        this.setImageRGBA(ctx.getImageData(0, 0, width, height).data, width, height);
    }
}
