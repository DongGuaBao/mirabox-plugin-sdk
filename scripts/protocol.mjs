// The manifests describe SDK bindings, not a promise that every host version
// implements every command. Run in the SDK checkout (no build or npm deps needed).
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8").replaceAll("\r\n", "\n");
const groups = { events: "接收事件", commands: "发送命令", capabilities: "注册与进阶能力" };
const platforms = ["node", "web", "cpp", "pi"];
const hosts = { streamdock: "StreamDock", craft: "Craft" };
const wire = row => row.wire ?? row.name;
const identifier = /^[a-zA-Z]\w*$/;

export function readCatalog() {
    return Object.fromEntries(Object.keys(groups).map(group => [group, JSON.parse(read("protocol/" + group + ".json"))]));
}

export function validate(catalog) {
    for (const group of Object.keys(groups)) {
        const rows = catalog[group];
        assert(Array.isArray(rows) && rows.length, group + " must contain entries");
        const names = new Set();
        const messages = new Set();
        for (const row of rows) {
            const key = group + "." + row.name;
            assert(typeof row.name === "string" && row.description?.trim(), key + " needs a name and description");
            assert(Array.isArray(row.hosts) && row.hosts.length && row.hosts.every(h => Object.hasOwn(hosts, h)) &&
                new Set(row.hosts).size === row.hosts.length, key + " has invalid hosts");
            assert(group === "events" ? Array.isArray(row.aliases ?? []) : row.aliases === undefined, key + " invalid aliases");
            for (const name of [row.name, ...(row.aliases ?? [])]) {
                assert(identifier.test(name) && !names.has(name), key + " duplicate or invalid name " + name);
                names.add(name);
            }
            if (group === "commands") {
                assert(["binary", "json"].includes(row.transport) && identifier.test(wire(row)), key + " invalid transport or wire");
                const id = row.transport + "/" + wire(row);
                assert(!messages.has(id), key + " duplicate command " + id);
                messages.add(id);
            } else assert(!row.transport && !row.wire, key + " unexpected command metadata");
            const entries = Object.entries(row.bindings);
            assert(entries.length, key + " missing bindings");
            for (const [platform, api] of entries) {
                const regex = platform === "cpp" ? /^(Action|Plugin|FrameSink)::\w+$/ :
                    platform === "pi" ? /^(Property\.\w+|getCraftQtChannel)$/ : /^(Action|Plugin)\.\w+$/;
                assert(platforms.includes(platform) && regex.test(api), key + " invalid binding " + platform + " " + api);
            }
            if (group !== "capabilities") {
                const piOnly = row.name === (group === "events" ? "sendToPropertyInspector" : "sendToPlugin");
                if (!piOnly) for (const p of ["node", "web", "cpp"]) assert(row.bindings[p], key + " missing " + p);
                else assert(row.bindings.pi && entries.length === 1, key + " must target the PI");
            }
        }
    }
}

const captures = (text, pattern) => new Set([...text.matchAll(pattern)].map(m => m[1]));
function compare(label, expected, actual) {
    const missing = [...expected].filter(name => !actual.has(name));
    const extra = [...actual].filter(name => !expected.has(name));
    assert(!missing.length && !extra.length, label + " missing [" + missing + "], unlisted [" + extra + "]");
}

