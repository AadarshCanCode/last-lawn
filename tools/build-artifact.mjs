// Builds dist/index.html for publishing as a Claude artifact: the page body only (the host adds
// <html>/<head>), the stylesheet inlined, Three.js from a pinned CDN build, game modules served
// beside the page at src/…   node tools/build-artifact.mjs
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = new URL('..', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');
const css = readFileSync(join(root, 'styles.css'), 'utf8');
const html = readFileSync(join(root, 'index.html'), 'utf8');
const importMap = html.match(/<script type="importmap">[\s\S]*?<\/script>/)[0];
const body = html.match(/<body>([\s\S]*?)<\/body>/)[1];
const fonts = html.match(/<link href="https:\/\/fonts\.googleapis\.com[^>]*>/)[0];

const page = `<title>LAST LAWN</title>
${fonts}
<style>
${css}
</style>
${importMap}
${body.trim()}
`;
mkdirSync(join(root, 'dist'), { recursive: true });
writeFileSync(join(root, 'dist', 'index.html'), page);

const files = [];
const walk = d => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (p.endsWith('.js')) files.push(relative(root, p).replace(/\\/g, '/')); } };
walk(join(root, 'src'));
writeFileSync(join(root, 'dist', 'files.json'), JSON.stringify(files, null, 1));
console.log(`dist/index.html ${page.length} bytes, ${files.length} modules`);
