import { Action } from "mirabox-plugin-sdk/node";
import { Property } from "mirabox-plugin-sdk/property";
import { initFontWidths, measureSvgText, supportedSvgFonts } from "mirabox-plugin-sdk/text-metrics";

async function checkTextMetrics() {
    await initFontWidths();
    const width: number = measureSvgText("text", { fontSize: 16, letterSpacing: 1 });
    const fonts: readonly string[] = supportedSvgFonts();
    // @ts-expect-error fontSize is required
    measureSvgText("text", {});
    return [width, fonts];
}

interface Backend {
    readValue(id: number): string;
    save(value: string): Promise<void>;
}

function checkProxyTypes() {
    const pi = Property.getReactiveInstance();
    pi.setSettingsSaveMode("manual");
    pi.saveSettings({ color: "#4384ff" });
    pi.setSettingsSaveMode("auto");
    pi.willAppear = data => {
        const event: "didReceiveSettings" = data.event;
        pi.settings.lastEvent = event;
    };
    const api = pi.getPluginProxy<Backend>(3000);
    const read: Promise<string> = api.readValue(1);
    const save: Promise<void> = api.save("value");
    // @ts-expect-error readValue expects a numeric id
    api.readValue("one");
    // @ts-expect-error unknown RPC methods must be caught by TypeScript
    api.rdValue(1);
    return [read, save];
}

const openUrl: StreamDockCommands.OpenURL = { event: "openUrl", payload: { url: "https://mirabox.net" } };
const background: StreamDockCommands.SetBackground = { event: "setBackground", device: "a", payload: { image: "demo", clearIcon: false } };
const stop: StreamDockCommands.StopBackground = { event: "stopBackground", device: "a", payload: { clearIcon: true } };
const saver: StreamDockCommands.RegistrationScreenSaverEvent = { event: "registrationScreenSaverEvent", device: "a", context: "b" };
const blobHeader: StreamDockCommands.SetImageBlob = { event: "setImage", context: "a", payload: { type: "image/png" } };
const singleStateKey: StreamDockEvents.KeyDown["payload"] = {
    settings: {}, coordinates: { row: 0, column: 0 }, isInMultiAction: false,
};

class Card extends Action {
    override touchEvent(event: StreamDockEvents.TouchEvent) {
        const { width, height, position, phase } = event.payload;
        if (phase === "down") this.setTitle(position.join(",") + " / " + width + "×" + height);
    }
    override dialUp(event: StreamDockEvents.DialUp) {
        const name: "dialUp" = event.event;
        this.setTitle(name);
    }
}
