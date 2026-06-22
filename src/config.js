const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const CONFIG_PATH = path.join(ROOT, 'config.json');

const DEFAULTS = {
  daysBack: 30,
  startDate: '',
  endDate: '',
  scope: 'inbox',
  maxResults: 2000,
  concurrency: 15,
  outputDir: 'output',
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

function loadConfig() {
  let userConfig = {};
  if (fs.existsSync(CONFIG_PATH)) {
    try {
      userConfig = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
    } catch (e) {
      throw new Error(`config.json okunamadi / gecersiz JSON: ${e.message}`);
    }
  }
  const cfg = { ...DEFAULTS, ...userConfig };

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
