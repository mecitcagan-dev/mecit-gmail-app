const fs = require('fs');
const path = require('path');
const { ROOT } = require('./config');

const STATE_PATH = path.join(ROOT, 'state.json');
const STATE_OBJECT = 'state.json';
// Sinir mailler arasinda tekrar islemeyi onlemek icin tutulan ID gecmisi.
const MAX_PROCESSED_IDS = 1000;

function emptyState() {
  return { lastCheckAt: null, lastReportAt: null, processedIds: [] };
}

function normalize(state) {
  const s = { ...emptyState(), ...(state || {}) };
  if (!Array.isArray(s.processedIds)) s.processedIds = [];
  return s;
}

// processedIds'i en guncel kayitlari koruyacak sekilde kirp.
function trim(state) {
  if (state.processedIds.length > MAX_PROCESSED_IDS) {
    state.processedIds = state.processedIds.slice(-MAX_PROCESSED_IDS);
  }
  return state;
}

function getBucket() {
  return process.env.GCS_BUCKET || '';
}

function gcsFile() {
  const { Storage } = require('@google-cloud/storage');
  const storage = new Storage();
  return storage.bucket(getBucket()).file(STATE_OBJECT);
}

async function loadFromGcs() {
  const file = gcsFile();
  const [exists] = await file.exists();
  if (!exists) return emptyState();
  const [buf] = await file.download();
  try {
    return normalize(JSON.parse(buf.toString('utf8')));
  } catch (e) {
    return emptyState();
  }
}

async function saveToGcs(state) {
  await gcsFile().save(JSON.stringify(state, null, 2), {
    contentType: 'application/json',
    resumable: false,
  });
}

function loadFromFile() {
  if (!fs.existsSync(STATE_PATH)) return emptyState();
  try {
    return normalize(JSON.parse(fs.readFileSync(STATE_PATH, 'utf8')));
  } catch (e) {
    return emptyState();
  }
}

function saveToFile(state) {
  fs.writeFileSync(STATE_PATH, JSON.stringify(state, null, 2));
}

// GCS_BUCKET tanimliysa bulut depolama, degilse yerel dosya kullanilir.
async function loadState() {
  return getBucket() ? loadFromGcs() : loadFromFile();
}

async function saveState(state) {
  const trimmed = trim(normalize(state));
  if (getBucket()) {
    await saveToGcs(trimmed);
  } else {
    saveToFile(trimmed);
  }
  return trimmed;
}

module.exports = { loadState, saveState, emptyState, STATE_PATH };
