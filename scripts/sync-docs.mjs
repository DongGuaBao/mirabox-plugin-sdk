// Two one-way channels. Never overwrite SDK protocol/API documentation.
// Skill references -> docs/guides, SDK project detection -> standalone Skill.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const skill = join(root, "skills/mirabox-plugin-builder");
const source = join(skill, "references");
const target = join(root, "docs/guides");
const check = process.argv.includes("--check");
if (!existsSync(join(skill, "SKILL.md")) || !existsSync(source)) {
    throw new Error("缺少技能子模块，请执行 git submodule update --init --recursive");
}

function markdown(directory, subdir = "") {
    if (!existsSync(directory)) return [];
    return readdirSync(directory, { withFileTypes: true }).flatMap(item => {
        const name = subdir + item.name;
        if (item.isDirectory()) return markdown(join(directory, item.name), name + "/");
        return item.isFile() && name.endsWith(".md") ? [name] : [];
    }).sort();
}

let changes = 0;
const read = file => readFileSync(file, "utf8").replace(/\r\n/g, "\n");
function sync(file, content) {
    if (existsSync(file) && read(file) === content) return;
    ++changes;
    if (check) return console.error("需要同步 " + relative(root, file));
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
}

const guides = markdown(source);
const sections = { core: "通用规则", hosts: "宿主差异", backends: "后端", features: "功能", workflows: "开发流程" };
const index = ["# 开发指南", "", "本目录从 mirabox-plugin-builder 的 references 生成。接口和协议见[文档索引](../README.md)。"];
for (const [section, title] of Object.entries(sections)) {
    const names = guides.filter(name => name.startsWith(section + "/"));
    if (!names.length) throw new Error("技能缺少分类 " + section);
    index.push("", "## " + title, "");
    for (const name of names) {
        const text = read(join(source, name));
        const heading = text.match(/^# (.+)$/m)?.[1];
        if (!heading) throw new Error("缺少文档标题 " + name);
        sync(join(target, name), text);
        index.push("- [" + heading + "](" + name + ")");
    }
}
for (const name of guides) {
    if (!Object.hasOwn(sections, name.split("/")[0])) throw new Error("指南未归类 " + name);
}
sync(join(target, "README.md"), index.join("\n") + "\n");
for (const name of markdown(target)) {
    if (name !== "README.md" && !guides.includes(name)) throw new Error("请核对已移除或改名的指南 docs/guides/" + name);
}

for (const file of ["backend.cjs", "inspect-project.mjs"]) {
    sync(join(skill, "scripts", file), read(join(root, "template/script", file)));
}
if (check && changes) throw new Error("请在 SDK 仓库执行 npm run sync-docs");
console.log(guides.length + " guides and 2 inspection scripts verified, " + changes + " updated.");
