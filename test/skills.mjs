import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const skill = join(root, "skills/mirabox-plugin-builder");
const read = file => readFileSync(file, "utf8").replaceAll("\r\n", "\n");
const files = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap(item => {
    const file = join(dir, item.name);
    return item.isDirectory() ? files(file) : item.name.endsWith(".md") ? [file] : [];
});

const entry = join(skill, "SKILL.md");
assert.match(read(entry), /^---\nname: mirabox-plugin-builder\ndescription: .+\nmetadata:\n  version: "\d+\.\d+\.\d+"\n---/);
assert.match(read(join(skill, "agents/openai.yaml")), /\$mirabox-plugin-builder/);
assert.ok(!existsSync(join(skill, "assets/plugin-template")), "The SDK owns the template");
const guides = files(join(skill, "references"));
const visited = new Set();
function check(file, base) {
    if (visited.has(file)) return;
    visited.add(file);
    const text = read(file);
    assert.doesNotMatch(text, /npm (?:install|i) mirabox-plugin-sdk\b|assets\/plugin-template/);
    const links = text.replace(/```[\s\S]*?```/g, "").matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g);
    for (const [, link] of links) {
        if (/^(?:https?:|mailto:)/i.test(link)) continue;
        const [path, anchor] = decodeURI(link).split("#");
        const target = path ? resolve(dirname(file), path) : file;
        const context = relative(root, file) + " -> " + link;
        assert.ok(!relative(base, target).startsWith(".." + sep), context);
        assert.ok(existsSync(target), "Broken link " + context);
        if (!target.endsWith(".md")) continue;
        if (anchor) {
            const page = read(target);
            const headings = [...page.matchAll(/^#+\s+(.+)$/gm)].map(([, name]) =>
                name.trim().toLowerCase().replace(/[^\p{L}\p{N} _-]/gu, "").replaceAll(" ", "-"));
            assert.ok(page.includes('id="' + anchor + '"') || headings.includes(anchor), "Missing anchor " + context);
        }
        check(target, base);
    }
}
check(entry, skill);
for (const file of guides) assert.ok(visited.has(file), "Unreachable guide " + relative(skill, file));
check(join(skill, ".github/README.md"), skill);
for (const file of [join(root, "README.md"), ...files(join(root, "docs")), ...files(join(root, "examples"))]) check(file, root);

// The standalone Skill must work outside the SDK repository and agree with the published CLI.
const inspect = args => JSON.parse(execFileSync(process.execPath, args, { cwd: skill, encoding: "utf8" }));
for (const platform of ["win32", "darwin"]) {
    for (const backend of ["node", "web", "cpp"]) {
        const flags = [join(root, "template"), "--platform", platform, "--" + backend, "--craft"];
        const local = inspect(["scripts/inspect-project.mjs", ...flags]);
        const cli = inspect([join(root, "bin/cli.mjs"), "inspect", ...flags]);
        assert.deepEqual(local, cli);
        assert.equal(local.backend, backend);
        assert.equal(local.host, "craft");
        assert.ok(local.entries.backend);
    }
}
console.log(guides.length + " guides reachable. Documentation links and six project detection cases passed.");
