// 生成可分发的独立模板：把 workspace 里的 SDK 打成 tgz，放进模板的 vendor/，
// 并把依赖从 file:../../packages/sdk 改写成 file:vendor/<tgz>。
//
// 输出：dist/template/base
// 用法：npm run package:template [-- --lock]
//   --lock  额外在输出目录生成 package-lock.json（需要联网）

import { execSync } from "node:child_process";
import {
    copyFileSync, cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const sdkDir = join(root, "packages", "sdk");
const templateDir = join(root, "templates", "base");
const outputRoot = join(root, "dist", "template");
const outputDir = join(outputRoot, "base");
const packDir = join(outputRoot, ".pack");
const withLock = process.argv.includes("--lock");

const version = JSON.parse(readFileSync(join(sdkDir, "package.json"), "utf8")).version;
const tarball = `mirabox-plugin-sdk-${version}.tgz`;

rmSync(outputDir, { recursive: true, force: true });
rmSync(packDir, { recursive: true, force: true });
mkdirSync(packDir, { recursive: true });

/** Windows 上 npm 是 npm.cmd，execFileSync 会 EINVAL；统一走 cmd 并加引号。 */
function runNpm(args, cwd) {
    execSync(`npm ${args.map(arg => `"${arg}"`).join(" ")}`, { cwd, stdio: "inherit", shell: "cmd.exe" });
}

// npm pack 会先跑 prepare（构建 dist），所以这里拿到的总是当前源码的产物。
runNpm(["pack", "--pack-destination", packDir], sdkDir);

const excluded = new Set(["node_modules", "build", "dist", "vendor", ".git"]);
cpSync(templateDir, outputDir, {
    recursive: true,
    filter: source => {
        const rel = relative(templateDir, source);
        if (!rel) return true;
        const [top] = rel.split(sep);
        if (excluded.has(top)) return false;
        const name = rel.split(sep).at(-1);
        return name !== ".env";
    },
});

const vendorDir = join(outputDir, "vendor");
mkdirSync(vendorDir, { recursive: true });
copyFileSync(join(packDir, tarball), join(vendorDir, tarball));

const packagePath = join(outputDir, "package.json");
const packageJson = JSON.parse(readFileSync(packagePath, "utf8"));
packageJson.dependencies["mirabox-plugin-sdk"] = `file:vendor/${tarball}`;
writeFileSync(packagePath, JSON.stringify(packageJson, null, 4) + "\n");

writeFileSync(join(outputDir, "TEMPLATE.md"), [
    "# 插件模板",
    "",
    "1. 把本目录复制成 `com.example.myplugin.sdPlugin`（Craft 用 `.mPanelPlugin`）",
    "2. `npm install`",
    "3. `npm run build` / `npm run build:craft`",
    "",
    `SDK：\`vendor/${tarball}\``,
    "",
].join("\n"));

if (withLock) {
    runNpm(["install", "--package-lock-only", "--ignore-scripts", "--no-audit", "--no-fund"], outputDir);
}

function count(directory) {
    return readdirSync(directory, { withFileTypes: true })
        .reduce((total, entry) => total + (entry.isDirectory() ? count(join(directory, entry.name)) : 1), 0);
}
console.log(`template ready: ${outputDir} (${count(outputDir)} files, SDK ${tarball})`);
