import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { on, once } from "node:events";
import { test } from "node:test";
import { WebSocketServer } from "ws";
import { cppBuild, skip } from "./cpp/build.mjs";

const exe = cppBuild(new URL("../template/src/cpp/", import.meta.url), "cpp");
const uuid = "com.example.test";
const action = uuid + ".action1";

for (const craft of [false, true]) {
    test(craft ? "Craft C++" : "StreamDock C++", { skip, timeout: 15000 }, async t => {
        const server = new WebSocketServer({ host: "127.0.0.1", port: 0 });
        t.after(() => {
            for (const client of server.clients) client.terminate();
            server.close();
        });
        await once(server, "listening");
        const connection = once(server, "connection", { signal: t.signal });
        const child = spawn(exe("plugin"), [
            "-port", String(server.address().port), "-pluginUUID", uuid, "-registerEvent", "registerPlugin",
            "-info", JSON.stringify({ application: { version: craft ? "5.0" : "3.10", language: "zh_CN" } }),
        ], { windowsHide: true });
        t.after(() => { if (child.exitCode === null) child.kill(); });
        const exit = once(child, "exit");
        const [socket] = await connection;
        const incoming = on(socket, "message", { signal: t.signal });
        const receive = async () => JSON.parse((await incoming.next()).value[0].toString());
        const send = (event, context, payload) => socket.send(JSON.stringify({ event, context, action, payload }));
        const rpc = (context, method = "getColor") => send("sendToPlugin", context,
            { __rpc_call: true, __callId: context, method, args: [] });
        assert.deepEqual(await receive(), { event: "registerPlugin", uuid });
        assert.deepEqual(await receive(), craft ? { event: "getGlobalSettings" } : { event: "getGlobalSettings", context: uuid });
        send("didReceiveGlobalSettings", null, { settings: { note: "测试".repeat(4000) } });
        for (const [context, color] of [["a", "#123456"], ["b", "#abcdef"]]) {
            send("willAppear", context, { settings: { color } });
            const image = await receive();
            assert.equal(image.context, context);
            assert.equal(image.event, "setImage");
            assert.match(image.payload.image, /^data:image\/svg\+xml;base64,/);
        }
        send("didReceiveSettings", "a", { settings: { color: "#000001" } });
        assert.equal((await receive()).context, "a");
        for (const [context, result] of [["a", "#000001"], ["b", "#abcdef"]]) {
            rpc(context);
            assert.deepEqual(await receive(), {
                event: "sendToPropertyInspector", action, context,
                payload: { __rpc_result: true, __callId: context, result },
            });
        }
        rpc("b", "unknown");
        assert.match((await receive()).payload.error, /Unknown RPC method/);

        // Use the SDK's real PI channel on the other end of a nested call.
        const { Property } = await import("mirabox-plugin-sdk/property");
        globalThis.window = { opener: null };
        const inspector = Property.getInstance();
        const pi = Property.getReactiveInstance();
        inspector.args = ["0", "a", "registerPropertyInspector", {}, { action }];
        inspector.ws = { send: text => socket.send(text) };
        const unregister = pi.exposeRpc("readColor", async () => "#112233");
        const proxy = pi.getPluginProxy(4000);
        const roundTrip = proxy.readInspectorColor();
        const reverse = await receive();
        assert.equal(reverse.payload.method, "readColor");
        inspector.sendToPropertyInspectorEvent(reverse);
        inspector.sendToPropertyInspectorEvent(await receive());
        assert.equal(await roundTrip, "#112233");
        unregister();
        const failed = assert.rejects(proxy.readInspectorColor(), /Unknown RPC method: readColor/);
        inspector.sendToPropertyInspectorEvent(await receive());
        inspector.sendToPropertyInspectorEvent(await receive());
        await failed;

        // The template's existing PI switch starts a moving marker. Changing
        // settings back must join the worker before restoring the static frame.
        const update = enabled => send("didReceiveSettings", "a", { settings: { color: "#000001", enabled } });
        const svg = async () => {
            const image = await receive();
            assert.equal(image.context, "a");
            assert.equal(image.event, "setImage");
            return Buffer.from(image.payload.image.split(",")[1], "base64").toString();
        };
        update(true);
        const first = await svg();
        assert.match(first, /fill="white"/);
        assert.notEqual(await svg(), first);
        update(false);
        let restored;
        do { restored = await svg(); } while (restored.includes('fill="white"'));
        assert.match(restored, /rgb\(0,0,1\)/);
        rpc("a");
        assert.equal((await receive()).payload.result, "#000001");
        send("willDisappear", "a", {});
        if (!craft) {
            rpc("a");
            assert.equal((await receive()).payload.result, "#000001");
            send("deleteAction", "a", {});
        }
        rpc("a");
        rpc("b");
        assert.equal((await receive()).context, "b", "removed actions must not answer RPC");
        socket.close();
        assert.equal((await exit)[0], 0);
    });
}
