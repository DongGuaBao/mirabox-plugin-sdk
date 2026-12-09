const path = require("path");
const fs = require("fs");
const { execSync } = require("child_process");

const ROOT = path.resolve(__dirname, "../");
const bin = (name) => {
    const file = path.join(ROOT, "node_modules", ".bin", name + (process.platform === "win32" ? ".cmd" : ""));
    return fs.existsSync(file) ? `"${file}"` : name;
};

// PI/Web 始终检查。
execSync(`${bin("vue-tsc")} --noEmit -p tsconfig.web.json`, { cwd: ROOT, stdio: "inherit" });

// 纯 Web 后端项目没有 src/node 源码，跳过 Node 检查，避免 TS18003。
const hasSources = (directory) => {
    if (!fs.existsSync(directory)) return false;
    return fs.readdirSync(directory, { withFileTypes: true }).some((item) => {
        const full = path.join(directory, item.name);
        if (item.isDirectory()) return hasSources(full);
        return /\.(ts|js)$/.test(item.name);
    });
};
if (hasSources(path.join(ROOT, "src", "node"))) {
    execSync(`${bin("tsc")} -p tsconfig.ncc.json --noEmit`, { cwd: ROOT, stdio: "inherit" });
}
