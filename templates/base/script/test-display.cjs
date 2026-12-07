// Run the packaged action under each virtual host, outside the user's plugin directories.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync, spawnSync } = require("node:child_process");
const { resolvePluginName } = require("./target.cjs");

const root = path.resolve(__dirname, "..");
const host = process.env.MIRABOX_VIRTUAL_HOST_DIR || path.resolve(root, "../host");
const verifier = path.join(host, "tests", "verify-plugin.mjs");
if (!fs.existsSync(verifier)) throw new Error("Set MIRABOX_VIRTUAL_HOST_DIR to the virtual host source directory");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
const action = process.argv[2] || manifest.Actions[0].UUID;
const output = fs.mkdtempSync(path.join(os.tmpdir(), "mirabox-display-"));
try {
    for (const target of ["streamdock", "craft"]) {
        execFileSync(process.execPath, [path.join(__dirname, "build.cjs"), "-" + target], {
            cwd: root, stdio: "inherit", env: { ...process.env, MIRABOX_PLUGIN_OUTPUT_DIR: output },
        });
        const plugin = path.join(output, resolvePluginName(manifest, target));
        const run = spawnSync(process.execPath, [verifier, plugin, "--display-action=" + action, "--json"], {
            encoding: "utf8", windowsHide: true,
        });
        if (run.error) throw run.error;
        if (!run.stdout.trim()) throw new Error(run.stderr || "Virtual host did not return a report");
        const report = JSON.parse(run.stdout);
        const check = report.checks.find(check => check.name === "display first frame and resize: " + action);
        if (run.status !== 0 || check?.status !== "pass") {
            const details = report.checks.filter(item => item.status === "fail" || item === check)
                .map(item => item.name + ": " + item.detail);
            throw new Error(target + ": " + (details.join("\n") || "missing display check"));
        }
        console.log(target + " " + action + ": " + check.detail);
    }
} finally {
    fs.rmSync(output, { recursive: true, force: true });
}
