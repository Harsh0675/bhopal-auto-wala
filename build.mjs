// Bundles everything (Three.js included) into one HTML file that runs by double-click, offline.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const out = await build({ entryPoints: ['src/main.js'], bundle: true, format: 'iife', minify: true, write: false, charset: 'utf8' });
const js = out.outputFiles[0].text.replace(/<\/script/g, '<\\/script');
const css = readFileSync('styles.css', 'utf8');
const html = readFileSync('index.html', 'utf8')
  .replace(/<script type="importmap">[\s\S]*?<\/script>\s*/, '')
  .replace('<link rel="stylesheet" href="styles.css">', () => `<style>\n${css}</style>`)
  .replace('<script type="module" src="src/main.js"></script>', () => `<script>\n${js}</script>`);
mkdirSync('dist', { recursive: true });
writeFileSync('dist/mp04-bhopal-auto-wala.html', html);
console.log(`dist/mp04-bhopal-auto-wala.html  ${(html.length / 1024).toFixed(0)} KB`);
