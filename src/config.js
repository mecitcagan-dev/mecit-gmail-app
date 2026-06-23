const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const CONFIG_PATH = path.join(ROOT, 'config.json');

// .env dosyasini (varsa) yukle - yalnizca yerel gelistirme icindir.
// Bulutta degerler ortam degiskeni / Secret Manager uzerinden gelir.
try {
  require('dotenv').config({ path: path.join(ROOT, '.env') });
} catch (e) {
  // dotenv kurulu degilse sessizce gec; ortam degiskenleri yine de okunur.
}

const DEFAULTS = {
  // --- Manuel Excel araci (mevcut) ---
  daysBack: 30,
  startDate: '',
  endDate: '',
  scope: 'inbox',
  maxResults: 2000,
  concurrency: 15,
  outputDir: 'output',

  // --- Otomatik izleme (monitor) / web dashboard ---
  watchedAccount: '',
  reportEmail: '',
  reportFromName: 'Mail Rapor Sistemi',
  pollingIntervalMinutes: 15,
  // Hic durum kaydi yoksa (ilk senkronda) geriye donuk bakilacak sure.
  monitorLookbackMinutes: 1440, // 1 gun
  minMailsForReport: 1,
  aiProvider: 'groq',
  aiModel: 'llama-3.1-8b-instant',
  aiBaseUrl: '',
  aiBatchSize: 10,
  aiBodyMaxChars: 300,
  aiBatchDelayMs: 15000,
  maxMailsPerAnalysis: 50,
};

function pad(n) {
  return String(n).padStart(2, '0');
}

// Gmail sorgu tarih formati: YYYY/MM/DD
function toGmailDate(d) {
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}`;
}

// "YYYY-MM-DD" -> yerel saatle gun baslangici
function parseISODate(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function readUserConfig() {
  if (!fs.existsSync(CONFIG_PATH)) return {};
  try {
    return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
  } catch (e) {
    throw new Error(`config.json okunamadi / gecersiz JSON: ${e.message}`);
  }
}

// Ortam degiskeni doluysa config.json degerini ezer (bulut/CI icin esneklik).
function withEnvOverrides(cfg) {
  const map = {
    watchedAccount: process.env.WATCHED_ACCOUNT,
    reportEmail: process.env.REPORT_EMAIL,
    aiProvider: process.env.AI_PROVIDER,
    aiModel: process.env.AI_MODEL,
    aiBaseUrl: process.env.AI_BASE_URL,
  };
  const out = { ...cfg };
  for (const [key, val] of Object.entries(map)) {
    if (val !== undefined && val !== '') out[key] = val;
  }
  if (process.env.POLLING_INTERVAL_MINUTES) {
    out.pollingIntervalMinutes = Number(process.env.POLLING_INTERVAL_MINUTES);
  }
  return out;
}

function loadConfig() {
  const cfg = withEnvOverrides({ ...DEFAULTS, ...readUserConfig() });

  // Tarih araligini coz: acik startDate+endDate verildiyse onu, yoksa daysBack kullan
  let start;
  let end;
  if (cfg.startDate && cfg.endDate) {
    start = parseISODate(cfg.startDate);
    end = parseISODate(cfg.endDate);
  } else {
    end = new Date();
    start = new Date();
    start.setDate(start.getDate() - Number(cfg.daysBack || 30));
  }

  // Gmail "before" ust siniri haric tutar -> son gunu dahil etmek icin +1 gun
  const endPlusOne = new Date(end);
  endPlusOne.setDate(endPlusOne.getDate() + 1);

  const parts = [];
  if (cfg.scope === 'inbox') parts.push('in:inbox');
  parts.push(`after:${toGmailDate(start)}`);
  parts.push(`before:${toGmailDate(endPlusOne)}`);
  const query = parts.join(' ');

  return {
    ...cfg,
    start,
    end,
    query,
    outputDir: path.isAbsolute(cfg.outputDir)
      ? cfg.outputDir
      : path.join(ROOT, cfg.outputDir),
  };
}

module.exports = { loadConfig, ROOT };
