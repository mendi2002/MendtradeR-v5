'use strict';

const fs = require('node:fs');
const { spawnSync } = require('node:child_process');

const html = fs.readFileSync('index.html', 'utf8');
const inlineScripts = [...html.matchAll(/<script\\b[^>]*>([\\s\\S]*?)<\\/script>/gi)]
  .map(match => match[1])
  .filter(source => source.trim().length > 0);

if (inlineScripts.length === 0) {
  throw new Error('Nenhum script JavaScript inline foi encontrado em index.html.');
}

for (let index = 0; index < inlineScripts.length; index += 1) {
  const result = spawnSync(process.execPath, ['--check', '-'], {
    input: inlineScripts[index],
    encoding: 'utf8'
  });
  if (result.status !== 0) {
    process.stderr.write(result.stderr || result.stdout || 'Falha na validação JavaScript.');
    process.exit(result.status || 1);
  }
}

const requiredFragments = [
  'function prefetchDerivSignalSnapshot(',
  'await t.marketSnapshotPromise',
  'addManualHistoryRow(bought.contract_id, direction, assetLabel, amount, currency, duration, signalSnapshot, marketSnapshotPromise)'
];
for (const fragment of requiredFragments) {
  if (!html.includes(fragment)) throw new Error('Integração de aprendizagem incompleta: ' + fragment);
}

process.stdout.write('OK: ' + inlineScripts.length + ' script(s) inline validados e captura de contexto ligada ao registo DEMO.\\n');
