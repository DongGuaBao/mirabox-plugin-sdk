// Read data only. Inspecting a plugin never imports its code or runs its build scripts.
import { existsSync, readFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import backendRules from "./backend.cjs";

const sdkName = "mirabox-plugin-sdk";
const sdkFolder = "node_modules/" + sdkName;
const sources = { node: "src/node/index.ts", web: "src/web/backend", cpp: "src/cpp/main.cpp" };

export function inspectProject(directory, flags = [], platform = process.platform) {
    const root = resolve(directory);
    const has = file => existsSync(join(root, file));
    const read = file => {
        try { return JSON.parse(readFileSync(join(root, file), "utf8").replace(/^\uFEFF/, "")); }
        catch (error) { throw new Error(file + " 读取失败 (" + (error.code ?? "JSON 格式错误") + ")"); }
    };
    const manifest = read("manifest.json");
    if (!manifest || Array.isArray(manifest) || typeof manifest !== "object" || !Array.isArray(manifest.Actions)) {
        throw new Error("manifest.json 必须包含 Actions 数组");
    }
    const { backend, codePath } = backendRules.resolveBackend(manifest, flags, platform);
    const explicit = flags.some(flag => /^--?(craft|streamdock)$/.test(flag));
    const suffix = basename(root).toLowerCase();
    const host = explicit ? backendRules.resolveHost(flags)
        : suffix.endsWith(".mpanelplugin") ? "craft" : suffix.endsWith(".sdplugin") ? "streamdock" : null;
    const metadata = has(sdkFolder + "/package.json") ? read(sdkFolder + "/package.json") : null;
    const installed = metadata?.name === sdkName;
    const version = installed && typeof metadata.version === "string" ? metadata.version : null;
    const warnings = [];
    const actions = manifest.Actions.map(action => {
        const uuid = typeof action?.UUID === "string" ? action.UUID : "";
        if (!uuid) warnings.push("Action 缺少 UUID");
        return { uuid, name: uuid.split(".").at(-1) };
    });
    const source = sources[backend];
    const header = sdkFolder + "/src/cpp/mirabox.hpp";
    const inspector = has("src/web/front") && has("src/web/front.vue") ? "src/web/front" : null;
    if (!installed && has("package.json")) warnings.push("未在项目 node_modules 中找到 SDK，请核对项目依赖");
    if (!has(source) && !has(codePath)) warnings.push("未找到模板源码入口或已打包入口，请检查项目实际结构");
    if (backend === "cpp" && installed && !has(header)) warnings.push("当前安装的 SDK 不包含 C++ 头文件");
    if (host === "craft" && manifest.Actions.some(action => {
        const size = action?.Settings?.ActionGeometry;
        return !(Number(size?.width) > 0 && Number(size?.height) > 0);
    })) warnings.push("请检查 Craft 各 Action 的 Settings.ActionGeometry 尺寸");
    return {
        sdk: { name: sdkName, version, installed },
        platform, host, hostSource: explicit ? "argument" : host ? "directory" : null,
        backend, codePath, propertyInspector: inspector ? "vue" : null, actions,
        entries: {
            backend: has(source) ? source : has(codePath) ? codePath : null,
            inspector,
            sdkHeader: backend === "cpp" && has(header) ? header : null,
        },
        warnings,
    };
}

export function runInspect(argv) {
    try {
        let platform = process.platform, directory;
        const flags = [];
        for (let i = 0; i < argv.length; ++i) {
            const arg = argv[i];
            if (arg === "--help" || arg === "-h") {
                console.log("inspect [目录] [--platform win32|darwin] [--craft|--streamdock] [--cpp|--node|--web]");
                return;
            }
            if (arg === "--platform" || arg.startsWith("--platform=")) {
                platform = arg === "--platform" ? argv[++i] : arg.slice("--platform=".length);
                if (!["win32", "darwin"].includes(platform)) throw new Error("--platform 仅支持 win32 或 darwin");
            } else if (/^--?(craft|streamdock|node|web|cpp|native)$/.test(arg)) flags.push(arg);
            else if (arg.startsWith("-") || directory !== undefined) throw new Error("未知参数: " + arg);
            else directory = arg;
        }
        console.log(JSON.stringify(inspectProject(directory ?? ".", flags, platform), null, 2));
    } catch (error) {
        console.error("[inspect] " + error.message);
        process.exitCode = 1;
    }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) runInspect(process.argv.slice(2));