// Inspect declarations and dispatch/send sites separately. This deliberately
// does not replace the host replay tests for payloads, timing and native builds.
export function checkBindings(catalog, source = read) {
    const src = path => source("src/" + path).replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");
    const action = src("core/action.ts");
    const plugin = src("core/base-plugin.ts");
    const pi = src("web/property.ts");
    const types = src("types.ts");
    const cpp = src("cpp/mirabox.hpp");
    const dispatch = src("cpp/mirabox.cpp");
    const impl = [dispatch, src("cpp/render.cpp"), src("cpp/commands.cpp"), src("cpp/rpc.cpp")].join("\n");
    const ts = { pi: { Property: pi } };
    for (const platform of ["node", "web"]) {
        const entry = src(platform + "/plugin.ts");
        assert.match(entry, /export class Plugin extends BasePlugin/);
        assert.match(entry, /this\.handleHostMessage\(/);
        const exported = src(platform + "/index.ts");
        for (const name of ["Plugin", "Action"]) {
            assert.match(exported, new RegExp("export\\s*\\{[^}]*\\b" + name + "\\b[^}]*\\}\\s*from\\s*['\"]\\./plugin['\"]"));
        }
        ts[platform] = { Action: action, Plugin: plugin + "\n" + entry };
    }
    const rows = Object.values(catalog).flat();
    for (const row of rows) {
        for (const [platform, api] of Object.entries(row.bindings)) {
            const [owner, name] = api.split(/::|\./);
            const label = row.name + " missing " + platform + " " + api;
            if (platform === "cpp") {
                const body = cpp.split("class " + owner + " {")[1]?.split("\n};")[0].split("public:")[1] ?? "";
                const field = new RegExp("EventHandler [^;]*\\b" + name + "\\b[^;]*;").test(body);
                const decl = body.match(new RegExp("\\b" + name + "\\s*\\([^;]*?\\)[^;{}]*([;{])"));
                assert(field || decl, label);
                if (decl?.[1] === ";") assert(impl.includes(api + "("), label + " implementation");
            } else if (api === "getCraftQtChannel") {
                assert.match(pi, /export\s*\{[^}]*\bgetCraftQtChannel\b/, label);
            } else {
                const signature = new RegExp("^    (?:(?:public|static|async|override) )*" + name + "\\??\\s*(?:<|\\(|:)", "m");
                assert(signature.test(ts[platform][owner]), label);
            }
        }
    }

    const events = catalog.events;
    const commands = catalog.commands;
    const names = rows => new Set(rows.map(wire));
    // Include every literal in a union of wire names, not only the first alias.
    const eventTypes = captures(types, /\bEvent(?:Plugin|Action)(?:WithPayload)?<\s*(["']\w+["'](?:\s*\|\s*["']\w+["'])*)/g);
    const allNames = rows => new Set(rows.flatMap(row => [row.name, ...(row.aliases ?? [])]));
    compare("StreamDockEvents", allNames(events), captures([...eventTypes].join(" "), /["'](\w+)["']/g));
    const typeCommands = captures(types, /\bCommand(?:Plugin|Action)(?:WithPayload)?<\s*["'](\w+)["']/g);
    compare("StreamDockCommands", names(commands), typeCommands);
    const backend = events.filter(row => row.bindings.cpp);
    const cppEvents = captures(dispatch, /(?:event\s*==\s*|\{(?="\w+",\s*&Plugin::))"(\w+)"/g);
    compare("C++ event dispatch", allNames(backend), cppEvents);
    for (const row of backend) {
        const handler = row.bindings.cpp.split("::")[1];
        assert(new RegExp("(?:&Action::|action\\.|removed->)" + handler + "\\b").test(dispatch), row.name + " missing C++ hook");
        if (row.aliases) for (const name of [row.name, ...row.aliases]) {
            assert(plugin.includes('"' + name + '"'), "missing TS alias dispatch " + name);
        }
    }
    for (const [owner, text] of [["Action", action], ["Plugin", plugin]]) {
        const hooks = backend.map(row => row.bindings.node).filter(api => api.startsWith(owner + "."));
        compare("TS " + owner + " hooks", new Set(hooks.map(api => api.split(".")[1])),
            captures(text, /^    ([a-zA-Z]\w*)\?\(data: StreamDockEvents\./gm));
    }
    compare("PI event dispatch", names(events.filter(row => row.bindings.pi)), captures(pi, /data\.event\s*===\s*["'](\w+)["']/g));
    const jsonEvents = /\bevent\s*:\s*["'](\w+)["']/g;
    const outgoing = names(commands.filter(row => row.bindings.node));
    compare("TS backend send", outgoing, captures(action + ts.node.Plugin + ts.web.Plugin, jsonEvents));
    compare("PI send", names(commands.filter(row => row.bindings.pi)), captures(pi, jsonEvents));
    compare("C++ send", outgoing, captures(impl, /(?:\{\s*"event"\s*,\s*|\bsend\(\s*)"(\w+)"/g));
    // JSON setImage and binary setImageBlob share a wire name, so comparing
    // only the flat set of names would silently accept a missing Blob path.
    const binary = commands.filter(row => row.transport === "binary");
    for (const row of binary) {
        const type = row.name[0].toUpperCase() + row.name.slice(1);
        assert.match(types, new RegExp("type\\s+" + type + "\\s*=\\s*CommandActionWithPayload<\\s*['\"]" + wire(row) + "['\"]"),
            "Missing binary command type " + type);
    }
    compare("TS binary commands", new Set(binary.map(row => row.name)),
        captures(plugin, /^    (?:async )?(\w+)\([^\n]*\{(?:(?!^    \})[\s\S])*?this\.sendBinaryImage\(/gm));
    compare("C++ binary wire names", names(binary),
        captures(impl, /\w+Header\s*=\s*Json\{\{\s*"event",\s*"(\w+)"/g));
    for (const row of commands.filter(row => row.bindings.node)) {
        const method = row.bindings.node.split(".")[1];
        const body = plugin.match(new RegExp("^    (?:async )?" + method + "\\([\\s\\S]*?^    \\}", "m"))?.[0];
        assert(body && captures(body, jsonEvents).has(wire(row)), "TS " + method + " must send " + wire(row));
    }
}

export function render(catalog) {
    const code = value => value ? "`" + value + "`" : "—";
    const lines = [
        "# 宿主协议与 SDK 接口矩阵", "",
        "由 `protocol/*.json` 生成。在 SDK 仓库运行 `npm run check:api` 核对实现，运行 `node scripts/protocol.mjs --write` 更新文档。", "",
        "接收和发送以各 SDK 入口为视角。适用宿主列列出已有开发文档和实现覆盖的用法，不保证所有宿主版本都提供同样的能力。横线表示该入口没有列出对应的专用接口。", "",
        "同名事件可以出现在两个方向。`setImageBlob` 使用 `setImage` 作为二进制头部的事件名。两种二进制图片的布局均为 4 字节大端 JSON 长度、UTF-8 JSON 和图像数据。", "",
    ];
    for (const [group, title] of Object.entries(groups)) {
        const rows = catalog[group];
        const header = [title, "适用宿主", "Node.js", "Web", "C++", "PI", "说明"];
        lines.push("## " + title + "（" + rows.length + "）", "",
            "| " + header.join(" | ") + " |", "| " + header.map(() => "---").join(" | ") + " |");
        for (const row of rows) {
            let name = code(row.name);
            for (const alias of row.aliases ?? []) name += "<br>兼容 " + code(alias);
            if (row.transport === "binary") name += "<br>二进制 " + code(wire(row));
            const fields = [name, row.hosts.map(h => hosts[h]).join("、"),
                ...platforms.map(platform => code(row.bindings[platform])), row.description];
            lines.push("| " + fields.join(" | ") + " |");
        }
        lines.push("");
    }
    return lines.join("\n");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const mode = process.argv[2] ?? "--check";
    assert(["--check", "--api", "--write"].includes(mode), "Expected --check, --api or --write");
    const catalog = readCatalog();
    validate(catalog);
    if (mode === "--api") checkBindings(catalog);
    else if (mode === "--write") writeFileSync(new URL("../docs/protocol-matrix.md", import.meta.url), render(catalog));
    else assert(read("docs/protocol-matrix.md") === render(catalog),
        "Protocol matrix out of date. Run node scripts/protocol.mjs --write");
    console.log("Protocol " + mode + " OK: " + Object.entries(catalog).map(([k, rows]) => rows.length + " " + k).join(", "));
}
