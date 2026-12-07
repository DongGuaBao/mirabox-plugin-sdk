// 以技能仓库的 references/ 为正式文档源，同步到 SDK 的 docs/。
//
// 技能中的 references/ 是这些开发文档的原始版本，内容按技能的使用方式组织；
// SDK 的 docs/ 是随包分发的副本，方便使用 SDK 的人和工具直接阅读。
// 只覆盖两边都有的文件：SDK 特有的协议文档（host-protocol / send-buffer /
// log-safety）和 docs/README.md 不受影响。
//
// 用法：npm run sync-docs [-- --check]

import { copyFileSync, existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const source = join(root, "skills", "mirabox-plugin-builder", "references");
const target = join(root, "docs");
const check = process.argv.includes("--check");

if (!existsSync(source)) {
    throw new Error("缺少技能文档，请先执行 git submodule update --init --recursive");
}

const files = readdirSync(source).filter(file => file.endsWith(".md"));
let changed = 0;
for (const file of files) {
    const src = join(source, file);
    const dest = join(target, file);
    if (!existsSync(dest)) throw new Error("docs/ 缺少对应文件（不新增）：" + file);
    if (readFileSync(src).equals(readFileSync(dest))) continue;
    if (check) throw new Error("docs 与技能文档不一致：" + file);
    copyFileSync(src, dest);
    changed += 1;
}
console.log(`${files.length} docs ${check ? "verified" : `synchronized (${changed} updated)`}.`);
