import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import net from "node:net";
import { test } from "node:test";
import { Plugin, log } from "mirabox-plugin-sdk/node";
import { Plugin as WebPlugin } from "mirabox-plugin-sdk/web";

test("Node and Web commit host state before public hooks and honor interception", t => {
    const originalArgs = process.argv;
    process.argv = [process.execPath, "plugin.js", "-port", "1200"];
    t.after(() => { process.argv = originalArgs; });
    const socket = Object.assign(new EventEmitter(), { setNoDelay() {} });
    t.mock.method(net, "createConnection", () => socket);

    for (const Backend of [Plugin, WebPlugin]) {
        const plugin = new Backend();
        let receive;
        if (Backend === Plugin) {
            plugin.connect();
            receive = data => plugin.ws.emit("message", Buffer.from(JSON.stringify(data)));
        } else {
            receive = data => plugin.onmessage({ data: JSON.stringify(data) });
        }
        const calls = [];
        const rawState = [];
        plugin.getGlobalSettings = () => calls.push("request");
        plugin.dispatchAction = () => calls.push("action");
        plugin.onMessage = data => {
            calls.push("raw");
            rawState.push(data.device ? plugin.devices[data.device] : plugin.globalSettings.value);
            return data.event === "deviceDidDisconnect";
        };
        plugin.didReceiveGlobalSettings = () => {
            calls.push("settings");
            assert.equal(plugin.globalSettings.value, 9);
        };
        plugin.deviceDidConnect = () => {
            calls.push("connect");
            assert.equal(plugin.devices.test, true);
            return true;
        };
        receive({ event: "didReceiveGlobalSettings", payload: { settings: { value: 9 } } });
        receive({ event: "deviceDidConnect", device: "test" });
        receive({ event: "deviceDidDisconnect", device: "test" });
        assert.deepEqual(calls, ["raw", "request", "settings", "action", "raw", "connect", "raw"]);
        assert.deepEqual(rawState, [9, true, false]);
        assert.equal(plugin.devices.test, false);
    }
});

test("Node initializes once, reports a failed start, and allows retry", async t => {
    const originalArgs = process.argv;
    t.after(() => { process.argv = originalArgs; });
    const errorLog = t.mock.method(log, "error", () => {});
    t.mock.method(log, "info", () => {});
    for (const dev of [false, true]) {
        const plugin = new Plugin();
        const initial = { action: "sample.clock" };
        process.argv = [process.execPath, "plugin.js", "-port", "1200", "-pluginUUID", "sample",
            "-registerEvent", "registerPlugin", "-info", JSON.stringify({ application: { version: "5.1", language: "en" } }),
            "-actionInfo", JSON.stringify(initial)];
        if (dev) process.argv.push("-dev");
        class Example extends Plugin {
            static getInstance() { return plugin; }
        }
        const order = [];
        let fail = true;
        plugin.onStart = async args => {
            order.push("start");
            assert.deepEqual(args[4], initial);
            assert.equal(plugin.uuid, "sample");
            await Promise.resolve();
            if (fail) throw Error("initialization failed");
            order.push("ready");
        };
        plugin.connect = () => order.push("connect");
        await assert.rejects(Example.startPlugin(), /initialization failed/);
        assert.deepEqual(order, ["start"]);
        fail = false;
        await Promise.all([Example.startPlugin(), Example.startPlugin()]);
        await Example.startPlugin();
        assert.deepEqual(order, ["start", "start", "ready", "connect"]);
    }
    assert.equal(errorLog.mock.callCount(), 2);
    assert.equal(errorLog.mock.calls[0].arguments[1], "sample");
});
