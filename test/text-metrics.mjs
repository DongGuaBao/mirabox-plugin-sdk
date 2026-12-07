// text-metrics：初始化约束、并发初始化与基本测量。

import assert from "node:assert/strict";
import { initFontWidths, measureSvgText, supportedSvgFonts } from "../dist/text-metrics/text-metrics.mjs";

// 初始化之前必须明确失败，而不是返回错误宽度。
assert.throws(() => measureSvgText("text", { fontSize: 16 }), /initFontWidths/);

// 并发调用共享同一次初始化。
await Promise.all([initFontWidths(), initFontWidths(), initFontWidths()]);

assert.ok(supportedSvgFonts().includes("Segoe UI"), "Segoe UI should be available");

const plain = measureSvgText("abc", { fontSize: 16 });
assert.ok(plain > 0, "text should have a positive width");

const narrow = measureSvgText("iiii", { fontSize: 16 });
const wide = measureSvgText("MMMM", { fontSize: 16 });
assert.ok(wide > narrow, "wide glyphs should measure wider");

const spaced = measureSvgText("abc", { fontSize: 16, letterSpacing: 10 });
assert.ok(spaced > plain, "letter spacing should increase width");

const multiline = measureSvgText("a\nb", { fontSize: 16 });
assert.ok(multiline >= measureSvgText("a", { fontSize: 16 }), "multiline width uses the widest line");

assert.equal(measureSvgText("", { fontSize: 16 }), 0);
assert.equal(measureSvgText("abc", { fontSize: 0 }), 0);

console.log("text metrics tests passed");
