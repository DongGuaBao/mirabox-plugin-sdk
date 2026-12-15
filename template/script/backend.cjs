// Pure selection logic shared by builds, the SDK CLI and the standalone Skill.
const path = require("node:path");

/** 从命令行参数解析目标宿主，默认 streamdock。 */
function resolveHost(argv = process.argv) {
    const wantCraft = argv.some((a) => a === "-craft" || a === "--craft");
    const wantStreamDock = argv.some((a) => a === "-streamdock" || a === "--streamdock");
    if (wantCraft && wantStreamDock) {
        throw new Error("不能同时指定 -streamdock 和 -craft，请分两次构建");
    }
    return wantCraft ? "craft" : "streamdock";
}

// 编译器参数与输出 manifest 必须描述同一个原生可执行文件。
function cppTarget(platform = process.platform) {
    if (platform === "win32") return {
        CodePath: "plugin/plugin.exe",
        OS: [{ Platform: "windows", MinimumVersion: "10" }],
        cmakeArgs: ["-A", "x64"],
    };
    if (platform === "darwin") return {
        CodePath: "plugin/plugin",
        OS: [{ Platform: "mac", MinimumVersion: "11.0" }],
        cmakeArgs: ["-DCMAKE_BUILD_TYPE=Release", "-DCMAKE_OSX_DEPLOYMENT_TARGET=11.0", "-DCMAKE_OSX_ARCHITECTURES=arm64;x86_64"],
    };
    throw new Error("C++ 后端需要 Windows (MSVC) 或 macOS (Xcode 命令行工具)");
}

// A platform-specific entry takes precedence over the common CodePath.
function resolveBackend(manifest, argv = [], platform = process.platform) {
    const has = (name) => argv.includes("-" + name) || argv.includes("--" + name);
    if (has("cpp") && (has("node") || has("web") || has("native"))) {
        throw new Error("-cpp 已包含属性页构建，请单独使用");
    }
    const platformKey = platform === "darwin" ? "CodePathMac" : platform === "win32" ? "CodePathWin" : null;
    const raw = (platformKey && manifest[platformKey]) || manifest.CodePath;
    const entry = typeof raw === "string" ? raw.trim().replaceAll("\\", "/").replace(/^\.\/+/, "") : "";
    if (entry && (entry.split("/").some(part => !part || part === ".." || part === ".") || /[:\0]/.test(entry))) {
        throw new Error("CodePath 必须是插件目录内的相对路径: " + entry);
    }
    const ext = path.posix.extname(entry).toLowerCase();
    const inferred = ext === ".js" ? "node" : ext === ".html" ? "web" :
        ext === ".exe" || (entry && !ext && (platform === "darwin" || entry === "plugin/plugin")) ? "cpp" : null;
    // Historical -node -web means Node with its PI.
    const backend = has("cpp") ? "cpp" : has("node") ? "node" : has("web") ? "web" : inferred;
    if (!backend) throw new Error("无法从 CodePath 判断后端: " + (entry || "(空)") + "，请使用 .js、.html 或 .exe");
    if (has("native") && backend !== "node") throw new Error("-native 仅用于 Node.js 后端");
    // Some hosts compare suffixes case-sensitively even on Windows.
    const normalized = ext ? entry.slice(0, -ext.length) + ext : entry;
    let codePath = backend === inferred ? normalized :
        backend === "node" ? "plugin/index.js" : backend === "web" ? "index.html" : cppTarget(platform).CodePath;
    if (backend === "cpp") {
        if (platform === "darwin") codePath = codePath.replace(/\.exe$/i, "");
        if (platform === "win32" && !/\.exe$/i.test(codePath)) codePath += ".exe";
    }
    return { backend, codePath, buildNative: has("native") };
}

module.exports = { resolveHost, resolveBackend, cppTarget };
