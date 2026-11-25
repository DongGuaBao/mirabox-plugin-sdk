import assert from "node:assert/strict";
import { test } from "node:test";
import { Action, Plugin } from "mirabox-plugin-sdk/node";
import { Property } from "mirabox-plugin-sdk/property";
import { Plugin as WebPlugin } from "mirabox-plugin-sdk/web";

function hostInfo(version) {
    return { application: { version, language: "en" } };
}

test("interleaved Action instances route delayed replies to their own inspector", async () => {
    const plugin = Plugin.getInstance();
    const sent = [];
    plugin.ws = { send: data => sent.push(JSON.parse(data)) };
    let finish;
    class Sample extends Action {
        load() { return new Promise(resolve => { finish = resolve; }); }
        willDisappear() { throw new Error("plugin hook failed"); }
    }
    plugin.regActionClass("sample", Sample);
    const emit = (event, context, payload = {}) => plugin.dispatchAction({
        event, context, action: "com.demo.sample", device: "device", payload,
    });
    emit("willAppear", "A", { settings: {}, controller: "Encoder" });
    assert.equal(plugin.actionList.get("A").actionType, "Knob");
    // Craft also uses this path without a propertyInspectorDidAppear event.
    emit("sendToPlugin", "A", { __rpc_call: true, __callId: "old", method: "load" });
    emit("willAppear", "B", { settings: {}, controller: "Knob" });
    emit("propertyInspectorDidAppear", "B");
    emit("propertyInspectorDidDisappear", "A");
    finish("ready");
    await Promise.resolve();
    assert.deepEqual(sent.pop(), {
        action: "com.demo.sample", context: "A", event: "sendToPropertyInspector",
        payload: { __rpc_result: true, __callId: "old", result: "ready" },
    });
    plugin.sendToPropertyInspector({});
    assert.equal(sent.pop().context, "B");
    emit("sendToPlugin", "B", { __rpc_call: true, __callId: "typo", method: "missing" });
    assert.match(sent.pop().payload.error, /Unknown RPC method: missing/);
    emit("willDisappear", "A");
    assert.equal(plugin.actionList.has("A"), false);
});

test("StreamDock commands and Craft encoded image and light messages match the wire protocol", async () => {
    const plugin = Plugin.getInstance();
    const messages = [];
    const images = [];
    plugin.ws = {
        send: data => messages.push(JSON.parse(data)),
        sendImage: (data, context) => images.push({ data, context }),
    };
    plugin.uuid = "plugin";
    plugin.setHostInfo(hostInfo("3.10"));
    plugin.getSettings();
    plugin.switchToProfile("device", "Demo.streamDockProfile", 1);
    plugin.triggerKey("A", [{ key: 179, downUp: 1 }]);
    plugin.setImage("A", "image", { target: 2, state: 0 });
    assert.deepEqual(messages.splice(0), [
        { event: "getSettings", context: "plugin" },
        { event: "switchToProfile", context: "plugin", device: "device", payload: { profile: "Demo.streamDockProfile", page: 1 } },
        { event: "triggerKey", context: "A", payload: { keyList: [{ key: 179, downUp: 1 }] } },
        { event: "setImage", context: "A", payload: { image: "image", target: 2, state: 0 } },
    ]);
    plugin.setHostInfo(hostInfo("5.1"));
    plugin.lightControl({ active: false });
    plugin.getGlobalSettings();
    assert.deepEqual(messages, [{ event: "lightControl", payload: { active: false } }, { event: "getGlobalSettings" }]);
    for (const input of [new Blob([Uint8Array.of(7, 9)], { type: "image/png" }), Uint8Array.of(0, 7, 9).subarray(1)]) {
        await plugin.setImageBlob("组件", input, "image/png");
        const { data, context } = images.pop();
        assert.equal(context, "组件");
        const length = new DataView(data.buffer).getUint32(0, false);
        assert.deepEqual(JSON.parse(new TextDecoder().decode(data.subarray(4, 4 + length))), {
            event: "setImage", context, payload: { type: "image/png" },
        });
        assert.deepEqual([...data.subarray(4 + length)], [7, 9]);
    }
});

