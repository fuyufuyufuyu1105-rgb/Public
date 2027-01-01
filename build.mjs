// src/ をまとめて、1枚の index.html にする
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
const r = await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'esm', target: 'es2021', write: false, legalComments: 'inline' });
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
writeFileSync('index.html', readFileSync('src/template.html', 'utf8').replace('/*APP*/', () => js));
console.log('index.html', (js.length / 1024).toFixed(0) + 'KB');
