import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { on, once } from "node:events";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";
import { cppBuild, skip } from "./cpp/build.mjs";

const executable = cppBuild(new URL("./cpp/", import.meta.url), "cpp-tests");
const exe = name => executable(name + "_tests");

test("C++ bounded send queue", { skip }, () => {
    execFileSync(exe("queue"), { stdio: "inherit", timeout: 30000 });
});

test("C++ host commands", { skip }, () => {
    const script = fileURLToPath(new URL("./cpp-commands.mjs", import.meta.url));
    execFileSync(process.execPath, [script, exe("commands")], { stdio: "inherit", timeout: 30000 });
});

const uuid = "com.example.stress";
const action = uuid + ".render";

async function connect(t, craft, name = "render") {
    const server = new WebSocketServer({ host: "127.0.0.1", port: 0 });
    t.after(() => {
        for (const socket of server.clients) socket.terminate();
        server.close();
    });
    await once(server, "listening");
    const connection = once(server, "connection", { signal: t.signal });
    const child = spawn(exe(name), [
        "-port", String(server.address().port), "-pluginUUID", uuid, "-registerEvent", "registerPlugin",
        "-info", JSON.stringify({ application: { version: craft ? "5.0" : "3.10" } }),
    ], { windowsHide: true, stdio: ["ignore", "pipe", "inherit"] });
    let output = "";
    child.stdout.on("data", chunk => { output += chunk; });
    t.after(() => { if (child.exitCode === null) child.kill(); });
    const exit = once(child, "exit");
    const [socket] = await connection;
    const incoming = on(socket, "message", { signal: t.signal, close: ["close"] });
    async function receive() {
        const { done, value } = await incoming.next();
        assert.ok(!done, "unexpected plugin disconnect");
        const [bytes, binary] = value;
        if (!binary) return JSON.parse(bytes);
        assert.ok(craft, "only Craft sends binary images");
        const offset = 4 + bytes.readUInt32BE(0);
        const header = JSON.parse(bytes.subarray(4, offset));
        return { ...header, pixels: bytes.subarray(offset) };
    }
    assert.deepEqual(await receive(), { event: "registerPlugin", uuid });
    assert.equal((await receive()).event, "getGlobalSettings");
    return { socket, receive, exit, output: () => output, closed: once(child, "close") };
}

