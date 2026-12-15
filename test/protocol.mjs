import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { checkBindings, readCatalog, render, validate } from "../scripts/protocol.mjs";

function editedSource(file, before, after) {
    return path => {
        const text = readFileSync(new URL("../" + path, import.meta.url), "utf8").replaceAll("\r\n", "\n");
        if (path !== file) return text;
        assert(text.includes(before), file + " fixture no longer matches");
        return text.replace(before, after);
    };
}

test("catalog matches SDK and generated docs", () => {
    const catalog = readCatalog();
    validate(catalog);
    checkBindings(catalog);
    const matrix = readFileSync(new URL("../docs/protocol-matrix.md", import.meta.url), "utf8");
    assert.equal(render(catalog), matrix.replaceAll("\r\n", "\n"));
});

test("catalog rejects conflicting aliases, unsupported hosts, mislabelled binary frames and missing bindings", () => {
    const catalog = readCatalog();
    const row = catalog.events.find(e => e.name === "willAppear");
    row.aliases = ["willDisappear"];
    assert.throws(() => validate(catalog), /duplicate/);
    delete row.aliases;
    row.hosts.push("unknown");
    assert.throws(() => validate(catalog), /hosts/);
    row.hosts.pop();
    delete row.bindings.cpp;
    assert.throws(() => validate(catalog), /missing cpp/);
    const binary = readCatalog();
    binary.commands.find(c => c.name === "setImageBlob").transport = "json";
    assert.throws(() => validate(binary), /duplicate command/);
});

test("source checks detect undeclared events, missing implementations and broken PI wires", () => {
    const catalog = readCatalog();
    const extra = editedSource("src/types.ts", "namespace StreamDockEvents {",
        'namespace StreamDockEvents { type NewEvent = EventPlugin<"newEvent">;');
    assert.throws(() => checkBindings(catalog, extra), /unlisted \[newEvent\]/);
    const cpp = editedSource("src/cpp/render.cpp", "FrameSink::wrapRGBA(", "FrameSink::other(");
    assert.throws(() => checkBindings(catalog, cpp), /wrapRGBA.*implementation/);
    const pi = editedSource("src/web/property.ts", 'event: "getSettings"', 'event: "typo"');
    assert.throws(() => checkBindings(catalog, pi), /PI send.*getSettings.*typo/);
    const node = editedSource("src/core/action.ts", "setImageRGBA(imageData:", "missing(imageData:");
    assert.throws(() => checkBindings(catalog, node), /missing node Action.setImageRGBA/);
    const alias = editedSource("src/types.ts", ' | "propertyInspectorDisappear"', "");
    assert.throws(() => checkBindings(catalog, alias), /missing \[propertyInspectorDisappear\]/);
    const blob = editedSource("src/types.ts", "type SetImageBlob =", "type Other =");
    assert.throws(() => checkBindings(catalog, blob), /Missing binary command type SetImageBlob/);
});
