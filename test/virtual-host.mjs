// Real CEF/Qt engines are optional Windows tools, separate from SDK loopback tests.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const root = fileURLToPath(new URL("../", import.meta.url));
const host = resolve(process.env.MIRABOX_HOST_DIR || join(root, "../host"));
const template = join(root, "template");
for (const file of ["tests/verify-plugin.mjs", "bin/mirabox-host-cef.exe", "bin/mirabox-host-qt.exe"]) {
    if (!existsSync(join(host, file))) throw new Error("请将 MIRABOX_HOST_DIR 指向已构建的 Windows 虚拟宿主目录，缺少 " + file);
}
if (!existsSync(join(template, "node_modules/mirabox-plugin-sdk/package.json"))) {
    throw new Error("请先运行 npm run install:template");
}
const output = mkdtempSync(join(tmpdir(), "mirabox-verify-"));
try {
    for (const [backend, entry] of [["node", "plugin/index.js"], ["web", "index.html"], ["cpp", "plugin/plugin.exe"]]) {
        for (const [target, suffix] of [["streamdock", "sdPlugin"], ["craft", "mPanelPlugin"]]) {
            console.log("[verify] " + target + "/" + backend);
            const dir = join(output, backend);
            execFileSync(process.execPath, ["script/build.cjs", "-" + backend, "-" + target], {
                cwd: template, stdio: "inherit",
                env: { ...process.env, MIRABOX_PLUGIN_OUTPUT_DIR: dir },
            });
            const plugin = join(dir, "com.mirabox.streamdock.templates." + suffix);
            const manifest = JSON.parse(readFileSync(join(plugin, "manifest.json"), "utf8"));
            assert.equal(manifest.CodePath, entry);
            assert.ok(existsSync(join(plugin, entry)));
            const report = JSON.parse(execFileSync(process.execPath, ["tests/verify-plugin.mjs", plugin, "--json"], {
                cwd: host, encoding: "utf8", timeout: 120000,
            }));
            assert.equal(report.failed, 0);
            assert.equal(report.skipped, 0);
            assert.ok(report.passed > 0);
            console.log("[verify] " + target + "/" + backend + " passed " + report.passed + " checks");
        }
    }
} finally {
    rmSync(output, { recursive: true, force: true, maxRetries: 3, retryDelay: 500 });
}
