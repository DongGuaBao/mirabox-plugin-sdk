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
    assert.ok(merged.dependencies["mirabox-plugin-sdk"]);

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
