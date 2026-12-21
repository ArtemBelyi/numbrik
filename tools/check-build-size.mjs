import { readdir, stat } from 'node:fs/promises';
import { extname, join } from 'node:path';

const output = 'dist';
const withoutFontsLimit = 1_000_000;
const totalLimit = 3_000_000;
const fontExtensions = new Set(['.woff2', '.woff', '.ttf', '.otf', '.ttc', '.eot']);

const entries = await readdir(output, { recursive: true, withFileTypes: true });
let total = 0;
let withoutFonts = 0;
for (const entry of entries) {
  if (!entry.isFile()) continue;
  const { size } = await stat(join(entry.parentPath, entry.name));
  total += size;
  if (!fontExtensions.has(extname(entry.name).toLowerCase())) withoutFonts += size;
}

for (const [label, size, limit] of [
  ['Without fonts', withoutFonts, withoutFontsLimit],
  ['Total', total, totalLimit],
]) {
  console.log(`${label}: ${size} / ${limit} bytes`);
  if (size > limit) {
    console.error(`${label} exceeds the build size limit by ${size - limit} bytes.`);
    process.exitCode = 1;
  }
}
