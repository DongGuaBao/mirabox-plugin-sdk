const path = require("path");
const { execFileSync } = require("child_process");
const { resolveBackend } = require("./target.cjs");

const ROOT = path.resolve(__dirname, "..");
function checkTypes(backend) {
    const run = (file, config) => execFileSync(process.execPath, [require.resolve(file), "--noEmit", "-p", config], {
        cwd: ROOT, stdio: "inherit",
    });
    run("vue-tsc/bin/vue-tsc.js", backend === "web" ? "tsconfig.web.json" : "tsconfig.pi.json");
    if (backend === "node") run("typescript/bin/tsc", "tsconfig.ncc.json");
}

if (require.main === module) checkTypes(resolveBackend(require("../manifest.json"), process.argv).backend);
module.exports = { checkTypes };
