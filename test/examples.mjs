import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { on, once } from "node:events";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";
import { cppBuild, skip } from "./cpp/build.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(import.meta.url);
execFileSync(process.execPath, [
    join(dirname(require.resolve("typescript/package.json")), "bin/tsc"),
    "--ignoreConfig", "--module", "nodenext", "--target", "es2022",
    "--types", "node", "--rootDir", "examples", "--outDir", "build/examples", "--strict", "--skipLibCheck",
    "examples/node/disk.ts", "examples/web/canvas.ts", "examples/property-inspector/disk.ts",
], { cwd: root, stdio: "inherit" });

test("Node disk usage and PI round-trip RPC, including unregister", async t => {
    const { DiskAction } = await import("../build/examples/node/disk.js");
    const { connectDiskInspector } = await import("../build/examples/property-inspector/disk.js");
    const { Property } = await import("mirabox-plugin-sdk/property");
    globalThis.window = { opener: null };
    t.after(() => { delete globalThis.window; });
    const action = new DiskAction();
    const pi = Property.getInstance();
    t.mock.method(pi, "sendToPlugin", payload => action._sendToPlugin({ payload }));
    action.sendToPropertyInspector = payload => pi.sendToPropertyInspectorEvent({ payload });
    let unit = "GiB";
    const view = connectDiskInspector(() => unit);
    assert.match(await view.refresh(), /^\d+\.\d GiB$/);
    unit = "MiB";
    assert.match(await view.refresh(), /^\d+\.\d MiB$/);
    view.dispose();
    await assert.rejects(view.refresh(), /Unknown RPC method: readUnit/);
});

test("Web canvas clamps the meter and submits its exact pixel view", async t => {
    const { CanvasAction } = await import("../build/examples/web/canvas.js");
    const { Plugin } = await import("mirabox-plugin-sdk/web");
    Plugin.getInstance().setHostInfo({ application: { version: "5.0" } });
    const pixels = new Uint8ClampedArray(128 * 64 * 4);
    const fills = [];
    const ctx = {
        fillRect: (...args) => fills.push(args),
        getImageData(...args) {
            assert.deepEqual(args, [0, 0, 128, 64]);
            return { data: pixels };
        },
    };
    globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
    t.after(() => { delete globalThis.document; });
    const meter = new CanvasAction();
    const submit = t.mock.method(meter, "setImageRGBA", () => {});
    meter.settings = { percent: 25 };
    meter.willAppear();
    meter.settings.percent = 150;
    meter.didReceiveSettings();
    assert.deepEqual(fills.map(rect => rect[2]), [128, 32, 128, 128]);
    assert.equal(submit.mock.callCount(), 2);
    for (const { arguments: args } of submit.mock.calls) {
        assert.equal(args[0], pixels);
        assert.deepEqual(args.slice(1), [128, 64]);
    }
});

const exe = cppBuild(new URL("../examples/cpp/", import.meta.url), "cpp-examples");
test("Craft examples send RGBA while RPC is pending and release workers on hide and shutdown",
    { skip, timeout: 15_000 }, async t => {
        const uuid = "com.example.samples";
        const server = new WebSocketServer({ host: "127.0.0.1", port: 0 });
        t.after(() => {
            for (const client of server.clients) client.terminate();
            server.close();
        });
        await once(server, "listening");
        const connected = once(server, "connection", { signal: t.signal });
        const child = spawn(exe("example_plugin"), [
            "-port", String(server.address().port), "-pluginUUID", uuid, "-registerEvent", "registerPlugin",
            "-info", JSON.stringify({ application: { version: "5.0" } }),
        ], { windowsHide: true, stdio: ["ignore", "ignore", "inherit"] });
        t.after(() => { if (child.exitCode === null) child.kill(); });
        const exit = once(child, "exit");
        const [socket] = await connected;
        const incoming = on(socket, "message", { signal: t.signal, close: ["close"] });
        const send = (context, event, payload = {}) =>
            socket.send(JSON.stringify({ context, event, action: uuid + "." + context, payload }));
        async function next() {
            const { value, done } = await incoming.next();
            assert.ok(!done, "plugin disconnected");
            const [bytes, binary] = value;
            if (!binary) return JSON.parse(bytes);
            const offset = 4 + bytes.readUInt32BE(0);
            const header = JSON.parse(bytes.subarray(4, offset));
            assert.equal(header.event, "setImageRGBA");
            assert.deepEqual(header.payload, { width: 128, height: 64, target: 0 });
            assert.equal(bytes.length - offset, 128 * 64 * 4);
            return { ...header, pixels: bytes.subarray(offset) };
        }
        assert.deepEqual(await next(), { event: "registerPlugin", uuid });
        assert.equal((await next()).event, "getGlobalSettings");
        send("relay", "willAppear");
        send("relay", "sendToPlugin", { __rpc_call: true, __callId: "one", method: "readInspectorColor", args: [] });
        const request = await next();
        assert.equal(request.payload.method, "readColor");
        send("stream", "willAppear");
        const first = await next(), second = await next();
        assert.equal(first.context, "stream");
        assert.equal(second.context, "stream");
        assert.notDeepEqual(first.pixels, second.pixels);
        send("stream", "willDisappear");
        send("relay", "sendToPlugin", { __rpc_result: true, __callId: request.payload.__callId, result: "#36a5e1" });
        let response = await next();
        while (response.context === "stream") response = await next(); // drain any in-flight frame
        assert.deepEqual(response.payload, { __rpc_result: true, __callId: "one", result: "#36a5e1" });
        send("capture", "willAppear");
        for (let i = 0; i < 5; ++i) { // more frames than there are external slots
            const frame = await next();
            assert.equal(frame.context, "capture");
            assert.deepEqual([...frame.pixels.subarray(-4)], [12, frame.pixels[1], 180, 255]);
        }
        send("capture", "willDisappear");
        send("capture", "willAppear");
        assert.equal((await next()).context, "capture");
        socket.close();
        assert.equal((await exit)[0], 0);
    });
