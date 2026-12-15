import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { on, once } from "node:events";
import { test } from "node:test";
import { WebSocketServer } from "ws";

const executable = process.argv[2];
const uuid = "com.example.test";
const device = "device1";
const action = uuid + ".commands";
const log = message => ({ event: "logMessage", payload: { message } });
const title = (context, title) => ({ event: "setTitle", context, payload: { target: 0, title } });

for (const craft of [false, true]) {
    test(craft ? "Craft light commands" : "StreamDock commands and events", { timeout: 15000 }, async t => {
        const server = new WebSocketServer({ host: "127.0.0.1", port: 0 });
        t.after(() => {
            for (const socket of server.clients) socket.terminate();
            server.close();
        });
        await once(server, "listening");
        const connection = once(server, "connection", { signal: t.signal });
        const child = spawn(executable, [
            "-port", String(server.address().port), "-pluginUUID", uuid, "-registerEvent", "registerPlugin",
            "-info", JSON.stringify({ application: { version: craft ? "5.1" : "3.10" } }),
        ], { windowsHide: true });
        t.after(() => { if (child.exitCode === null) child.kill(); });
        const exit = once(child, "exit");
        const [socket] = await connection;
        const incoming = on(socket, "message", { signal: t.signal });
        const send = message => socket.send(JSON.stringify(message));
        const receive = async () => JSON.parse((await incoming.next()).value[0].toString());
        const expect = async message => assert.deepEqual(await receive(), message);
        const broadcast = async text => {
            const responses = [await receive(), await receive()];
            responses.sort((a, b) => a.context.localeCompare(b.context));
            assert.deepEqual(responses, [title("a", text), title("b", text)]);
        };
        await expect({ event: "registerPlugin", uuid });
        await expect(craft ? { event: "getGlobalSettings" } : { event: "getGlobalSettings", context: uuid });
        for (const context of ["a", "b"]) {
            send({ event: "willAppear", context, device, action, payload: { settings: { count: 1, keep: true } } });
        }
        send({ event: "sendToPlugin", action, context: "a", payload: {} });
        await expect({ event: "setSettings", context: "a", payload: { count: 2, keep: true } });
        if (craft) {
            await expect({ event: "lightControl", payload: { active: true, effectStyle: "glow", effectOpacity: 0.6 } });
            await expect({ event: "lightControl", payload: { active: false } });
            await expect({ event: "showOk", context: "a" });
        } else {
            await expect({ event: "getSettings", context: "a" });
            await expect({ event: "getSettings", context: uuid });
            await expect(log("日志"));
            await expect({ event: "openUrl", payload: { url: "https://example.com/" } });
            await expect({ event: "switchToProfile", context: uuid, device, payload: { profile: "Demo", page: 1 } });
            await expect({ event: "switchToProfile", context: uuid, device, payload: {} });
            await expect({ event: "setBackground", device, payload: { image: "demo", clearIcon: true } });
            await expect({ event: "stopBackground", device, payload: { clearIcon: true } });
            await expect({ event: "registrationScreenSaverEvent", device, context: "a" });
            await expect({ event: "triggerKey", context: "a", payload: { keyList: [{ key: 179, downUp: 1 }] } });
            await expect(title("a", "invalid-key"));
            await expect({ event: "showOk", context: "a" });

            send({ event: "deviceDidConnect", device });
            await expect(log("online"));
            await broadcast("connected");
            send({ event: "deviceDidDisconnect", device, context: null });
            await expect(log("offline"));
            await broadcast("disconnected");
            send({ event: "systemDidWakeUp" });
            await broadcast("systemDidWakeUp");
            for (const event of ["applicationDidLaunch", "applicationDidTerminate", "keyDownCord", "keyUpCord",
                "lockScreen", "unLockScreen"]) {
                send({ event, device });
                await expect(log(event));
                await broadcast(event);
            }
            send({ event: "unRegistrationScreenSaver", context: "b" });
            await expect(title("b", "screensaver"));
            for (const event of ["propertyInspectorDidDisappear", "propertyInspectorDisappear"]) {
                send({ event, context: "b" });
                await expect(title("b", "pi-hidden"));
            }
            send({ event: "stopBackground", context: "a" });
            await expect(log("stopped"));
            await expect(title("a", "stop"));
        }
        send({ event: "didReceiveGlobalSettings", context: craft ? undefined : uuid, payload: { settings: { label: "全局" } } });
        await expect(log("全局"));
        await broadcast("全局");
        socket.close();
        assert.equal((await exit)[0], 0);
    });
}