for (const craft of [false, true]) {
    test((craft ? "Craft" : "StreamDock") + " bidirectional RPC and owned frames", { skip, timeout: 15000 }, async t => {
        const { socket, receive, closed, output } = await connect(t, craft, "rpc");
        const action = uuid + ".rpc";
        const emit = (context, event, payload = {}) => socket.send(JSON.stringify({ action, context, event, payload }));
        const send = (context, payload) => emit(context, "sendToPlugin", payload);
        const call = (method, key = "a") => send(key, { __rpc_call: true, __callId: method, method, args: [42] });
        const result = (id, value) => ({ __rpc_result: true, __callId: id, result: value });
        async function next(key = "a") {
            const message = await receive();
            assert.equal(message.context, key);
            assert.equal(message.action, action);
            assert.equal(message.event, "sendToPropertyInspector");
            return message.payload;
        }
        emit("a", "willAppear");
        emit("b", "willAppear");
        send("a", { label: "one" });
        send("b", { label: "two" });
        const one = await next(), two = await next("b");
        assert.notEqual(one.__callId, two.__callId);
        assert.deepEqual(one.args, ["one"]);
        send("b", result(one.__callId, "wrong context"));
        send("b", { __rpc_result: true, __callId: two.__callId, error: "PI failed" });
        send("a", result(one.__callId, 123));
        send("a", result(one.__callId, "duplicate"));
        assert.equal((await next("b")).error, "PI failed");
        assert.equal((await next()).answer, 123);

        call("nested");
        const inner = await next();
        assert.equal(inner.method, "readValue");
        assert.deepEqual(inner.args, [42]);
        send("a", result(inner.__callId, "nested value"));
        assert.deepEqual(await next(), result("nested", "nested value"));
        call("defer");
        call("release");
        assert.deepEqual(await next(), result("defer", 1));
        assert.deepEqual(await next(), result("release", "done"));

        send("a", { label: "idle", timeout: 60 });
        const slow = await next();
        assert.match((await next()).error, /timed out/);
        send("a", result(slow.__callId, "late"));
        send("a", { label: "cancel" });
        const cancelled = await next();
        emit("a", "propertyInspectorDidDisappear");
        assert.match((await next()).error, /closed/);
        send("a", result(cancelled.__callId, "late"));

        if (craft) {
            call("retain");
            assert.equal((await next()).result, true);
            call("submit", "b");
            assert.equal((await next("b")).result, false);
            call("retain");
            assert.equal((await next()).result, true);
            call("submit");
            const frame = await receive();
            assert.equal(frame.event, "setImageRGBA");
            assert.deepEqual(frame.pixels, Buffer.alloc(8, 42));
            assert.equal((await next()).result, true);
            call("blob");
            const blob = await receive();
            assert.equal(blob.payload.type, "image/webp");
            assert.deepEqual(blob.pixels, Buffer.alloc(4, 0x52));
            assert.equal((await next()).result, true);
            call("retain");
            assert.equal((await next()).result, true);
        }
        call("defer");
        send("a", { label: "remove" });
        await next();
        emit("a", "willDisappear");
        assert.match((await next()).error, /removed|hidden/);
        emit("a", "willAppear");
        call("release");
        assert.deepEqual(await next(), result("release", "done"), "expired reply must not reach a reused context");
        if (craft) {
            call("submit");
            assert.equal((await next()).result, false);
        }
        send("a", { label: "disconnect" });
        await next();
        socket.close();
        assert.equal((await closed)[0], 0);
        assert.match(output(), /cancelled-on-close/);
    });
}

async function stallWriter(t) {
    const { socket, receive, exit } = await connect(t, true);
    const send = (event, payload) => socket.send(JSON.stringify({ event, context: "a", action, payload }));
    send("willAppear", { settings: { generation: 1 } });
    assert.equal((await receive()).event, "setImageRGBA");
    socket.pause();
    send("sendToPlugin", { __rpc_call: true, __callId: "stall", method: "stall", args: [] });
    // Let the writer fill the loopback socket buffers. The host can still send CLOSE.
    assert.equal(await Promise.race([exit, delay(150)]), undefined, "plugin exited before the stall");
    return { socket, exit };
}

test("Craft CLOSE cancels a blocked C++ send", { skip, timeout: 10000 }, async t => {
    const { socket, exit } = await stallWriter(t);
    socket.close();
    const status = await Promise.race([exit, delay(5000, null, { ref: false })]);
    assert.ok(status, "plugin did not stop within five seconds of CLOSE");
    assert.equal(status[1], null, "plugin was killed instead of exiting");
});

test("Craft stalled reader triggers C++ send timeout", {
    skip: skip || process.env.MIRABOX_TEST_STALL !== "1", timeout: 15000,
}, async t => {
    const start = performance.now();
    const { exit } = await stallWriter(t);
    const [code, signal] = await exit;
    assert.equal(signal, null);
    assert.notEqual(code, 0);
    assert.ok(performance.now() - start >= 8000, "expected the ten-second send timeout");
});

