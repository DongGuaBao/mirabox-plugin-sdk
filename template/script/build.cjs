const path = require("path");
const fs = require("fs");
const { execFileSync } = require("child_process");
const { resolveTarget, cppTarget } = require("./target.cjs");
const { checkTypes } = require("./typecheck.cjs");
const ROOT = path.resolve(__dirname, "..");
const BUILD = path.join(ROOT, "build");
const run = (command, args, options = {}) =>
    execFileSync(command, args, { cwd: ROOT, stdio: "inherit", ...options });

function buildCpp(stage, entry) {
    const build = path.join(BUILD, "cpp");
    run("cmake", ["-S", "src/cpp", "-B", build, ...cppTarget().cmakeArgs]);
    run("cmake", ["--build", build, "--config", "Release", "--parallel"]);
    run("cmake", ["--install", build, "--config", "Release", "--prefix", stage]);
    const binary = path.join(stage, cppTarget().CodePath);
    fs.mkdirSync(path.dirname(entry), { recursive: true });
    if (binary !== entry) fs.renameSync(binary, entry);
    if (process.platform === "darwin") fs.chmodSync(entry, 0o755);
}

function buildNode(entry, dev) {
    const dir = path.dirname(entry);
    fs.mkdirSync(dir, { recursive: true });
    const tsc = require.resolve("typescript/bin/tsc");
    const compiled = path.join(BUILD, "tsc_build/node/index.js");
    if (dev) {
        const launcher = `import { spawnSync, execFileSync } from "node:child_process";
const cwd = ${JSON.stringify(ROOT)};
execFileSync("node", [${JSON.stringify(tsc)}, "-p", "tsconfig.ncc.json"], { cwd, stdio: "inherit" });
const child = spawnSync("node", [${JSON.stringify(compiled)}, ...process.argv.slice(2), "-dev"], { cwd, stdio: "inherit", windowsHide: true });
process.exit(child.status ?? 1);`;
        fs.writeFileSync(entry, launcher);
        fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ type: "module" }));
        return;
    }
    const ncc = path.join(BUILD, "ncc_build");
    fs.rmSync(ncc, { recursive: true, force: true });
    run(process.execPath, [tsc, "-p", "tsconfig.ncc.json"]);
    run(process.execPath, [require.resolve("@vercel/ncc/dist/ncc/cli.js"), "build", "--no-cache", "-m", compiled, "-o", ncc]);
    fs.cpSync(ncc, dir, { recursive: true });
    const index = path.join(dir, "index.js");
    if (index !== entry) fs.renameSync(index, entry);
}

function copyNative(entry, compile) {
    const native = path.join(ROOT, "src/native");
    if (!fs.existsSync(native)) return;
    for (const item of fs.readdirSync(native, { withFileTypes: true })) {
        if (!item.isDirectory() || item.name === "shared") continue;
        const cwd = path.join(native, item.name);
        if (compile) run("node-gyp", ["configure", "build"], { cwd, shell: process.platform === "win32" });
        fs.cpSync(path.join(cwd, "build/Release"), path.join(path.dirname(entry), "build/Release"), {
            recursive: true, filter: file => file.endsWith(".node") || file.endsWith("Release"),
        });
    }
}

// Remove only unmodified files from our previous build. Keep runtime data and
// manually added files even when the backend changes.
function removeObsolete(previous, stage, installed) {
    if (!fs.existsSync(previous) || !fs.existsSync(installed)) return;
    for (const item of fs.readdirSync(previous, { withFileTypes: true })) {
        const before = path.join(previous, item.name);
        const next = path.join(stage, item.name);
        const dest = path.join(installed, item.name);
        const stat = fs.lstatSync(dest, { throwIfNoEntry: false });
        if (item.isDirectory() && stat?.isDirectory()) {
            removeObsolete(before, next, dest);
            if (!fs.existsSync(next) && !fs.readdirSync(dest).length) fs.rmdirSync(dest);
        } else if (item.isFile() && stat?.isFile() && !fs.existsSync(next) &&
            stat.size === fs.statSync(before).size && fs.readFileSync(before).equals(fs.readFileSync(dest))) {
            fs.unlinkSync(dest);
        }
    }
}

function build({ dev = false } = {}) {
    const { host, backend, buildNative, manifest, pluginName, pluginPath } = resolveTarget(process.argv, ROOT);
    console.log(`[build] ${host} / ${backend} → ${manifest.CodePath}`);
    if (backend === "node" && !fs.existsSync(path.join(ROOT, "src/node/index.ts"))) {
        throw new Error("CodePath 选择了 Node.js，但缺少 src/node/index.ts");
    }
    checkTypes(backend);
    const vite = path.join(path.dirname(require.resolve("vite/package.json")), "bin/vite.js");
    run(process.execPath, [vite, "build"], { env: { ...process.env, MIRABOX_BUILD_BACKEND: backend } });

    const stage = path.join(BUILD, "stage", host);
    const previous = path.join(BUILD, "packages", pluginName);
    const entry = path.join(stage, manifest.CodePath);
    fs.rmSync(stage, { recursive: true, force: true });
    fs.cpSync(path.join(BUILD, "vite_build"), stage, { recursive: true });
    if (backend === "cpp") buildCpp(stage, entry);
    if (backend === "node") {
        buildNode(entry, dev);
        copyNative(entry, buildNative);
    }
    if (backend === "web" && !fs.existsSync(entry)) {
        fs.mkdirSync(path.dirname(entry), { recursive: true });
        fs.copyFileSync(path.join(stage, "index.html"), entry);
    }
    const languages = path.join(ROOT, "language");
    if (fs.existsSync(languages)) fs.cpSync(languages, stage, { recursive: true });
    if (!fs.statSync(entry).isFile() || !fs.statSync(entry).size) throw new Error("入口文件无效: " + manifest.CodePath);
    fs.writeFileSync(path.join(stage, "manifest.json"), JSON.stringify(manifest, null, 2));
    fs.mkdirSync(path.dirname(previous), { recursive: true });
    if (path.resolve(pluginPath) !== previous) {
        fs.cpSync(stage, pluginPath, { recursive: true });
        removeObsolete(previous, stage, pluginPath);
    }
    fs.rmSync(previous, { recursive: true, force: true });
    fs.renameSync(stage, previous);
    console.log(`[build] 已打包 ${previous}\n[build] 已安装 ${pluginPath}`);
}

if (require.main === module) build();
module.exports = { build };
