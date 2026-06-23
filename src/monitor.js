const { loadConfig } = require('./config');
const { authorize } = require('./auth');
const { getMessagesWithBody, getProfileEmail } = require('./gmail');
const { analyze } = require('./analyze');
const { sendReport } = require('./report');
const { loadState, saveState } = require('./state');

// Gmail "after:" operatoru epoch saniye kabul eder - dakika hassasiyetli izleme icin uygun.
function buildQuery(sinceMs) {
  const epochSeconds = Math.floor(sinceMs / 1000);
  return `in:inbox after:${epochSeconds}`;
}

function log(msg) {
  console.log(`[${new Date().toISOString()}] ${msg}`);
}

async function runOnce({ dryRun }) {
  const cfg = loadConfig();
  log(`Mail izleme baslatildi (dryRun=${dryRun}, saglayici=${cfg.aiProvider}).`);

  const auth = await authorize();
  const state = await loadState();

  const now = Date.now();
  const sinceMs = state.lastCheckAt
    ? new Date(state.lastCheckAt).getTime()
    : now - Number(cfg.monitorLookbackMinutes) * 60 * 1000;

  const query = buildQuery(sinceMs);
  log(`Sorgu: ${query}`);

  const messages = await getMessagesWithBody(
    auth,
    query,
    { maxResults: cfg.maxResults, concurrency: cfg.concurrency },
    { onListed: (n) => log(`${n} aday mail bulundu.`) }
  );

  // Sinir tekrarlarini ele: daha once islenmis ID'leri cikar.
  const processed = new Set(state.processedIds);
  const newMessages = messages.filter((m) => !processed.has(m.id));
  log(`${newMessages.length} yeni (islenmemis) mail.`);

  const maxAnalyze = Number(cfg.maxMailsPerAnalysis) || 0;
  let toAnalyze = newMessages;
  if (maxAnalyze > 0 && newMessages.length > maxAnalyze) {
    toAnalyze = [...newMessages].sort((a, b) => b.date - a.date).slice(0, maxAnalyze);
    log(
      `${toAnalyze.length} mail bu turda analiz edilecek ` +
        `(${newMessages.length - toAnalyze.length} mail sonraki turda).`
    );
  }

  if (toAnalyze.length < Number(cfg.minMailsForReport)) {
    log('Rapor esigi karsilanmadi; rapor gonderilmiyor.');
    if (!dryRun) {
      await saveState({ ...state, lastCheckAt: new Date(now).toISOString() });
      log('Durum guncellendi.');
    }
    return { newCount: newMessages.length, reported: false };
  }

  log('AI analizi yapiliyor...');
  const analysis = await analyze(toAnalyze, cfg);
  log(`Analiz tamam: ${analysis.stats.total} mail, ${analysis.stats.urgent} acil.`);

  if (dryRun) {
    console.log('\n--- DRY RUN: rapor gonderilmedi ---');
    console.log(JSON.stringify(analysis, null, 2));
    return { newCount: newMessages.length, reported: false, analysis };
  }

  const fromEmail = cfg.watchedAccount || (await getProfileEmail(auth));
  await sendReport(auth, analysis, cfg, fromEmail);
  log(`Rapor gonderildi -> ${cfg.reportEmail}`);

  await saveState({
    lastCheckAt: new Date(now).toISOString(),
    lastReportAt: new Date(now).toISOString(),
    processedIds: [...state.processedIds, ...toAnalyze.map((m) => m.id)],
  });
  log('Durum guncellendi.');

  return { newCount: newMessages.length, reported: true };
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  await runOnce({ dryRun });
}

main().catch((err) => {
  console.error(`\nHATA: ${err.message}`);
  process.exitCode = 1;
});

module.exports = { runOnce };
