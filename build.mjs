import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { MAX_BYTES } from './src/core.mjs';
const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
const version = JSON.parse(read('package.json')).version;
const literal = (x) => JSON.stringify(x).replaceAll('<', '\\u003c');
const core = read('src/core.mjs').replaceAll('export ', '');
const samples = ['before', 'after'].map((n) => read('examples/' + n + '.csv'));
const worker = [core, 'const samples = ' + literal(samples) + ';', read('src/worker.mjs')].join(
  '\n',
);
const head = (title) => `<!doctype html>
<!--
${read('LICENSE')}-->
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; worker-src blob:; img-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'">
<title>${title}</title>
<style>${read('src/style.css')}</style></head>
<body>
`;
const brand = read('src/logo.html');
const shared = read('src/shared.js') + `const MAX_BYTES = ${MAX_BYTES};\n`;
const sheet =
  head('Blind recount · Recount Relay') +
  read('src/sheet.html').replace('{{logo}}', brand) +
  '<script type="application/json" id="packet">__PACKET__</script>\n<script>\n' +
  shared +
  read('src/resume.mjs').replaceAll('export ', '') +
  read('src/sheet.js') +
  '\n</script></body></html>';
const page =
  head('Recount Relay · Inventory comparison') +
  read('src/main.html').replace('{{logo}}', brand).replace('{{version}}', version) +
  '<script>\nconst workerText=' +
  literal(worker) +
  ';\nconst sheetTemplate=' +
  literal(sheet) +
  ';\n' +
  shared +
  read('src/app.js') +
  '\n</script></body></html>\n';
mkdirSync('dist', { recursive: true });
writeFileSync('dist/Recount-Relay.html', page);
console.log('Built Recount-Relay.html v' + version);
