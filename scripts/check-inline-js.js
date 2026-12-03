'use strict';

const fs = require('node:fs');
const vm = require('node:vm');

const html = fs.readFileSync('index.html', 'utf8');
const inlineScripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
  .map(match => match[1])
  .filter(source => source.trim().length > 0);

if (inlineScripts.length === 0) {
  throw new Error('Nenhum script JavaScript inline foi encontrado em index.html.');
}

for (let index = 0; index < inlineScripts.length; index += 1) {
  new vm.Script(inlineScripts[index], { filename: 'index.html:inline-script-' + (index + 1) });
}

const requiredFragments = [
  'function prefetchDerivSignalSnapshot(',
  'await t.marketSnapshotPromise',
  'addManualHistoryRow(bought.contract_id, direction, assetLabel, amount, currency, duration, signalSnapshot, marketSnapshotPromise)'
];
for (const fragment of requiredFragments) {
  if (!html.includes(fragment)) throw new Error('Integração de aprendizagem incompleta: ' + fragment);
}

async function runLearningSnapshotTests() {
  const helperStart = html.indexOf('  let derivSignalSnapshotCache =');
  const helperEnd = html.indexOf('  async function persistClosedManualTrade(t,contract){', helperStart);
  if (helperStart < 0 || helperEnd < 0) throw new Error('Não foi possível localizar as funções de cache do snapshot.');

  let captureCalls = 0;
  let resolveCapture;
  const delayedCapture = new Promise(resolve => { resolveCapture = resolve; });
  const helperContext = {
    Date,
    Promise,
    console,
    manualAnalysisTimeframe: duration => ({ label: String(duration) }),
    captureTradeMarketSnapshot: (symbol, duration) => {
      captureCalls += 1;
      return duration === 60 ? delayedCapture : Promise.resolve({ status: 'captured', symbol, duration });
    }
  };
  vm.runInNewContext(
    html.slice(helperStart, helperEnd) + '\nglobalThis.snapshotApi = { prefetchDerivSignalSnapshot, getCachedDerivSignalSnapshot };',
    helperContext
  );

  const first = helperContext.snapshotApi.prefetchDerivSignalSnapshot('R_100', 60);
  const second = helperContext.snapshotApi.prefetchDerivSignalSnapshot('R_100', 60);
  if (captureCalls !== 1) throw new Error('O cache iniciou consultas duplicadas para o mesmo ativo/prazo.');
  const captured = { status: 'captured', symbol: 'R_100', duration: 60, candle_count: 300 };
  resolveCapture(captured);
  await Promise.all([first, second]);
  if (helperContext.snapshotApi.getCachedDerivSignalSnapshot('R_100', 60).status !== 'captured') {
    throw new Error('O snapshot recente não foi reutilizado.');
  }
  await helperContext.snapshotApi.prefetchDerivSignalSnapshot('R_100', 300);
  if (captureCalls !== 2) throw new Error('A mudança de duração não iniciou uma captura independente.');

  const failureContext = {
    Date,
    Promise,
    console,
    manualAnalysisTimeframe: () => ({ label: '1m' }),
    captureTradeMarketSnapshot: () => Promise.reject(new Error('falha simulada'))
  };
  vm.runInNewContext(
    html.slice(helperStart, helperEnd) + '\nglobalThis.snapshotApi = { prefetchDerivSignalSnapshot };',
    failureContext
  );
  const failed = await failureContext.snapshotApi.prefetchDerivSignalSnapshot('R_100', 60);
  if (failed.status !== 'unavailable') throw new Error('A falha de captura não foi convertida em estado indisponível.');

  const persistStart = html.indexOf('  async function persistClosedManualTrade(t,contract){');
  const persistEnd = html.indexOf('  function renderManualTradeCountdown()', persistStart);
  if (persistStart < 0 || persistEnd < 0) throw new Error('Não foi possível localizar a persistência das operações.');
  const writes = [];
  const client = {
    from(table) {
      return {
        insert(payload) {
          writes.push({ table, payload });
          if (table === 'trade_history') return { select: () => ({ single: async () => ({ data: { id: 501 }, error: null }) }) };
          return Promise.resolve({ error: null });
        }
      };
    }
  };
  const persistContext = { currentUser: { id: 'test-user' }, client, console, loadManualHistory() {}, loadLearningInsights() {} };
  vm.runInNewContext(
    html.slice(persistStart, persistEnd) + '\nglobalThis.persistClosedManualTrade = persistClosedManualTrade;',
    persistContext
  );
  const tradeSnapshot = { status: 'captured', ema9: 123.4, ema21: 122.9, candle_count: 300 };
  const trade = {
    persisted: false,
    marketSnapshot: { status: 'pending' },
    marketSnapshotPromise: Promise.resolve(tradeSnapshot),
    asset: 'R_100',
    direction: 'COMPRA',
    amount: 1
  };
  await persistContext.persistClosedManualTrade(trade, { profit: 0.5 });
  const contextWrite = writes.find(write => write.table === 'trade_market_context');
  if (!contextWrite || contextWrite.payload.market_snapshot.status !== 'captured') {
    throw new Error('O resultado fechado não aguardou/guardou o snapshot técnico.');
  }
  if (writes.map(write => write.table).join(',') !== 'trade_history,trade_market_context') {
    throw new Error('A persistência do histórico e do contexto ocorreu numa ordem inesperada.');
  }
}

runLearningSnapshotTests().then(() => {
  process.stdout.write('OK: ' + inlineScripts.length + ' scripts inline, cache de snapshot e persistência DEMO validados.\n');
}).catch(error => {
  process.stderr.write((error && error.stack) || String(error));
  process.exitCode = 1;
});