for (const craft of [false, true]) {
    test((craft ? "Craft" : "StreamDock") + " C++ renderer lifecycle", { skip, timeout: 20000 }, async t => {
        const { socket, receive, exit } = await connect(t, craft);
        const send = (event, context, payload = {}) => socket.send(JSON.stringify({ event, action, context, payload }));
        const appear = (context, generation) => send("willAppear", context, { settings: { generation } });
        // Generation 1 belongs to the old "a", 2 to "b", 3 to the new "a".
        const ticks = [[], [], [], []];
        const burst = [];
        let blobReceived = false;
        async function next() {
            const message = await receive();
            const { event, context, payload, pixels } = message;
            if (event === "sendToPropertyInspector") return message;
            let generation, tick;
            if (craft) {
                if (event === "setImage") {
                    assert.equal(context, "a");
                    assert.deepEqual(payload, { type: "image/png" });
                    assert.deepEqual([...pixels], [0x89, 0x50, 0x4e, 0x47]);
                    blobReceived = true;
                    return;
                }
                assert.equal(event, "setImageRGBA");
                assert.equal(pixels.length, payload.width * payload.height * 4);
                if (payload.width === 512) {
                    assert.equal(context, "a");
                    assert.deepEqual(payload, { target: 0, width: 512, height: 512 });
                    assert.ok(pixels[0] > (burst.at(-1) ?? 0));
                    assert.equal(pixels[0], pixels.at(-1));
                    burst.push(pixels[0]);
                    return;
                }
                assert.deepEqual(payload, { target: 0, width: 2, height: 1 });
                generation = pixels[0];
                tick = pixels.readUInt32LE(4);
            } else {
                assert.equal(event, "setImage");
                assert.match(payload.image, /^data:image\/svg\+xml;base64,/);
                const svg = Buffer.from(payload.image.split(",")[1], "base64").toString();
                const match = /^<svg><title>(\d+),(\d+)<\/title><\/svg>$/.exec(svg);
                assert.ok(match);
                generation = Number(match[1]);
                tick = Number(match[2]);
            }
            assert.equal(context, generation === 2 ? "b" : "a");
            assert.ok(tick > (ticks[generation].at(-1) ?? -1));
            ticks[generation].push(tick);
        }
        let callId = 0;
        async function rpc(context, method, ...args) {
            const id = String(++callId);
            send("sendToPlugin", context, { __rpc_call: true, __callId: id, method, args });
            for (;;) {
                const result = await next();
                if (!result) continue;
                assert.equal(result.context, context);
                assert.equal(result.action, action);
                assert.equal(result.payload.__callId, id);
                assert.equal(result.payload.__rpc_result, true);
                assert.equal(result.payload.error, undefined);
                return result.payload.result;
            }
        }

        const start = performance.now();
        appear("a", 1);
        appear("b", 2);
        while (ticks[1].length < 4) await next();
        // Four frames at 20 FPS span at least 150 ms. Allow scheduling jitter, never require a fast machine.
        assert.ok(performance.now() - start >= 110, "renderer exceeded the configured frame rate");
        send("willDisappear", "a");
        const hidden = await rpc("b", "probe", 1);
        assert.equal(hidden.accepted, false);
        const oldCount = ticks[1].length;
        const target = ticks[2].length + 3;
        while (ticks[2].length < target) await next();
        assert.deepEqual(await rpc("b", "probe", 1), hidden, "hidden renderer is still running");
        if (!craft) send("deleteAction", "a");
        appear("a", 3);
        while (!ticks[3].length) await next();
        assert.deepEqual(await rpc("a", "probe", 1), hidden, "a reused context revived an old handle");
        assert.equal(ticks[1].length, oldCount);
        const stopped = await rpc("a", "stop");
        const more = ticks[2].length + 2;
        while (ticks[2].length < more) await next();
        assert.equal(await rpc("a", "stop"), stopped, "stopRendering did not stop the producer");

        if (craft) {
            assert.equal(await rpc("a", "blob"), true);
            assert.ok(blobReceived);
            blobReceived = false;
            assert.equal(await rpc("a", "externalBlob"), true);
            assert.ok(blobReceived);
            // Hold off reading during a 64 MiB burst, then check the command barrier and latest frame.
            for (const mode of ["burst", "direct", "external"]) {
                burst.length = 0;
                socket.pause();
                const pending = rpc("a", mode);
                await delay(200);
                socket.resume();
                const stats = await pending;
                assert.ok(stats.queuedBytes <= 16 * 1024 * 1024);
                assert.ok(stats.queuedMessages <= 1024);
                assert.equal(stats.rejected, 0);
                assert.equal(burst.at(-1), 64);
                t.diagnostic(mode + " frames received: " + burst.length + ", queue replacements: " + stats.replaced);
            }
        }
        // Host closes while b is still rendering.
        socket.close();
        assert.equal((await exit)[0], 0);
    });
}
