#!/usr/bin/env node
// mirabox-plugin-sdk CLI
//
//   mirabox-plugin-sdk copy-template <目录|.> [--force]
//
// 把包内自带的 template/ 复制到目标目录，作为新插件项目的起点。
//
// 支持复制到当前目录：如果目录里只有 package.json / package-lock.json /
// node_modules（npm init + npm install 之后的典型状态），会合并 package.json
// 而不是覆盖或删除。

import {
    appendFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const templateDir = join(packageRoot, "template");
const argv = process.argv.slice(2);
const command = argv[0];
const force = argv.includes("--force");
const targetArg = argv.slice(1).find(argument => !argument.startsWith("-"));

function usage() {
    console.log(`用法:
  mirabox-plugin-sdk copy-template <目录|.> [--force]
  mirabox-plugin-sdk inspect [目录] [--platform win32|darwin] [--craft|--streamdock]
  mirabox-plugin-sdk --help
  mirabox-plugin-sdk --version

例子:
  mkdir com.example.myplugin.sdPlugin
  cd com.example.myplugin.sdPlugin
  npm init -y
  npm install mirabox-plugin-sdk
  npx --no-install mirabox-plugin-sdk copy-template .
  npx --no-install mirabox-plugin-sdk inspect .

npm 无法获取 SDK 时，可将安装命令替换为 npm install github:DongGuaBao/mirabox-plugin-sdk#v4.1.1

目标目录可以是：
  - 不存在，或空目录；
  - 只包含 package.json、package-lock.json、node_modules
    （npm init + npm install 之后的状态）。此时会合并 package.json、保留 node_modules，
    不需要 --force；
  - 其它已有内容的目录需要 --force。--force 只覆盖同名文件，不会删除 node_modules。`);
}

if (command === "inspect") {
    const { runInspect } = await import("../template/script/inspect-project.mjs");
    runInspect(argv.slice(1));
} else copyTemplate();

function copyTemplate() {
    if (argv.includes("--help") || argv.includes("-h") || command === "help") {
        usage();
        process.exit(0);
    }
    if (argv.includes("--version") || argv.includes("-v")) {
        console.log(JSON.parse(readFileSync(join(packageRoot, "package.json"), "utf8")).version);
        process.exit(0);
    }
    if (command !== "copy-template") {
        usage();
        process.exit(command ? 1 : 0);
    }
    if (!targetArg) {
        console.error("缺少目标目录");
        usage();
        process.exit(1);
    }
    if (!existsSync(templateDir)) {
        console.error("包内缺少 template/，请重新安装 SDK");
        process.exit(1);
    }

    const target = resolve(targetArg);

    if (dirname(target) === target) {
        console.error("目标不能是磁盘根目录: " + target);
        process.exit(1);
    }
    if (target === packageRoot || target.startsWith(packageRoot + sep) || target === templateDir) {
        console.error("目标不能放在 SDK 包内部: " + target);
        process.exit(1);
    }

    // npm init + npm install 之后目录里只剩这些，视为“干净的空项目”。
    const installArtifacts = new Set(["package.json", "package-lock.json", "node_modules", ".git", ".gitignore", ".npmrc", ".DS_Store"]);
    if (existsSync(target)) {
        const entries = readdirSync(target);
        const fresh = entries.every(entry => installArtifacts.has(entry));
        if (entries.length > 0 && !fresh && !force) {
            console.error("目标目录已存在且非空: " + target + "\n换一个目录，或加 --force 覆盖同名文件");
            process.exit(1);
        }
    }
    mkdirSync(target, { recursive: true });

    cpSync(templateDir, target, {
        recursive: true,
        filter: source => {
            const rel = relative(templateDir, source);
            if (!rel) return true;
            const [top] = rel.split(sep);
            if (["node_modules", "build", "dist", "vendor"].includes(top)) return false;
            const name = rel.split(sep).at(-1);
            if (name === ".env") return false;
            // package.json 单独合并；lock 由目标目录自己的 npm install 生成。
            return name !== "package.json" && name !== "package-lock.json";
        },
    });

    // npm 打包会排除 .gitignore，模板以 gitignore 名字分发，复制后恢复为 .gitignore。
    const gitignore = join(target, "gitignore");
    if (existsSync(gitignore)) {
        const dotGitignore = join(target, ".gitignore");
        if (!existsSync(dotGitignore)) {
            renameSync(gitignore, dotGitignore);
        } else {
            // 目标已有 .gitignore：把模板里缺少的规则补进去，避免覆盖用户规则。
            const normalized = (text) => text.split(/\r?\n/).map(line => line.trim()).filter(line => line && !line.startsWith("#"));
            const rules = normalized(readFileSync(dotGitignore, "utf8"));
            const existing = new Set(rules);
            const negated = new Set(rules.filter(rule => rule.startsWith("!")).map(rule => rule.slice(1).replace(/\/$/, "")));
            const missing = normalized(readFileSync(gitignore, "utf8"))
                .filter(rule => !existing.has(rule) && !negated.has(rule.replace(/\/$/, "")));
            if (missing.length > 0) appendFileSync(dotGitignore, "\n# MiraBox template\n" + missing.join("\n") + "\n");
            unlinkSync(gitignore);
        }
    }

    // 合并 package.json：模板提供 scripts/依赖，保留项目自己的身份和已安装的 SDK 版本。
    const templatePackage = JSON.parse(readFileSync(join(templateDir, "package.json"), "utf8"));
    const packagePath = join(target, "package.json");
    const existing = existsSync(packagePath)
        ? JSON.parse(readFileSync(packagePath, "utf8"))
        : {};

    const merged = structuredClone(templatePackage);
    for (const key of ["name", "version", "description", "author", "license", "keywords", "homepage", "repository"]) {
        if (existing[key] !== undefined && existing[key] !== "") merged[key] = existing[key];
    }
    if (!existing.name) {
        // 没有 npm init 的目录：用目录名作为包名。
        const derived = target.split(/[\\/]/).at(-1).toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^[-.]+|[-.]+$/g, "");
        if (derived) merged.name = derived;
    }
    merged.dependencies = { ...templatePackage.dependencies };
    merged.devDependencies = { ...templatePackage.devDependencies };

    const installedSdk = existing.dependencies?.["mirabox-plugin-sdk"]
        ?? existing.devDependencies?.["mirabox-plugin-sdk"];
    if (installedSdk) {
        merged.dependencies["mirabox-plugin-sdk"] = installedSdk;
        delete merged.devDependencies["mirabox-plugin-sdk"];
    }
    for (const [name, version] of Object.entries(existing.dependencies ?? {})) {
        if (!(name in merged.dependencies)) merged.dependencies[name] = version;
    }
    for (const [name, version] of Object.entries(existing.devDependencies ?? {})) {
        if (!(name in merged.dependencies) && !(name in merged.devDependencies)) merged.devDependencies[name] = version;
    }
    writeFileSync(packagePath, JSON.stringify(merged, null, 4) + "\n");

    const name = target.split(/[\\/]/).at(-1);
    console.log(`模板已合并到: ${target}`);
    if (!/\.(sdPlugin|mPanelPlugin)$/.test(name)) {
        console.log("目录名建议以 .sdPlugin（StreamDock）或 .mPanelPlugin（Craft）结尾");
    }
    console.log(`
下一步:
  npm install
  # CodePath 自动选择后端，.js 为 Node.js，.html 为 Web，.exe 为 C++
  npm run build          # StreamDock
  npm run build:craft    # Craft
  npm run build:cpp      # 强制使用 C++，StreamDock
  npm run build:cpp:craft # 强制使用 C++，Craft

记得同步修改：
  - manifest.json 的 action UUID（注册名 = UUID 最后一段）
  - 所选后端的注册名，C++ 使用 regActionClass<Class>("<name>")
  - src/web/front/<name>.vue
  - language/*.json 的 action key`);
}
