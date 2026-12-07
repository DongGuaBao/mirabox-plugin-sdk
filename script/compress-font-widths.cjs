const fs = require('node:fs');
const vm = require('node:vm');
const { gzipSync } = require('node:zlib');
function compressFontWidths(file) {
 const source = fs.readFileSync(file, 'utf8');
 const declaration = source.match(/export interface PackedFontWidth[^\n]+/)[0];
 const code = source.replace(/export interface[^\n]+\n/g, '').replace(/export const /g, 'const ').replace(/ as const/g, '').replace(/: Readonly<Record<string, PackedFontWidth>>/g, '').replace(/: readonly string\[\]/g, '');
 const data = vm.runInNewContext(code + '\n({tables:FONT_WIDTH_TABLES,pages:FONT_WIDTH_PAGE_DATA,quantum:FONT_WIDTH_QUANTUM})');
 const compressed = gzipSync(Buffer.from(JSON.stringify(data)), {level:9}).toString('base64');
 fs.writeFileSync(file, '// Generated gzip font data. Regenerate with npm run generate:font-widths.\n' + declaration + '\nexport const FONT_WIDTH_GZIP = ' + JSON.stringify(compressed) + ';\n');
}
module.exports = {compressFontWidths};
if(require.main === module) compressFontWidths(process.argv[2]);
