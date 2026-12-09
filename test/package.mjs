import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
// TypeScript 7 的 exports 不暴露 bin/tsc，先定位包目录再拼 bin。
const tsc = join(dirname(require.resolve("typescript/package.json")), "bin", "tsc");

const root = fileURLToPath(new URL("../", import.meta.url));
const npm = process.env.npm_execpath;
assert.ok(npm, "Run this check through npm run test:package");
const temporary = mkdtempSync(join(tmpdir(), "mirabox-package-"));
const consumer = join(temporary, "consumer");

try {
    mkdirSync(consumer);
    writeFileSync(join(consumer, "package.json"), JSON.stringify({ private: true, type: "module" }));
    const output = execFileSync(process.execPath, [npm, "pack", "--ignore-scripts", "--json", "--pack-destination", temporary], {
        cwd: root, encoding: "utf8",
    });
    const [archive] = JSON.parse(output);
    const tarball = join(temporary, archive.filename);
    execFileSync(process.execPath, [npm, "install", "--prefix", consumer, "--ignore-scripts", "--prefer-offline",
        "--no-audit", "--no-fund", "--no-package-lock", tarball], { cwd: consumer, stdio: "inherit" });

    // A file in the consumer resolves its own installed package, independently of the SDK checkout.
    const smoke = join(consumer, "imports.mjs");
    writeFileSync(smoke, `
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { Action, Plugin } from "mirabox-plugin-sdk/node";
import { Plugin as WebPlugin } from "mirabox-plugin-sdk/web";
import { Property } from "mirabox-plugin-sdk/property";
import { initFontWidths, measureSvgText } from "mirabox-plugin-sdk/text-metrics";
const require = createRequire(import.meta.url);
assert.equal(typeof Action.prototype.setImageRGBA, "function");
assert.equal(typeof Plugin.startPlugin, "function");
assert.equal(typeof WebPlugin.startPlugin, "function");
assert.equal(typeof Property.getReactiveInstance, "function");
assert.equal(typeof require("mirabox-plugin-sdk/node").Plugin.startPlugin, "function");
await assert.rejects(import("mirabox-plugin-sdk"), error => error.code === "ERR_PACKAGE_PATH_NOT_EXPORTED");
await initFontWidths();
assert.ok(measureSvgText("Hi", { fontSize: 16 }) > 0);
`);
    execFileSync(process.execPath, [smoke], { cwd: consumer, stdio: "inherit" });
    copyFileSync(join(root, "test", "public-api.mts"), join(consumer, "public-api.mts"));
    execFileSync(process.execPath, [tsc, "--ignoreConfig",
        "--noEmit", "--strict", "--skipLibCheck", "--module", "nodenext", "public-api.mts"], {
        cwd: consumer, stdio: "inherit",
    });
    console.log("Packed SDK passed Node, Web, PI and TypeScript consumer checks.");
} finally {
    rmSync(temporary, { recursive: true, force: true });
}
