// CLI：--help / --version，以及“刚 npm init/install 的目录无需 --force”。

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "bin", "cli.mjs");
const run = (args, cwd) => spawnSync(process.execPath, [cli, ...args], { cwd, encoding: "utf8" });

let result = run(["--help"]);
assert.equal(result.status, 0, result.stderr);
assert.match(result.stdout, /copy-template/);

result = run(["--version"]);
assert.equal(result.status, 0, result.stderr);
assert.match(result.stdout.trim(), /^\d+\.\d+\.\d+/);

const temporary = mkdtempSync(join(tmpdir(), "mirabox-cli-"));
try {
    // npm init + npm install 之后的目录：不需要 --force。
    const fresh = join(temporary, "com.example.test.sdPlugin");
    mkdirSync(fresh);
    writeFileSync(join(fresh, "package.json"), JSON.stringify({ name: "com.example.test.sdplugin", version: "1.0.0", private: true }));
    mkdirSync(join(fresh, "node_modules"));

    result = run(["copy-template", "."], fresh);
    assert.equal(result.status, 0, result.stderr);
    assert.ok(existsSync(join(fresh, "manifest.json")));
    assert.ok(existsSync(join(fresh, "node_modules")), "node_modules must be preserved");
    assert.ok(existsSync(join(fresh, ".gitignore")), "template gitignore must become .gitignore");
    assert.ok(!existsSync(join(fresh, "gitignore")), "shipped gitignore must be renamed");
    const merged = JSON.parse(readFileSync(join(fresh, "package.json"), "utf8"));
    assert.equal(merged.name, "com.example.test.sdplugin");
    assert.equal(typeof merged.scripts?.build, "string");
    assert.match(merged.scripts["build:cpp"], /build\.cjs -cpp$/);
    assert.match(merged.scripts["build:cpp:craft"], /build\.cjs -cpp -craft$/);
    assert.ok(existsSync(join(fresh, "src/cpp/main.cpp")));
    assert.ok(existsSync(join(fresh, "src/cpp/CMakeLists.txt")));
    const { resolveTarget, cppTarget, resolveBackend } = await import("../template/script/target.cjs");
    for (const file of ["src/web/backend.ts", "tsconfig.pi.json", "script/typecheck.cjs"]) {
        assert.ok(existsSync(join(fresh, file)), file);
    }
    for (const [entry, backend] of [["plugin/index.js", "node"], ["custom.JS", "node"],
        ["index.html", "web"], ["custom.HTML", "web"], ["bin/tool.EXE", "cpp"]]) {
        assert.equal(resolveBackend({ CodePath: entry }, ["-craft"], "win32").backend, backend);
    }
    const split = { CodePath: "index.html", CodePathWin: "bin\\tool.exe", CodePathMac: "bin/tool" };
    assert.equal(resolveBackend(split, [], "win32").codePath, "bin/tool.exe");
    assert.equal(resolveBackend(split, [], "darwin").backend, "cpp");
    assert.equal(resolveBackend({ CodePath: "Ui.HTML" }, [], "win32").codePath, "Ui.html");
    assert.equal(resolveBackend({ CodePath: "Bin/Runner.Exe" }, [], "win32").codePath, "Bin/Runner.exe");
    assert.equal(resolveBackend({ CodePath: "bin/engine.exe" }, [], "darwin").codePath, "bin/engine");
    assert.equal(resolveBackend({ CodePath: "plugin/plugin" }, [], "win32").codePath, "plugin/plugin.exe");
    assert.equal(resolveBackend(split, ["-web"], "win32").codePath, "index.html");
    assert.equal(resolveBackend(split, ["-node"], "darwin").codePath, "plugin/index.js");
    assert.throws(() => resolveBackend(split, ["-cpp", "-web"]), /-cpp/);
    assert.throws(() => resolveBackend({ CodePath: "index.html" }, ["-native"]), /native/);
    for (const entry of [undefined, "", "unknown.ts", "/absolute.js", "..\\outside.js", "D:/other.html"]) {
        assert.throws(() => resolveBackend({ CodePath: entry }), /CodePath/);
    }
    assert.deepEqual(cppTarget("win32"), {
        CodePath: "plugin/plugin.exe",
        OS: [{ Platform: "windows", MinimumVersion: "10" }],
        cmakeArgs: ["-A", "x64"],
    });
    const mac = cppTarget("darwin");
    assert.equal(mac.CodePath, "plugin/plugin");
    assert.deepEqual(mac.OS, [{ Platform: "mac", MinimumVersion: "11.0" }]);
    assert.ok(mac.cmakeArgs.includes("-DCMAKE_OSX_ARCHITECTURES=arm64;x86_64"));
    assert.ok(mac.cmakeArgs.includes("-DCMAKE_OSX_DEPLOYMENT_TARGET=11.0"));
    assert.throws(() => cppTarget("linux"), /C\+\+/);
    if (["win32", "darwin"].includes(process.platform)) {
        assert.equal(resolveTarget([], fresh).manifest.CodePath, "plugin/index.js");
        for (const craft of [false, true]) {
            const { manifest, pluginName } = resolveTarget(craft ? ["-cpp", "-craft"] : ["-cpp"], fresh);
            assert.equal(manifest.CodePath, cppTarget().CodePath);
            assert.ok(!("Nodejs" in manifest));
            assert.deepEqual(manifest.OS, cppTarget().OS);
            assert.equal(manifest.SDKVersion, craft ? 1 : 3);
            if (craft) assert.deepEqual(manifest.Actions[0].Controllers, ["SecondaryScreen"]);
            assert.ok(pluginName.endsWith(craft ? ".mPanelPlugin" : ".sdPlugin"));
        }
        assert.throws(() => resolveTarget(["-cpp", "-native"], fresh), /-cpp/);
        const file = join(fresh, "manifest.json");
        const source = JSON.parse(readFileSync(file, "utf8"));
        for (const [CodePath, backend] of [["index.html", "web"], ["plugin/plugin.exe", "cpp"]]) {
            const raw = JSON.stringify({ ...source, CodePath });
            writeFileSync(file, raw);
            const target = resolveTarget(["-craft"], fresh);
            assert.equal(target.backend, backend);
            assert.equal(target.manifest.CodePath, backend === "web" ? CodePath : cppTarget().CodePath);
            assert.ok(!("Nodejs" in target.manifest));
            assert.equal(readFileSync(file, "utf8"), raw);
        }
        writeFileSync(file, JSON.stringify(source));
    }
    assert.ok(merged.dependencies["mirabox-plugin-sdk"]);
    assert.equal(merged.dependencies["mirabox-plugin-sdk"], "github:DongGuaBao/mirabox-plugin-sdk");
    const inspect = (...args) => run(["inspect", fresh, ...args], temporary);
    const options = ["--craft", "--cpp", "--platform", "darwin"];
    const selected = inspect(...options);
    assert.equal(selected.status, 0, selected.stderr);
    const project = JSON.parse(selected.stdout);
    assert.equal(project.host, "craft");
    assert.equal(project.hostSource, "argument");
    assert.equal(project.backend, "cpp");
    assert.equal(project.codePath, "plugin/plugin");
    assert.equal(project.entries.backend, "src/cpp/main.cpp");
    assert.equal(project.sdk.installed, false);
    assert.equal(project.propertyInspector, "vue");
    assert.equal(project.actions[0].name, "action1");
    assert.equal(JSON.parse(inspect().stdout).host, "streamdock");
    for (const flags of [["--craft", "--streamdock"], ["--platform", "other"], ["--typo"]]) {
        assert.notEqual(inspect(...flags).status, 0);
    }
    const manifestPath = join(fresh, "manifest.json");
    const sample = JSON.parse(readFileSync(manifestPath, "utf8"));
    sample.CodePathMac = "app/index.html";
    sample.Actions[0].Settings.privateValue = "do-not-print";
    writeFileSync(manifestPath, JSON.stringify(sample));
    writeFileSync(join(fresh, "script/target.cjs"), 'throw Error("inspection must not load project code")');
    const web = inspect("--platform=darwin");
    assert.equal(JSON.parse(web.stdout).backend, "web");
    assert.doesNotMatch(web.stdout, /do-not-print/);
    const local = spawnSync(process.execPath, ["script/inspect-project.mjs", ".", ...options], { cwd: fresh, encoding: "utf8" });
    assert.deepEqual(JSON.parse(local.stdout), project);

    // 已有 .gitignore 时追加模板规则，不覆盖用户规则；尊重已有取反规则。
    const withIgnore = join(temporary, "with-ignore");
    mkdirSync(withIgnore);
    writeFileSync(join(withIgnore, ".gitignore"), ".env\r\n!build\r\n");
    result = run(["copy-template", "."], withIgnore);
    assert.equal(result.status, 0, result.stderr);
    const ignore = readFileSync(join(withIgnore, ".gitignore"), "utf8");
    assert.match(ignore, /\.env/);
    assert.match(ignore, /!build/);
    assert.doesNotMatch(ignore, /^build\/$/m);
    assert.match(ignore, /node_modules\//);
    assert.ok(!existsSync(join(withIgnore, "gitignore")));
    const derived = JSON.parse(readFileSync(join(withIgnore, "package.json"), "utf8"));
    assert.equal(derived.name, "with-ignore");
    assert.equal(JSON.parse(run(["inspect", withIgnore]).stdout).host, null);
    derived.dependencies["mirabox-plugin-sdk"] = "github:example/sdk#2026.12";
    writeFileSync(join(withIgnore, "package.json"), JSON.stringify(derived));
    assert.equal(run(["copy-template", ".", "--force"], withIgnore).status, 0);
    assert.equal(JSON.parse(readFileSync(join(withIgnore, "package.json"), "utf8")).dependencies["mirabox-plugin-sdk"],
        "github:example/sdk#2026.12");

    // 已有其它内容的目录：默认拒绝。
    const busy = join(temporary, "busy");
    mkdirSync(busy);
    writeFileSync(join(busy, "keep.txt"), "keep");
    result = run(["copy-template", "."], busy);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /--force/);

    // --force 覆盖模板文件，但保留其它文件。
    result = run(["copy-template", ".", "--force"], busy);
    assert.equal(result.status, 0, result.stderr);
    assert.ok(existsSync(join(busy, "manifest.json")));
    assert.ok(existsSync(join(busy, "keep.txt")), "unrelated files must survive --force");
} finally {
    rmSync(temporary, { recursive: true, force: true });
}

console.log("cli tests passed");
