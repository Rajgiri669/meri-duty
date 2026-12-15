// Writes vendor/leaflet.ts: the Leaflet map library (BSD-2-Clause) as two strings, so that the map
// page inside the app carries its own code and does not depend on a CDN being reachable.
//
//   npm install      (leaflet is a dev dependency)
//   node scripts/make-leaflet.mjs
//
// The result is committed; run this again only to change the Leaflet version.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(ROOT, 'node_modules', 'leaflet', 'dist');
const version = JSON.parse(readFileSync(join(ROOT, 'node_modules', 'leaflet', 'package.json'), 'utf8')).version;
const js = readFileSync(join(dist, 'leaflet.js'), 'utf8').replace(/\/\/# sourceMappingURL=.*$/m, '');
const css = readFileSync(join(dist, 'leaflet.css'), 'utf8');
if (/<\/script/i.test(js)) throw new Error('leaflet.js holds "</script": it cannot be put inside a <script> tag as it is.');

writeFileSync(
  join(ROOT, 'vendor', 'leaflet.ts'),
  `// Leaflet ${version} (https://leafletjs.com), BSD-2-Clause, (c) Volodymyr Agafonkin and contributors.\n` +
    `// Made by scripts/make-leaflet.mjs. Do not edit by hand.\n\n` +
    `export const LEAFLET_VERSION = ${JSON.stringify(version)};\n` +
    `export const LEAFLET_CSS: string = ${JSON.stringify(css)};\n` +
    `export const LEAFLET_JS: string = ${JSON.stringify(js)};\n`
);
console.log(`vendor/leaflet.ts written (Leaflet ${version}, ${Math.round(js.length / 1024)} KB)`);
