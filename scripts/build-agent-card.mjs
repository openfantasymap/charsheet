// Builds the <agent-card> web component into one small, framework-free file, src/agent-card.js,
// served by the app at /agent-card.js (angular.json assets). The file is committed, so that
// `ng build` (Netlify, the Dockerfile) needs no extra step: rebuild it after changing
// src/agent-card/*.ts, and `--check` (scripts/test-logic.sh) fails when it is stale.
//   node scripts/build-agent-card.mjs [--check]
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';

const OUT = 'src/agent-card.js';
const banner = '/* <agent-card>: AOTM agent ID cards. Source: charsheet src/agent-card/ (scripts/build-agent-card.mjs). */';
const res = await build({
  entryPoints: ['src/agent-card/entry.ts'], bundle: true, minify: true, format: 'iife', globalName: 'AgentCard',
  target: ['es2020'], write: false, legalComments: 'none', banner: { js: banner },
});
const code = res.outputFiles[0].text;
if (process.argv.includes('--check')) {
  let old = '';
  try { old = readFileSync(OUT, 'utf8'); } catch { /* missing */ }
  if (old !== code) {
    console.error(`${OUT} is stale: run node scripts/build-agent-card.mjs`);
    process.exit(1);
  }
  console.log(`${OUT} is up to date (${code.length} bytes)`);
} else {
  writeFileSync(OUT, code);
  console.log(`${OUT}: ${code.length} bytes`);
}
