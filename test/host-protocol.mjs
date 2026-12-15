import assert from "node:assert/strict";
import { test } from "node:test";
import { Action, Plugin } from "mirabox-plugin-sdk/node";
import { Property } from "mirabox-plugin-sdk/property";
import { Plugin as WebPlugin } from "mirabox-plugin-sdk/web";

function hostInfo(version) {
    return { application: { version, language: "en" } };
}

test("Node/Web action channel calls only registered PI methods and cancels pending calls", async () => {
    globalThis.window = { opener: null };
    const instance = Property.getInstance();
    const pi = Property.getReactiveInstance();
    const action = new Action();
    action.sendToPropertyInspector = payload => instance.sendToPropertyInspectorEvent({ payload });
    const original = instance.sendToPlugin;
    instance.sendToPlugin = payload => action._sendToPlugin({ payload });
    const unregister = pi.exposeRpc("sum", async (a, b) => a + b);
    try {
        assert.equal(await action.callPropertyInspector("sum", 19, 23), 42);
        assert.equal(await action.getPropertyInspectorProxy(1000).sum(4, 5), 9);
        await assert.rejects(action.callPropertyInspector("openUrl"), /Unknown RPC method/);
        unregister();
        await assert.rejects(action.callPropertyInspector("sum"), /Unknown RPC method/);
        action.sendToPropertyInspector = () => {};
        await assert.rejects(action.getPropertyInspectorProxy(5).slow(), /timed out/);
        const call = action.callPropertyInspector("pending");
        action._propertyInspectorDidDisappear({ context: "A" });
        await assert.rejects(call, /closed/);
    } finally {
        unregister();
        instance.sendToPlugin = original;
    }
});

test("Node/Web route alternate host event names through the same Action hooks", () => {
    for (const Backend of [Plugin, WebPlugin]) {
        const plugin = Backend.getInstance();
        const seen = [];
        const action = new Action();
        action.propertyInspectorDidDisappear = e => seen.push(e.event);
        action.unRegistrationScreenSaverEvent = e => seen.push(e.event);
        plugin.actionList.set("aliases", action);
        try {
            const events = ["unRegistrationScreenSaver", "unRegistrationScreenSaverEvent",
                "propertyInspectorDisappear", "propertyInspectorDidDisappear"];
            for (const event of events) plugin.dispatchAction({ context: "aliases", event });
            assert.deepEqual(seen, events);
        } finally {
            plugin.actionList.delete("aliases");
        }
    }
});

test("interleaved Action instances route delayed replies to their own inspector", async () => {
    const plugin = Plugin.getInstance();
    const sent = [];
    plugin.ws = { send: data => sent.push(JSON.parse(data)) };
    let finish;
    const deleted = [];
    class Sample extends Action {
        load() { return new Promise(resolve => { finish = resolve; }); }
        willDisappear() { throw new Error("plugin hook failed"); }
        deleteAction(data) { deleted.push(data.context); }
    }
    plugin.regActionClass("sample", Sample);
    const emit = (event, context, payload = {}) => plugin.dispatchAction({
        event, context, action: "com.demo.sample", device: "device", payload,
    });
    emit("willAppear", "A", { settings: {}, controller: "Encoder" });
    assert.equal(plugin.actionList.get("A").actionType, "Knob");
    const actionA = plugin.actionList.get("A");
    actionA.setSettings({ value: 3 });
    assert.equal(actionA.settings.value, 3, "setSettings should update local settings");
    sent.pop();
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
    emit("sendToPlugin", "A", { __rpc_call: true, __callId: "stale", method: "load" });
    emit("willDisappear", "A");
    assert.equal(plugin.actionList.has("A"), true, "willDisappear keeps the instance alive");
    emit("willAppear", "A", { settings: {} });
    finish("obsolete");
    await Promise.resolve();
    assert.equal(sent.length, 0, "a reused context received a stale RPC result");
    emit("sendToPlugin", "A", { __rpc_call: true, __callId: "current", method: "load" });
    finish("fresh");
    await Promise.resolve();
    assert.equal(sent.pop().payload.result, "fresh");
    emit("deleteAction", "A");
    assert.deepEqual(deleted, ["A"]);
    assert.equal(plugin.actionList.has("A"), false);
    emit("deleteAction", "B");
    assert.deepEqual(deleted, ["A", "B"]);
    assert.equal(plugin.actionList.has("B"), false);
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
    property.ws.onopen();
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

test("PI saves the last pre-registration snapshot per context in auto and manual mode", async () => {
    globalThis.window = { opener: null, argv: ["1234", "first", "registerPropertyInspector", hostInfo("5.1"), { payload: { settings: {} } }] };
    const sent = [];
    globalThis.WebSocket = class extends EventTarget {
        static OPEN = 1;
        static CLOSING = 2;
        readyState = 0;
        bufferedAmount = 0;
        send(value) { assert.equal(this.readyState, 1); sent.push(JSON.parse(value)); }
        close() { this.readyState = 3; this.dispatchEvent(new Event("close")); }
    };
    Property._instance = undefined;
    const pi = Property.getReactiveInstance();
    const instance = Property.getInstance();
    const open = () => { instance.ws.readyState = 1; instance.ws.onopen(); };
    instance.connect();
    pi.settings.n = 1;
    pi.settings.n = 2;
    assert.deepEqual(sent, []);
    open();
    pi.settings.n = 3;
    assert.deepEqual(sent.splice(0), [
        { event: "registerPropertyInspector", uuid: "first" },
        ...[2, 3].map(n => ({ event: "setSettings", context: "first", payload: { n } })),
    ]);
    const oldRequest = pi.getPluginProxy().load();
    sent.length = 0;
    instance.connect();
    await assert.rejects(oldRequest, /connection replaced/);
    pi.setSettingsSaveMode("manual");
    instance.ws.close();
    pi.saveSettings({ n: 77 });
    window.argv[1] = "second";
    instance.connect();
    pi.settings.n = 4;
    pi.saveSettings();
    pi.settings.n = 5;
    pi.saveSettings();
    pi.settings.n = 6;
    open();
    pi.saveSettings();
    assert.deepEqual(sent, [
        { event: "registerPropertyInspector", uuid: "second" },
        ...[5, 6].map(n => ({ event: "setSettings", context: "second", payload: { n } })),
    ]);
});