test("Craft RGBA snapshots the pixel view and routes exact-length frames in both backends", () => {
    for (const Backend of [Plugin, WebPlugin]) {
        const plugin = Backend.getInstance();
        const frames = [];
        plugin.ws = { sendImage: (bytes, context) => frames.push({ bytes, context }) };
        const pixels = Uint8ClampedArray.of(99, 255, 0, 5, 128, 0, 255, 3, 0, 99).subarray(1, 9);
        const first = [...pixels];
        plugin.setImageRGBA("组件", pixels, 2, 1);
        pixels.fill(0);
        plugin.setImageRGBA("组件", pixels, 2, 1);
        plugin.setImageRGBA("B", Buffer.from(first), 2, 1);
        plugin.setImageRGBA("B", Uint8Array.from(first), 1, 2);
        for (const [i, { bytes, context }] of frames.entries()) {
            const length = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0, false);
            const expectedContext = i < 2 ? "组件" : "B";
            assert.equal(context, expectedContext);
            assert.equal(bytes.length, 4 + length + 8);
            assert.deepEqual(JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + length))), {
                event: "setImageRGBA", context, payload: { target: 0, width: i === 3 ? 1 : 2, height: i === 3 ? 2 : 1 },
            });
            assert.deepEqual([...bytes.subarray(4 + length)], i === 1 ? [...pixels] : first);
        }
        for (const [width, height] of [[0, 1], [1, 0.5], [NaN, 1], [2, 2]]) {
            assert.throws(() => plugin.setImageRGBA("B", pixels, width, height), RangeError);
        }
        assert.equal(frames.length, 4);
    }
    const action = new Action();
    action.context = "action-id";
    let destination;
    Plugin.getInstance().ws = { sendImage: (_, context) => { destination = context; } };
    action.setImageRGBA(Uint8Array.of(0, 0, 0, 255), 1, 1);
    assert.equal(destination, "action-id");
});

test("Craft registration, first settings, save after a failed hook, and RPC disconnect", async () => {
    globalThis.window = { opener: null };
    await WebPlugin.initPlugin();
    assert.equal(window.connectMiraBoxSDSocket, window.connectSDSocket);
    let starts = 0;
    window.startProperty = () => { starts++; };
    await window.connectMiraBoxSDSocket("1234", "A", "registerPropertyInspector",
        JSON.stringify(hostInfo("5.1")), JSON.stringify({ action: "com.demo.sample", payload: { settings: {} } }));
    assert.equal(starts, 1);
    const messages = [];
    globalThis.WebSocket = class extends EventTarget {
        static OPEN = 1;
        readyState = 1;
        bufferedAmount = 0;
        send(data) { messages.push(JSON.parse(data)); }
    };
    const property = Property.getInstance();
    const pi = Property.getReactiveInstance();
    property.connect();
    const receive = settings => property.onmessage({ data: JSON.stringify({
        event: "didReceiveSettings", context: "A", action: "com.demo.sample", payload: { settings },
    }) });
    let first;
    pi.willAppear = data => {
        assert.equal(data.event, "didReceiveSettings");
        first = pi.settings.value;
    };
    await receive({ value: "from-host" });
    assert.equal(first, "from-host");
    pi.didReceiveSettings = () => { throw new Error("PI hook failed"); };
    await receive({ value: "changed" });
    assert.equal(messages.some(m => m.event === "setSettings"), false);
    pi.settings.value = "user-edit";
    assert.deepEqual(messages.at(-1), { event: "setSettings", context: "A", payload: { value: "user-edit" } });
    messages.length = 0;
    await property.onmessage({ data: JSON.stringify({
        event: "didReceiveGlobalSettings", payload: { settings: { theme: { color: "blue" } } },
    }) });
    assert.deepEqual(messages, []);
    pi.globalSettings.theme.color = "green";
    pi.setGlobalSettings({ theme: { color: "red" } });
    assert.deepEqual(messages, ["green", "red"].map(color => ({
        event: "setGlobalSettings", payload: { theme: { color } },
    })));
    const pending = pi.getPluginProxy().load();
    property.ws.dispatchEvent(new Event("close"));
    await assert.rejects(pending, /connection closed/);
});
